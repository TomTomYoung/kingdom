import test from 'node:test';
import assert from 'node:assert/strict';
import { createKingdomGame } from '../src/core/continent.js';
import { restoreGameState } from '../src/core/game-state.js';
import { enableTurnFlow, pendingTurnTasks } from '../src/core/turn-tasks.js';
import { enableLand } from '../src/systems/land-system.js';
import { neighbors, developmentOf, knowledge, route, unlockedTechs } from '../src/core/chronicle.js';
import { packChronicle } from '../src/core/chronicle-save.js';
import { command } from '../src/core/commands.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { continentRound } from '../src/core/continent-round.js';
import { vessels, transported } from '../src/core/naval-data.js';
import { marchCost, validatePartyPath, planMarch } from '../src/systems/movement-system.js';
import { validatePartyAttack } from '../src/systems/combat-system.js';
import { validateCitySite } from '../src/systems/founding-system.js';
import { claimTileForCity } from '../src/systems/city-territory.js';
import { launchCost, launchSites } from '../src/systems/maritime.js';
import { siteAt } from '../src/systems/realm-catalog.js';

const id='kingdom-1', pid='party-1';
const attempt=(s,type,data={})=>RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,data,'ship-'+s.commandLog.length));
function send(s,type,data) {
  const r=attempt(s,type,data);
  assert.ok(r.ok,type+': '+r.reason);
  return r.state;
}
function start() {
  return send(enableLand(enableTurnFlow(createKingdomGame(117))),'StartTurn');
}
function round(s) {
  for(const t of pendingTurnTasks(s)) s=send(s,'SkipTurnAction',{taskId:t.id});
  const ai=continentRound(send(s,'EndTurn'));
  let r;
  do r=ai.next(); while(!r.done);
  return r.value;
}
function study(s,name,owner=id) {
  const c=developmentOf(s,owner), k=s.kingdoms[owner];
  for (const key of route(name,c.completed)) {
    k.progress.science+=knowledge.get(key).cost;
    c.completed.push(key);
  }
  k.research.completedTechnologyIds=unlockedTechs(c);
}
function relocate(s,p,key) {
  p.location=key;
  for(const uid of p.unitIds) s.units[uid].location=key;
}
function place(s,water) {
  const all=Object.values(s.world.tiles);
  const land=t=>t.land&&!t.ownerId&&!siteAt(s,t.key);
  const t=all.find(t=>t.water===water && neighbors(s,t.key).some(land) &&
    (water!=='sea'||neighbors(s,t.key).some(x=>x.water==='sea'&&neighbors(s,x.key).some(land))));
  const bank=neighbors(s,t.key).find(land);
  relocate(s,s.parties[pid],bank.key);
  return {tileKey:t.key,bankKey:bank.key,partyId:pid};
}
const reload=s=>restoreGameState(JSON.stringify(packChronicle(s)));

test('engineering builds one permanent public crossing without changing a previous snapshot',()=>{
  let s=start();
  const {partyId,tileKey}=place(s,'river'), data={partyId,tileKey}, bank=s.parties[pid].location;
  assert.match(attempt(s,'BuildBridge',data).reason,/工学/);
  study(s,'工学');
  assert.equal(marchCost(s,s.parties[pid],s.world.tiles[tileKey]),null);
  const old=s, gold=s.kingdoms[id].stockpiles.gold;
  const far=Object.values(s.world.tiles).find(t=>t.water==='river'&&!neighbors(s,bank).includes(t));
  assert.equal(attempt(s,'BuildBridge',{partyId,tileKey:far.key}).ok,false);
  s.kingdoms[id].stockpiles.gold=14;
  assert.equal(attempt(s,'BuildBridge',data).ok,false);
  s.kingdoms[id].stockpiles.gold=gold;
  s=send(s,'BuildBridge',data);
  assert.equal(old.world.tiles[tileKey].water,'river');
  const bridge=s.world.tiles[tileKey];
  assert.equal(bridge.water,'bridge');
  assert.equal(s.kingdoms[id].stockpiles.gold,gold-15);
  assert.equal(s.parties[pid].activationState,'ended');
  assert.equal(marchCost(s,s.parties['party-2'],bridge),1);
  assert.equal(validateCitySite(s,id,tileKey).ok,false);
  assert.throws(()=>claimTileForCity(s,s.cities['city-1'],bridge));
  assert.deepEqual(reload(s),s);
  s=round(s);
  assert.equal(attempt(s,'BuildBridge',data).ok,false);
  s=send(s,'MoveParty',{partyId,path:[tileKey]});
  assert.equal(s.parties[pid].movementRemaining,1);
  assert.deepEqual(reload(s),s);
});

