import test from 'node:test';
import assert from 'node:assert/strict';
import { createKingdomGame } from '../src/core/continent.js';
import { enableLand } from '../src/systems/land-system.js';
import { enableTurnFlow, pendingTurnTasks } from '../src/core/turn-tasks.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { command } from '../src/core/commands.js';
import { restoreGameState } from '../src/core/game-state.js';
import { allItems, neighbors } from '../src/core/chronicle.js';
import { recruitmentNeeds } from '../src/core/ai-economy.js';
import { applyProduction, completeItem } from '../src/systems/production-system.js';
import { disbandPlan, rallyCandidates } from '../src/systems/party-reorganization.js';
import { getReachablePartyPaths } from '../src/systems/movement-system.js';
import { nearbyLand } from '../src/systems/deployment.js';
import { possessions, unitSlot, atSlot } from '../src/systems/items.js';
import { distance } from '../src/systems/frontier.js';

const owner='kingdom-1', cityId='city-1', partyId='party-1';
const send=(s,type,payload={})=>RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'deploy-'+s.commandLog.length));
function play(s,type,payload) {
  const r=send(s,type,payload);
  assert.ok(r.ok,r.reason);
  return r.state;
}
const start=()=>play(enableLand(enableTurnFlow(createKingdomGame(117))),'StartTurn');
const reload=s=>restoreGameState(JSON.stringify(s));
const city=s=>s.cities[cityId], production=s=>city(s).production;
const train=(s,n)=>applyProduction(s,city(s),n,[]);
const muster=(s,...types)=>play(s,'StartMuster',{cityId,types});
const buy=s=>play(s,'PurchaseCityItem',{cityId,itemId:'warrior',currency:'gold'});
const troops=s=>s.kingdoms[owner].unitIds.map(id=>s.units[id]);
const latest=s=>troops(s).at(-1);
function refuse(s,type,payload) {
  const before=JSON.stringify(s);
  const r=send(s,type,payload);
  assert.equal(r.ok,false);
  assert.equal(r.state,s);
  assert.deepEqual(r.events,[]);
  assert.equal(JSON.stringify(s),before);
}
function place(s,unit,key) {
  s.parties[unit.partyId].location=unit.location=key;
}
const cost=allItems.warrior.productionCost;
const add=s=>{completeItem(s,city(s),'warrior','production',[]);return latest(s);};

test('ordinary production, purchases and lodge gifts can move as single units without CreateParty',()=>{
  let s=play(start(),'SetCityProduction',{cityId,itemId:'warrior',queue:[]});
  train(s,cost);
  const soldier=latest(s);
  assert.equal(soldier.location,city(s).centerHex);
  s=buy(s);
  assert.equal(distance(soldier.location,latest(s).location),1);
  completeItem(s,city(s),'狩猟犬','exploration',[]);
  for (const u of troops(s).slice(5)) {
    const party=s.parties[u.partyId];
    assert.deepEqual(party.unitIds,[u.id]);
    assert.ok(pendingTurnTasks(s).some(t=>t.entityId===party.id && t.actions.includes('移動')));
  }
  const p=s.parties[soldier.partyId], [key,route]=getReachablePartyPaths(s,p).entries().next().value;
  s=play(s,'MoveParty',{partyId:p.id,path:route.path});
  assert.equal(s.units[soldier.id].location,key);
  assert.deepEqual(reload(s).parties,s.parties);
});

test('rally absorbs adjacent, two-step and three-step units in selection order and preserves identity',()=>{
  let s=start();
  const leader=add(s), units=[add(s),add(s),add(s)], target=s.parties[leader.partyId];
  const cells=[...nearbyLand(s,target,'rally')];
  for (const [i,u] of units.entries()) place(s,u,cells.find(([key,d])=>d===i+1 && key!==s.parties[partyId].location)[0]);
  const oldIds=units.map(u=>u.partyId);
  s.parties[oldIds[1]].morale=63;
  s.parties[oldIds[0]].movementRemaining=0;
  units[1].currentHp=units[1].hp=39;
  assert.deepEqual(rallyCandidates(s,owner,target.id).map(c=>c.distance),[1,2,3]);
  const unitIds=units.map(u=>u.id).reverse();
  s=play(s,'RallyUnits',{partyId:target.id,unitIds});
  const p=s.parties[target.id];
  assert.deepEqual(p.unitIds,[leader.id,...unitIds]);
  assert.equal(p.leaderUnitId,leader.id);
  assert.equal(p.morale,63);
  assert.equal(s.units[units[1].id].currentHp,39);
  for (const id of unitIds) {
    assert.equal(s.units[id].partyId,p.id);
    assert.equal(s.units[id].location,leader.location);
  }
  for (const id of oldIds) assert.equal(s.parties[id],undefined);
  assert.equal(p.activationState,'ended');
  assert.equal(p.movementRemaining+p.attacksRemaining+p.reactionCharges,0);
  refuse(s,'DisbandParty',{partyId:p.id});
  assert.deepEqual(reload(s).parties,s.parties);
});

