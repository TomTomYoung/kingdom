import test from 'node:test';
import assert from 'node:assert/strict';
import {createKingdomGame} from '../src/core/continent.js';
import {HumanController} from '../src/core/human-controller.js';
import {RuleSystem} from '../src/core/rule-system.js';
import {command} from '../src/core/commands.js';
import {restoreGameState} from '../src/core/game-state.js';
import {enableTurnFlow} from '../src/core/turn-tasks.js';
import {enableLand} from '../src/systems/land-system.js';
import {resetAtlasParty} from '../src/systems/realm-effects.js';
import {finishTraining} from '../src/systems/deployment.js';
import {armyPace,marchProfile} from '../src/systems/field-movement.js';
import {marchCost,getReachablePartyPaths,planMarch,validatePartyPath} from '../src/systems/movement-system.js';
import {clearShot} from '../src/systems/field-terrain.js';
import {fieldOrder,targetArea} from '../src/ui/field-orders.js';
import {playerView} from '../src/ui/discovery-view.js';
import {marchOrders} from '../src/ui/march-orders.js';
import {productionEffect} from '../src/ui/production-effects.js';
import {createUnit} from '../src/models/unit.js';

const owner='kingdom-1', controller=new HumanController(owner);
const home='-10,0,10', one='-9,0,9', two='-8,0,8', three='-7,0,7';
const party=s=>s.parties['party-1'], enemy=s=>s.parties['party-2'];
const order=(s,k,mode)=>fieldOrder(s,party(s),k,controller,mode);
function execute(s,cmd) {
  const r=RuleSystem.execute(s,cmd);
  assert.ok(r.ok,r.reason);
  return r;
}
function start(){
  const s=enableLand(enableTurnFlow(createKingdomGame(117)));
  return execute(s,controller.startTurn(s)).state;
}
function battle(k=one) {
  const s=start(), q=enemy(s);
  s.kingdoms[owner].stockpiles.mana=30;
  q.location=k;
  for (const id of q.unitIds) s.units[id].location=k;
  return s;
}
function flatten(s,...keys) {
  for (const key of keys) Object.assign(s.world.tiles[key],{terrainId:'plains',land:undefined,water:null});
}

test('right-click prioritises melee while buttons choose one method, never a fallback',()=>{
  const s=battle(), before=JSON.stringify(s);
  assert.equal(order(s,one).id,'melee');
  assert.equal(order(s,one,'ranged').count,3);
  assert.equal(order(s,one,'arcane-wave').build().payload.abilityId,'arcane-wave');
  assert.equal(order(s,one,'magic').ok,false);
  assert.equal(order(s,one,'move').ok,false);
  assert.equal(order(s,two,'ranged'),null);
  assert.equal(JSON.stringify(s),before);
  const r=execute(s,order(s,one,'ranged').build());
  assert.equal(party(r.state).location,home);
  assert.equal(r.events.some(e=>e.counter),false);
  assert.equal(party(r.state).movementRemaining,0);
  assert.equal(order(r.state,one).ok,false);
});

test('each shot uses just the members in range. The last archer cannot borrow artillery range',()=>{
  const s=battle(three);
  flatten(s,one,two,three);
  assert.equal(order(s,three).count,1);
  assert.equal(order(s,three).id,'ranged');
  assert.equal(order(s,three,'melee').ok,false);
  assert.equal(order(s,three,'arcane-bolt').ok,false);
  const siege=s.units[party(s).unitIds[4]];
  siege.currentHp=0;
  assert.equal(order(s,three).ok,false);
  assert.equal(targetArea(s,party(s),controller,'ranged').area.has(three),false);
  const v=playerView(s);
  if (!v.visible.has(three)) assert.equal(order(v,three),null);
});

test('blocked physical shots can yield to magic. Only the chosen spell spends its charge and mana',()=>{
  const s=battle(two);
  flatten(s,one);
  assert.equal(order(s,two).id,'ranged');
  s.world.tiles[one].terrainId='forest';
  assert.equal(clearShot(s,home,two),false);
  assert.match(order(s,two,'ranged').reason,/射線/);
  const spell=order(s,two);
  assert.equal(spell.id,'arcane-bolt');
  const cmd=spell.build(), id=cmd.payload.casterUnitId;
  const r=execute(s,cmd);
  assert.equal(r.state.units[id].charges['arcane-bolt'],2);
  assert.equal(r.state.units[id].charges['arcane-wave'],2);
  assert.equal(r.state.kingdoms[owner].stockpiles.mana,24);
  assert.equal(party(r.state).location,home);
  s.kingdoms[owner].stockpiles.mana=0;
  assert.equal(order(s,two).ok,false);
  assert.equal(order(s,two,'arcane-bolt').ok,false);
  s.world.tiles[home].land.relief='hills';
  assert.ok(clearShot(s,home,two));
});

test('innate magic is separate from physical fire and cannot turn limited archer spells into free attacks',()=>{
  const s=battle(two), p=party(s), id=p.unitIds[0];
  assert.equal(order(s,two,'magic').ok,false);
  s.units[id]={...createUnit(id,owner,'僧侶',home),partyId:p.id};
  const magic=order(s,two,'magic');
  assert.equal(magic.count,1);
  assert.equal(magic.build().payload.attackType,'magic');
  const r=execute(s,magic.build());
  assert.ok(r.events.some(e=>e.type==='CombatDamage' && e.attackType==='magic'));
  assert.equal(party(r.state).location,home);
  s.units[id].statusEffects=['stun'];
  assert.equal(order(s,two,'magic').ok,false);
});