test('embark, sail and land pay edge costs, preserve membership and restrict transport actions',()=>{
  let s=start();
  const {tileKey,bankKey,partyId}=place(s,'sea');
  const first=s.world.tiles[tileKey], p=s.parties[pid], members=p.unitIds;
  const second=neighbors(s,tileKey).find(t=>t.water==='sea'&&neighbors(s,t.key).some(x=>x.land&&!siteAt(s,x.key)));
  const landing=neighbors(s,second.key).find(x=>x.land&&!siteAt(s,x.key));
  assert.equal(planMarch(s,p,tileKey),null);
  assert.equal(attempt(s,'MoveParty',{partyId,path:[tileKey]}).ok,false);
  study(s,'測量と造船');
  assert.equal(marchCost(s,s.parties['party-2'],first),null);
  assert.equal(planMarch(s,p,tileKey).turns,1);
  assert.equal(validatePartyPath(s,p,[tileKey,second.key]).ok,false);
  assert.equal(marchCost(s,p,second,tileKey),1);
  assert.equal(marchCost(s,p,s.world.tiles[bankKey],tileKey),2);
  s=send(s,'MoveParty',{partyId,path:[tileKey]});
  assert.ok(transported(s,s.parties[pid]));
  assert.ok(s.eventLog.some(e=>e.type==='Embarked'));
  assert.equal(s.parties[pid].movementRemaining,0);
  assert.match(validatePartyAttack(s,s.parties[pid],s.parties['party-2'],'ranged').reason,/輸送船/);
  assert.deepEqual(reload(s),s);
  s=round(s);
  assert.equal(attempt(s,'SplitParty',{partyId,unitIds:[members[0]],location:bankKey}).ok,false);
  s=send(s,'MoveParty',{partyId,path:[second.key]});
  assert.equal(s.parties[pid].movementRemaining,1);
  assert.equal(attempt(s,'MoveParty',{partyId,path:[landing.key]}).ok,false);
  s=send(round(s),'MoveParty',{partyId,path:[landing.key]});
  assert.deepEqual(s.parties[pid].unitIds,members);
  assert.ok(members.every(uid=>s.units[uid].location===landing.key));
  assert.ok(s.eventLog.some(e=>e.type==='Disembarked'));
  assert.deepEqual(reload(s),s);
});

test('coastal shipbuilding respects research, occupancy, treasury and ship-only movement',()=>{
  for (const [ship,v] of Object.entries(vessels)) {
    let s=start();
    const site=place(s,'sea'), data={...site,ship};
    const gold=s.kingdoms[id].stockpiles.gold=300;
    assert.equal(attempt(s,'LaunchShip',data).ok,false);
    assert.equal(attempt(s,'PurchaseCityItem',{itemId:ship,cityId:'city-1',currency:'gold'}).ok,false);
    assert.equal(attempt(s,'SetCityProduction',{itemId:ship,cityId:'city-1',queue:[]}).ok,false);
    study(s,'測量と造船');
    if (v.tech!=='測量と造船')assert.equal(attempt(s,'LaunchShip',data).ok,false);
    study(s,v.tech);
    assert.equal(attempt(s,'LaunchShip',{...data,partyId:'party-2'}).ok,false);
    assert.equal(attempt(s,'LaunchShip',{...data,ship:'toString'}).ok,false);
    assert.ok(launchSites(s,id).some(t=>t.tileKey===site.tileKey));
    s=send(s,'LaunchShip',data);
    const launched=s.eventLog.find(e=>e.type==='ShipLaunched'), uid=launched.unitId;
    const fleet=s.parties[launched.partyId];
    assert.equal(s.units[uid].typeId,ship);
    assert.equal(s.kingdoms[id].stockpiles.gold,gold-v.gold);
    assert.equal(fleet.activationState,'ended');
    assert.equal(s.parties[pid].activationState,'ended');
    assert.deepEqual(reload(s),s);
    s=round(s);
    assert.equal(s.parties[fleet.id].movementRemaining,v.speed);
    assert.equal(attempt(s,'LaunchShip',data).ok,false);
    assert.equal(marchCost(s,s.parties[fleet.id],s.world.tiles[site.bankKey]),null);
    const sea=neighbors(s,site.tileKey).find(t=>t.water==='sea');
    s=send(s,'MoveParty',{partyId:fleet.id,path:[sea.key]});
    assert.equal(s.parties[fleet.id].movementRemaining,v.speed-1);
    assert.deepEqual(reload(s),s);
    relocate(s,s.parties[fleet.id],site.bankKey);
    assert.throws(()=>reload(s));
  }
});