test('invalid rallies never partially absorb a selection or jump impassable terrain',()=>{
  const s=start(), leader=add(s), friend=add(s), other=add(s);
  const attempt=(...unitIds)=>refuse(s,'RallyUnits',{partyId:leader.partyId,unitIds});
  for (const id of [leader.id,friend.id,'unit-1','unit-6','missing']) attempt(friend.id,id);
  refuse(s,'RallyUnits',{partyId,unitIds:[friend.id]});
  const p=s.parties[other.partyId];
  p.activationState='ended';attempt(friend.id,other.id);
  p.activationState='ready';p.levy={};attempt(friend.id,other.id);
  delete p.levy;p.deployment='dungeon';attempt(friend.id,other.id);
  delete p.deployment;
  place(s,other,'-7,0,7');attempt(friend.id,other.id);
  place(s,other,'-9,0,9');
  for (const t of neighbors(s,other.location)) t.water='river';
  attempt(friend.id,other.id);
});

test('disband leaves the leader in place and sends the rest to distinct reachable cells with equipment',()=>{
  let s=start();
  const sword=possessions(s,owner).find(p=>p.kind==='sword');
  s=play(s,'PlaceItem',{pieceId:sword.id,destination:unitSlot('unit-2',0)});
  const p=s.parties[partyId], center=p.location;
  const occupant=add(s);
  const occupied=new Set([occupant.location,center]);
  const plan=disbandPlan(s,owner,partyId);
  assert.ok(plan.ok);
  s=play(s,'DisbandParty',{partyId});
  assert.equal(s.parties[partyId].location,center);
  for (const {unitId,location} of plan.placements) {
    const solo=s.parties[s.units[unitId].partyId];
    assert.deepEqual(solo.unitIds,[unitId]);
    assert.equal(solo.location,location);
    assert.equal(solo.activationState,'ended');
    if (unitId!==p.leaderUnitId) assert.ok(!occupied.has(location));
    occupied.add(location);
  }
  assert.equal(atSlot(s,unitSlot('unit-2',0)).id,sword.id);
  assert.deepEqual(reload(s).units,s.units);
});

test('surrounded parties can split and disband through friendly lines, with no deletion on a sealed map',()=>{
  const s=start(), center=s.parties[partyId].location;
  for (const t of neighbors(s,center)) place(s,add(s),t.key);
  const plan=disbandPlan(s,owner,partyId);
  assert.ok(plan.ok);
  assert.ok(plan.placements.slice(1).every(a=>distance(center,a.location)===2));
  const split=play(s,'SplitParty',{partyId,unitIds:['unit-3'],location:'auto'});
  assert.equal(distance(center,split.units['unit-3'].location),2);
  for (const t of neighbors(s,center)) t.water='sea';
  refuse(s,'DisbandParty',{partyId});
  refuse(s,'SplitParty',{partyId,unitIds:['unit-3'],location:'auto'});
});

test('muster holds every finished slot, including duplicates, through save and resumes suspended orders with overflow',()=>{
  let s=play(start(),'SetCityProduction',{cityId,itemId:'settler',queue:['warrior']});
  train(s,4);
  const initial=recruitmentNeeds(s,owner).total;
  s=muster(s,'warrior','warrior','狩猟犬');
  train(s,cost*2);
  assert.equal(troops(s).length,5);
  assert.equal(production(s).muster.completed,2);
  assert.equal(recruitmentNeeds(s,owner).total,initial+3);
  s=reload(s);
  train(s,allItems['狩猟犬'].productionCost+2);
  const p=s.parties[latest(s).partyId];
  assert.deepEqual(p.unitIds.map(id=>s.units[id].typeId),['warrior','warrior','狩猟犬']);
  assert.equal(p.leaderUnitId,p.unitIds[0]);
  assert.equal(p.activationState,'ready');
  assert.equal(production(s).muster,undefined);
  assert.equal(production(s).currentItemId,'settler');
  assert.deepEqual(production(s).queue,['warrior']);
  assert.equal(production(s).progressByItem.settler,6);
  assert.deepEqual(reload(s).parties,s.parties);
});

