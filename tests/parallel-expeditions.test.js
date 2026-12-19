import test from 'node:test';
import assert from 'node:assert/strict';
import { RuleSystem } from '../src/core/rule-system.js';
import { command } from '../src/core/commands.js';
import { prepareExpedition } from '../src/core/expedition-start.js';
import { createChronicleGameState } from '../src/core/scenarios.js';
import { enableTurnFlow, listTurnTasks, pendingTurnTasks } from '../src/core/turn-tasks.js';
import { restoreGameState } from '../src/core/game-state.js';
import { packChronicle } from '../src/core/chronicle-save.js';
import { ruin, route, spent } from '../src/core/chronicle.js';
import { occupiesMapTile } from '../src/models/party.js';
import { capacity, defaultOrders, deploymentTiles, expeditionPayload, runs } from '../src/systems/sorties.js';
import { getReachablePartyPaths } from '../src/systems/movement-system.js';

const owner='kingdom-1', a='party-1',b='party-2',cityId='city-1';
const run=(s,id=a)=>s.chronicle.dungeon.runs[id], d=s=>s.chronicle.dungeon, bank=s=>s.kingdoms[owner];
function issue(s,type,payload={}){
  return RuleSystem.execute(s,command(type,owner,s.currentTurn,payload,'order-'+s.commandLog.length));
}
function play(s,type,payload){
  const result=issue(s,type,payload);
  assert.ok(result.ok,type+' '+JSON.stringify(payload)+' '+result.reason);
  return result.state;
}
function deny(s,type,payload){
  const snapshot=JSON.stringify(s), result=issue(s,type,payload);
  assert.equal(result.ok,false);assert.equal(result.state,s);
  assert.deepEqual(result.events,[]);assert.equal(JSON.stringify(s),snapshot);
}
const act=(s,id,key,v)=>play(s,'Expedition',expeditionPayload(s,id,key,v));
const reject=(s,id,key,v)=>deny(s,'Expedition',expeditionPayload(s,id,key,v));
const orders=(s,id,o)=>act(s,id,'orders',{...defaultOrders(),...o});
const walk=(s,id,...path)=>path.reduce((x,n)=>act(x,id,'explore',n),s);
const next=s=>play(s,'AdvanceChronicle',{skipPending:true,turns:1});
const batch=s=>play(s,'AdvanceChronicle',{skipPending:true});
const start=()=>play(enableTurnFlow(createChronicleGameState(117)),'StartTurn');
const first=prepareExpedition(start()),dual=prepareExpedition(start(),true);
function roundtrip(s){
  const copy=restoreGameState(JSON.stringify(packChronicle(s)));
  assert.deepEqual(copy,s);
  return copy;
}
function fixture(setup){
  let s=start(),survey=dual.commandLog.findIndex(x=>x.payload.action==='survey');
  for(const [index,cmd] of dual.commandLog.entries()){
    if(index===0)continue;
    if(index===survey)setup(s);
    const result=RuleSystem.execute(s,cmd);assert.ok(result.ok,result.reason);s=result.state;
  }
  return s;
}
function enable(s,name){
  for(const key of route(name,s.chronicle.completed))s.chronicle.completed.push(key);
  for(const [key,t] of [['science','T'],['culture','C']])bank(s).progress[key]=Math.max(bank(s).progress[key],spent(s.chronicle,t));
  s.chronicle.manaSpent=spent(s.chronicle,'M');
}
function teams(){
  let s=walk(dual,a,1,3);s=act(walk(s,b,2),b,'avoid');
  s=next(s);return walk(walk(s,a,6,7),b,5,8);
}
test('P01 only the deployed participants are locked, the gate and government stay usable',()=>{
  const g=first.parties[a];
  assert.equal(g.movementRemaining,0);assert.equal(occupiesMapTile(g),false);
  reject(first,a,'explore',1);reject(first,a,'return');
  let s=play(first,'SetCityDevelopment',{cityId,policy:'science'});
  s=play(s,'Study',{track:'T',goal:'文字'});
  s=play(s,'SetCityProduction',{cityId,itemId:'洞窟案内人',queue:[]});
  s=play(s,'SetWorkPriority',{cityId,tileKey:'1,-1,0',priority:true});
  s=next(s);
  assert.ok(s.cities[cityId].production.progressByItem['洞窟案内人']>0);
  assert.equal(s.parties[a].movementRemaining,2);
  assert.equal(getReachablePartyPaths(s,s.parties[a]).size,0);
  for(const [type,extra] of [['MoveParty',{path:['1,-1,0']}],['SetFormation',{formation:g.formation}],['FoundCity',{settlerUnitId:'unit-2'}],['RestParty',{}],['SplitParty',{unitIds:['unit-2'],location:'1,-1,0'}]])
    deny(s,type,{partyId:a,...extra});
  deny(s,'CreateParty',{unitIds:['unit-2'],location:ruin});
  deny(s,'MergeParties',{sourcePartyId:b,targetPartyId:a});
  assert.ok(listTurnTasks(s).some(t=>t.id==='expedition:'+a));
  assert.ok(!listTurnTasks(s).some(t=>t.id==='party:'+a));
  assert.equal(runs(roundtrip(dual)).length,2);roundtrip(s);
});
test('P02 ordinary EndTurn and one-turn advance collect once, restore spent movement only once',()=>{
  let s=walk(dual,a,1), t=s;
  for(const task of pendingTurnTasks(t))t=play(t,'SkipTurnAction',{taskId:task.id});
  t=play(roundtrip(t),'EndTurn');
  const u=next(s);
  for(const key of ['parties','kingdoms','cities','chronicle','currentTurn'])assert.deepEqual(t[key],u[key]);
  assert.equal(t.eventLog.filter(e=>e.type==='TurnSettled'&&e.turn===18).length,1);
  assert.equal(t.parties[a].movementRemaining,2);deny(t,'StartTurn',{});roundtrip(t);
});
test('P03 one cache per floor visit, no free movement, no double claim, stale orders fail',()=>{
  let s=walk(walk(dual,a,1),b,1);
  assert.equal(run(s).cargo.length,1);assert.equal(run(s,b).cargo.length,0);assert.equal(run(s,b).food,8);
  reject(s,b,'explore',7);
  const old=expeditionPayload(s,a,'return');
  s=act(act(s,a,'return'),b,'return');
  assert.equal(d(s).queue.length,2);assert.equal(d(s).receipts.length,2);
  s=next(roundtrip(s));
  assert.equal(s.eventLog.filter(e=>e.type==='ExpeditionCredited').length,2);
  assert.equal(d(s).queue.length,1);assert.ok(occupiesMapTile(s.parties[a]));assert.ok(!occupiesMapTile(s.parties[b]));
  reject(s,b,'deploy',ruin);
  const tile=deploymentTiles(s,d(s).queue[0])[0];
  s=act(s,b,'deploy',tile);assert.equal(s.parties[b].movementRemaining,0);
  s=act(s,a,'enter',1);s=next(s);deny(s,'Expedition',old);
  assert.equal(run(s).visit,2);assert.equal(run(roundtrip(walk(s,a,1))).cargo.length,1);
});
test('P04 joint assault uses independent attacks, one counter and one seal for the lead',()=>{
  let s=teams();
  reject(s,b,'assist',1);s=act(s,a,'attack');
  const hp=s.units['unit-1'].hp, enemy=run(s).encounter.hp;
  s=act(roundtrip(s),b,'assist',1);
  assert.equal(run(s).encounter.hp,enemy-13);
  assert.equal(s.units['unit-1'].hp,hp);
  assert.equal(s.parties[b].attacksRemaining,0);reject(s,b,'assist',1);
  s=act(next(s),a,'attack');
  assert.equal(d(s).cleared,1);
  assert.equal(run(s).cargo.at(-1).kind,'keeper');
  s=act(s,b,'return');s=next(s);s=act(s,a,'return');
  assert.deepEqual(d(s).relics,[]);
  s=next(roundtrip(s));assert.deepEqual(d(s).relics,[1]);
  const reports=s.eventLog.filter(e=>e.type==='ExpeditionCredited');
  assert.deepEqual(['gold','science','mana','culture'].map(k=>reports.reduce((n,e)=>n+e[k],0)),[28,6,7,15]);
  assert.equal(d(s).queue.length,1);roundtrip(s);
});
test('P05 adjacent rescue costs two supplies, preserves cargo and the wounded enemy',()=>{
  let s=fixture(s=>{for(const u of Object.values(s.units))u.currentHp=u.hp=2});
  s=act(walk(s,a,1,3),b,'wait');s=next(s);
  s=walk(s,a,6,7);s=act(s,a,'attack');
  s=walk(s,b,1,3);s=next(s);s=act(s,a,'attack');
  assert.equal(run(s).encounter.kind,'stranded');
  const enemy=run(s).abandoned;assert.ok(enemy.hp<enemy.maxHp);
  s=walk(s,b,6);const food=run(s,b).food;
  s=act(roundtrip(s),b,'extract',1);
  assert.equal(run(s,b).food,food-2);assert.equal(s.units['unit-1'].hp,6);
  assert.equal(d(s).receipts[0].items.length,3);
  reject(s,a,'rescue');s=walk(next(s),b,7);
  assert.deepEqual(run(s,b).encounter,enemy);roundtrip(s);
});
test('P06 separate floors, later arrival joins the same visit and cannot reroll the cache',()=>{
  let s=fixture(s=>enable(s,'工学'));
  s=walk(s,a,1,3);s=walk(next(s),a,6,7);
  while(run(s).encounter)s=next(act(s,a,'attack'));
  s=act(s,a,'descend');assert.equal(run(s).floor,2);
  assert.equal(run(s,b).floor,1);assert.ok(d(s).floors[1].cleared);
  s=walk(s,b,1);assert.equal(run(s,b).cargo.length,0);
  s=act(s,b,'return');s=next(s);
  assert.ok(!d(s).floors[1]);assert.equal(run(s).food,3);
  s=act(s,b,'enter',2);assert.equal(run(s,b).visit,run(s).visit);roundtrip(s);
});
test('P07 payment happens on settlement before research, never twice, no border culture bonus',()=>{
  let s=walk(dual,a,1,3);s=walk(next(s),a,6);
  const before=bank(s).stockpiles.gold;
  s=act(s,a,'return');assert.equal(bank(s).stockpiles.gold,before);
  s=play(s,'Study',{track:'T',goal:'文字'});const old=s.cities[cityId].localCultureProgress;
  const t=next(roundtrip(s)),events=t.eventLog.filter(e=>e.turn===s.currentTurn);
  assert.ok(events.findIndex(e=>e.type==='ExpeditionCredited')<events.findIndex(e=>e.type==='YieldCollected'));
  assert.equal(t.cities[cityId].localCultureProgress,old+t.cities[cityId].yieldSummary.culture);
  assert.equal(bank(t).stockpiles.gold,before+18+t.cities[cityId].yieldSummary.gold);
  assert.equal(next(t).eventLog.filter(e=>e.type==='ExpeditionCredited').length,1);
});
test('P08 delegated routes and batch stop at the same decision, allow manual override, reject cycles',()=>{
  let s=orders(dual,a,{mode:'route',route:[1,3,6]});
  s=orders(s,b,{mode:'support',partner:1});
  reject(s,a,'orders',{...defaultOrders(),mode:'support',partner:2});
  reject(s,a,'orders',{...defaultOrders(),mode:'route',route:[7]});
  const t=next(next(s)),u=batch(s);
  assert.equal(u.currentTurn,20);
  assert.deepEqual(u.chronicle,t.chronicle);assert.deepEqual(u.parties,t.parties);
  assert.equal(run(u).room,6);roundtrip(u);
  const moved=walk(s,a,1);assert.equal(run(next(moved)).room,1);
  assert.equal(run(next(act(moved,a,'resume'))).room,3);
});
test('P09 command, shared floor, player, RNG, event and settlement tampering are rejected',()=>{
  const s=act(teams(),a,'attack');roundtrip(s);
  for(const mutate of [
    s=>run(s).food++,s=>run(s).cargo.pop(),s=>run(s).encounter.hp++,
    s=>d(s).floors[1].visited.push(4),s=>d(s).floors[1].rng={},
    s=>s.parties[a].movementRemaining++,s=>s.parties[b].deployment='returning',
    s=>s.units['unit-1'].hp=s.units['unit-1'].currentHp=77,
    s=>s.commandLog.at(-1).payload.runId=99,s=>s.commandLog.pop(),s=>s.eventLog.pop(),
    s=>bank(s).stockpiles.gold++,s=>d(s).receipts.push({gold:99})
  ]){
    const bad=structuredClone(s);mutate(bad);
    assert.throws(()=>restoreGameState(JSON.stringify(bad)),/不正/);
  }
});
test('P10 expedition slots reflect facilities, and separate rooms use separate RNG streams',()=>{
  const s=structuredClone(dual);
  assert.equal(capacity(s),2);
  s.cities[cityId].buildings.push('入口管理所','地下輸送路');assert.equal(capacity(s),4);
  const t=act(walk(dual,b,2),b,'disarm');
  assert.deepEqual(run(walk(t,a,1,4)).encounter,run(walk(dual,a,1,4)).encounter);
});
test('P11 pending decisions stop batch but a single step guards without blocking other parties',()=>{
  let s=next(act(teams(),a,'attack'));
  deny(s,'AdvanceChronicle',{skipPending:true});
  const hp=run(s).encounter.hp;
  s=next(act(s,b,'return'));
  assert.equal(run(s).encounter.hp,hp-13);assert.ok(!run(s,b));roundtrip(s);
});
test('P12 holding an unresolved trap lets a second team finish an autonomous relic mission',()=>{
  let s=walk(dual,b,2);
  s=act(s,b,'hold');
  s=orders(s,a,{mode:'relic'});
  const t=batch(s);
  assert.equal(t.currentTurn,20);
  assert.equal(run(t,b).encounter.kind,'trap');
  assert.equal(run(t,b).held,true);
  assert.equal(run(t),undefined);assert.deepEqual(d(t).relics,[1]);
  assert.equal(d(t).lastOrders[a].mode,'relic');
  assert.ok(!pendingTurnTasks(t).some(x=>x.id==='expedition:'+b));
  const resumed=act(roundtrip(t),b,'hold');
  assert.ok(pendingTurnTasks(resumed).some(x=>x.id==='expedition:'+b));
  assert.equal(run(act(resumed,b,'avoid'),b).food,6);
});
test('P13 four live teams, the fifth must wait. One shared floor cannot respawn mid-turn',()=>{
  let s=fixture(s=>{
    enable(s,'地下輸送路');
    s.chronicle.sites[cityId]['迷宮開発区']='1,-1,0';
    s.cities[cityId].buildings.push('迷宮開発区','入口管理所','地下輸送路');
    bank(s).stockpiles.gold+=300;
  });
  s=walk(s,a,1);
  for(let n=3;n<=5;n++){
    const partyId='party-'+n,unitIds=['unit-'+s.nextIds.unit];
    s=play(s,'PurchaseCityItem',{cityId,itemId:'warrior',currency:'gold'});
    s=play(s,'CreateParty',{location:'0,0,0',unitIds});
    s=play(s,'MoveParty',{partyId,path:['1,-1,0',ruin]});
    if(n<5)s=act(s,partyId,'enter',1);
    else reject(s,partyId,'enter',1);
  }
  assert.equal(runs(s).length,4);s=next(roundtrip(s));
  for(const id of [a,b,'party-3','party-4'])s=act(s,id,'return');
  s=act(s,'party-5','enter',1);
  assert.equal(run(s,'party-5').visit,1);
  s=walk(next(s),'party-5',1);
  assert.equal(run(s,'party-5').cargo.length,0);
  assert.equal(d(s).queue.length,3);roundtrip(s);
});
test('P14 no double attacks, charges or cargo from the same encounter after withdrawal',()=>{
  let s=teams();
  s=act(s,a,'attack');reject(s,a,'flee');
  const foe=run(s).encounter;
  s=act(next(s),a,'flee');s=walk(s,b,7);
  assert.deepEqual(run(s,b).encounter,foe);
  assert.equal(d(s).receipts[0].items.length,1);
  s=act(s,b,'guard');assert.equal(run(s,b).encounter.heavy,false);
  reject(s,b,'attack');roundtrip(s);
});
test('P15 purchase during a sortie affects only the next kit; paid rescue and free evacuation are exclusive',()=>{
  let s=fixture(s=>{
    enable(s,'入口管理所');
    s.chronicle.sites[cityId]['迷宮開発区']='1,-1,0';
    s.cities[cityId].buildings.push('迷宮開発区','入口管理所');
    bank(s).stockpiles.gold+=300;
    for(const u of Object.values(s.units))u.currentHp=u.hp=2;
  });
  s=play(s,'PurchaseCityItem',{cityId,itemId:'地下倉庫',currency:'gold'});
  assert.equal(run(s).kit.slots,6);
  s=act(walk(s,a,1,3),a,'ship',0);s=next(s);
  s=act(walk(s,a,6,7),a,'attack');s=act(next(s),a,'attack');
  const gold=bank(s).stockpiles.gold;
  const cheap=act(s,a,'evacuate');assert.equal(d(cheap).receipts[0].items.length,1);
  assert.equal(bank(cheap).stockpiles.gold,gold);
  s=act(s,a,'rescue');assert.equal(bank(s).stockpiles.gold,gold-12);
  assert.equal(d(s).receipts[0].items.length,2);
  reject(s,a,'rescue');reject(s,a,'evacuate');
  s=act(next(s),a,'enter',1);
  assert.equal(run(s).kit.slots,8);roundtrip(s);
});
test('P16 when assistance delivers the final blow the leader receives the seal and the report',()=>{
  let s=act(teams(),a,'attack');
  s=next(s);
  s=act(s,a,'attack');
  assert.ok(run(s).encounter.hp<13);
  s=act(s,b,'assist',1);
  const loot=s.eventLog.at(-1);
  assert.equal(loot.kind,'keeper');assert.equal(loot.partyId,a);assert.equal(loot.supportPartyId,b);
  assert.equal(run(s).encounter,null);assert.equal(run(s).cargo.at(-1).kind,'keeper');
  assert.equal(run(s,b).cargo.length,1);roundtrip(s);
});
test('P17 auto combat sees strong attacks before continuing and user priorities decide shared claims',()=>{
  let s=orders(dual,b,{mode:'route',route:[1],priority:1});
  s=orders(s,a,{mode:'route',route:[1],priority:4});
  s=next(s);assert.equal(run(s,b).cargo.length,1);assert.equal(run(s).cargo.length,0);
  s=orders(teams(),a,{mode:'hunt'});s=orders(s,b,{mode:'support',partner:1});
  s=batch(s);
  assert.ok(run(s).encounter.heavy);
  assert.equal(run(s).encounter.hp,run(s).encounter.maxHp-39);
  assert.ok(run(s).notice.includes('強打'));
  assert.equal(s.eventLog.filter(e=>e.type==='ExpeditionAssisted').length,1);
  deny(s,'AdvanceChronicle',{skipPending:true});
  roundtrip(s);
});