test('a completed port discounts the launch on its own tile, never on another shore',()=>{
  const s=start(), site=place(s,'sea'), city=s.cities['city-1'];
  const bank=claimTileForCity(s,city,s.world.tiles[site.bankKey]);
  for (const [dock,discount] of [['港湾区',10],['軍港区',20]]) {
    s.chronicle.sites[city.id]={[dock]:bank.key};
    city.buildings=[];
    assert.equal(launchCost(s,bank,'哨戒艇'),38);
    city.buildings=[dock];
    assert.equal(launchCost(s,bank,'哨戒艇'),38-discount);
  }
});

test('AI studies, builds bridges, launches ships, sails, lands and fires with normal commands',()=>{
  let s=start();
  for (let i=0;i<40&&!s.gameResult;i++)s=round(s);
  const fleets=s.eventLog.filter(e=>e.type==='ShipLaunched');
  assert.ok(fleets.length>0);
  for (const event of ['BridgeBuilt','Embarked','Disembarked'])assert.ok(s.eventLog.some(e=>e.type===event),event);
  assert.ok(s.commandLog.some(c=>c.type==='AttackParty'&&c.payload.attackType==='ranged'&&
    fleets.some(e=>e.partyId===c.payload.attackerPartyId)));
  assert.ok(s.commandLog.filter(c=>['LaunchShip','BuildBridge'].includes(c.type)).every(c=>c.playerId!==id));
  assert.deepEqual(reload(s),s);
});

test('two kingdoms can commission warships and engage one another at sea',()=>{
  let s=start();
  const site=place(s,'sea');
  study(s,'測量と造船');
  s=send(s,'LaunchShip',{...site,ship:'哨戒艇'});
  const us=s.eventLog.find(e=>e.type==='ShipLaunched');
  const enemy='kingdom-2', foe=Object.values(s.parties).find(p=>p.ownerId===enemy);
  const bank=t=>t.land&&!t.ownerId&&!siteAt(s,t.key)&&t.key!==site.bankKey;
  const water=neighbors(s,site.tileKey).find(t=>t.water==='sea'&&neighbors(s,t.key).some(bank));
  const coast=neighbors(s,water.key).find(bank);
  s.activePlayerId=enemy;
  s.activePlayerIndex=s.turnOrder.indexOf(enemy);
  study(s,'測量と造船',enemy);
  relocate(s,foe,coast.key);
  Object.assign(foe,{activationState:'ready',movementRemaining:2,attacksRemaining:1});
  s=send(s,'LaunchShip',{bankKey:coast.key,tileKey:water.key,partyId:foe.id,ship:'哨戒艇'});
  const them=s.eventLog.find(e=>e.type==='ShipLaunched'&&e.ownerId===enemy);
  s.activePlayerId=id;
  s.activePlayerIndex=0;
  Object.assign(s.parties[us.partyId],{activationState:'ready',movementRemaining:5,attacksRemaining:1});
  const orders={attackerPartyId:us.partyId,defenderPartyId:them.partyId};
  assert.equal(attempt(s,'AttackParty',{...orders,attackType:'melee'}).ok,false);
  const before=s.units[them.unitId].currentHp;
  s=send(s,'AttackParty',{...orders,attackType:'ranged'});
  assert.ok(s.units[them.unitId].currentHp<before);
  assert.equal(s.parties[us.partyId].attacksRemaining,0);
  assert.deepEqual(reload(s),s);
});