test('a purchase cannot finish a muster and cancellation deploys only completed slots exactly once',()=>{
  let s=muster(start(),'warrior','warrior','warrior');
  s=buy(s);
  assert.equal(production(s).muster.completed,0);
  assert.equal(troops(s).length,6);
  train(s,cost*2+3);
  s=play(reload(s),'CancelMuster',{cityId});
  assert.equal(troops(s).length,8);
  assert.equal(new Set(troops(s).slice(5).map(u=>u.location)).size,3);
  for (const u of troops(s).slice(5)) assert.equal(s.parties[u.partyId].unitIds.length,1);
  assert.equal(production(s).progressByItem.warrior,3);
  assert.equal(production(s).currentItemId,null);
  assert.deepEqual(production(s).queue,[]);
  refuse(s,'CancelMuster',{cityId});
  const empty=play(muster(s,'warrior','warrior'),'CancelMuster',{cityId});
  assert.equal(troops(empty).length,8);
  assert.deepEqual(reload(empty).cities,empty.cities);
});

test('invalid or locked slots, overwritten orders and corrupted saves are rejected',()=>{
  const s=start();
  for (const types of [null,['warrior'],Array(6).fill('warrior'),['warrior','library'],['warrior','archer'],['bad','warrior']])
    refuse(s,'StartMuster',{cityId,types});
  refuse(s,'StartMuster',{cityId:'city-2',types:['warrior','warrior']});
  const a=muster(s,'warrior','狩猟犬');
  refuse(a,'SetCityProduction',{cityId,itemId:'warrior',queue:[]});
  refuse(a,'StartDistrict',{cityId,itemId:'冒険者街',tileKey:city(a).centerHex});
  refuse(a,'StartMuster',{cityId,types:['warrior','warrior']});
  production(a).muster.completed=2;
  assert.throws(()=>reload(a));
  production(a).muster.completed=0;
  production(a).queue[0]='warrior';
  assert.throws(()=>reload(a));
  production(s).readyGroups=[['library']];
  assert.throws(()=>reload(s));
});

test('when every launch tile is occupied the complete party waits, saves, and deploys once a move opens a slot',()=>{
  let s=muster(start(),'warrior','settler');
  // Fill the launch radius with movable individual recruits.
  const cells=[...nearbyLand(s,{ownerId:owner,location:city(s).centerHex,unitIds:[]},'launch')];
  for (let i=0;i<cells.length;i++) completeItem(s,city(s),'warrior','purchase',[]);
  assert.equal(production(s).readyGroups,undefined);
  train(s,cost+allItems.settler.productionCost);
  assert.deepEqual(production(s).readyGroups,[['warrior','settler']]);
  s=reload(s);
  const size=troops(s).length;
  // Stepping into this lodge also adds a dog. The older order goes first.
  const edge=troops(s).find(u=>u.location==='-9,0,9');
  s=play(s,'MoveParty',{partyId:edge.partyId,path:['-9,1,8']});
  assert.deepEqual(production(s).readyGroups,[['狩猟犬']]);
  assert.equal(troops(s).length,size+2);
  assert.equal(latest(s).location,edge.location);
  assert.equal(s.parties[latest(s).partyId].unitIds.length,2);
  s=reload(s);
  const free=troops(s).slice(5).find(u=>u.id!==edge.id && u.location!==edge.location &&
    [...getReachablePartyPaths(s,s.parties[u.partyId])].some(([key])=>!s.exploration.huts[key]));
  const [,route]=[...getReachablePartyPaths(s,s.parties[free.partyId])].find(([key])=>!s.exploration.huts[key]);
  s=play(s,'MoveParty',{partyId:free.partyId,path:route.path});
  assert.equal(production(s).readyGroups,undefined);
  assert.equal(troops(s).length,size+3);
  assert.equal(latest(s).typeId,'狩猟犬');
  assert.deepEqual(reload(s).parties,s.parties);
});