test('a melee victory advances every member, while shooting at the same enemy leaves the party in place',()=>{
  for (const mode of ['melee','ranged']) {
    const s=battle(), q=enemy(s);
    for (const id of q.unitIds) {
      const u=s.units[id];u.hp=u.currentHp=id===q.leaderUnitId?1:0;
      if (!u.hp) u.status='downed';
    }
    const r=execute(s,order(s,one,mode).build()), p=party(r.state);
    assert.equal(enemy(r.state).status,'defeated');
    assert.equal(p.location,mode==='melee'?one:home);
    assert.ok(p.unitIds.every(id=>r.state.units[id].location===p.location));
    assert.equal(p.activationState,'ended');
  }
});

test('thieves on the map can be attacked at range without stepping on their tile or duplicating rewards',()=>{
  const s=start(), thief=s.exploration.roamers.find(x=>x.role==='盗賊');
  thief.key=two;thief.hp=1;
  flatten(s,one);
  const shot=order(s,two);
  assert.equal(shot.id,'ranged');
  assert.equal(shot.count,3);
  const r=execute(s,shot.build());
  assert.equal(party(r.state).location,home);
  assert.equal(r.events.filter(e=>e.treasureId).length,1);
  assert.ok(!r.events.some(e=>e.type==='CombatDamage'));
  assert.equal(order(r.state,two),null);
  const adjacent=start(), next=adjacent.exploration.roamers.find(x=>x.role==="盗賊");
  next.key=one;next.hp=1;
  const won=execute(adjacent,order(adjacent,one).build()).state;
  assert.equal(party(won).location,one);
  assert.deepEqual(restoreGameState(JSON.stringify(won)),won);
});

test('slowest speed, seats, several carriers and the loss of a driver',()=>{
  const foot=createUnit('f',owner,'warrior',home);
  const rider={...foot,typeId:'騎兵',movement:4}, cart={...foot,typeId:'戦車兵',movement:3};
  const pace=(...us)=>marchProfile(us).speed;
  assert.equal(pace(foot,{...foot,movement:1}),1);
  assert.equal(pace({...foot,typeId:'銃騎兵',movement:4},foot),2);
  assert.equal(pace(rider,foot),4);
  assert.equal(pace(rider,foot,foot),2);
  assert.equal(pace(cart,foot,foot),3);
  assert.equal(pace(cart,foot,foot,foot),2);
  assert.equal(pace(cart,rider,foot,foot,foot),3);
  assert.equal(pace({...rider,currentHp:0},foot),2);
});

test('fresh cavalry is immediately mobile, rally ends its action and resets to the real party speed',()=>{
  const s=start(), city=s.cities['city-1'];
  const add=type=>{
    const events=[];
    finishTraining(s,city,type,'purchase',events);
    return s.parties[events.find(e=>e.type==='TroopsDeployed').partyId];
  };
  const rider=add('騎兵'), foot=add('warrior');
  assert.equal(rider.movementRemaining,4);
  assert.match(productionEffect(s,city,'戦車兵').details.join(''),/同乗/);
  const r=execute(s,command('RallyUnits',owner,1,{partyId:rider.id,unitIds:foot.unitIds},'mount'));
  const p=r.state.parties[rider.id];
  assert.equal(p.movementRemaining,0);
  assert.equal(p.movementMaximum,4);
  resetAtlasParty(r.state,p);
  assert.equal(armyPace(r.state,p),4);
  assert.equal(p.movementMaximum,4);
});

test('terrain, road networks and shared enemy zones agree in path previews and actual commands',()=>{
  const s=battle(one), p=party(s), step='-9,-1,10', next='-9,-2,11';
  flatten(s,step,next);
  s.world.tiles[step].ownerId=owner;
  s.world.tiles[step].terrainId='forest';
  assert.equal(marchCost(s,p,s.world.tiles[step]),2);
  s.chronicle.completed.push('道路網');
  assert.equal(marchCost(s,p,s.world.tiles[step]),1);
  assert.equal(validatePartyPath(s,p,[step]).cost,2);
  assert.equal(getReachablePartyPaths(s,p).get(step).cost,2);
  assert.equal(validatePartyPath(s,p,[step,next]).ok,false);
  assert.equal(execute(s,controller.moveParty(s,p.id,[step])).state.parties[p.id].movementRemaining,0);
  const march=planMarch(s,p,next);
  if (march) assert.ok(validatePartyPath(s,p,march.prefix).ok);
});

test('march orders survive storage outside game state, re-plan each turn and stop for danger',()=>{
  const s=start(), key='-12,0,12', p=party(s), routes=new Map();
  const restored=restoreGameState(JSON.stringify({...s,fieldMarch:[[p.id,key],['party-2',key],['fake',key]]}),routes);
  assert.deepEqual(restored,s);
  assert.deepEqual([...routes],[[p.id,key]]);
  const v=playerView(restored);
  assert.ok(planMarch(v,party(v),key).turns>1);
  assert.ok(marchOrders(v,owner,routes).length);
  const threatened=battle(one);
  assert.deepEqual(marchOrders(playerView(threatened),owner,routes),[]);
});

test('an existing expedition keeps the old replay prefix across migration and the next command',()=>{
  const s=start(), p=party(s);
  delete s.unified.orders;
  s.chronicle.completed.push('狩猟団');
  s.kingdoms[owner].progress.culture=100;
  p.location=s.chronicle.entrance;
  for (const id of p.unitIds) s.units[id].location=p.location;
  const act=(state,action,extra={})=>execute(state,command('Expedition',owner,1,
    {partyId:p.id,action,...extra},'legacy-'+action)).state;
  const old=act(s,'survey');
  const read=x=>restoreGameState(JSON.stringify(x));
  const current=read(old);
  assert.equal(current.unified.origin.ordersOffset,current.commandLog.length);
  assert.deepEqual(read(current),current);
  const entered=act(current,'enter',{target:1});
  assert.deepEqual(read(entered),entered);
});
