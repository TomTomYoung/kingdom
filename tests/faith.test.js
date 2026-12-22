import test from 'node:test';
import assert from 'node:assert/strict';
import { createKingdomGame } from '../src/core/continent.js';
import { enableLand } from '../src/systems/land-system.js';
import { enableTurnFlow, pendingTurnTasks } from '../src/core/turn-tasks.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { restoreGameState } from '../src/core/game-state.js';
import { command } from '../src/core/commands.js';
import { continentRound } from '../src/core/continent-round.js';
import { forecastCity } from '../src/systems/yield-system.js';
import { partyCombatStrength } from '../src/systems/combat-system.js';
import { advanceFaith, churches, leading, militaryFaith, regional, support, faithBonus } from '../src/systems/faith.js';
import { playerView } from '../src/ui/discovery-view.js';

const home='city-1',id='kingdom-1',other='city-2';
const send=(s,type,payload={})=>RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'faith-'+s.commandLog.length));
function play(s,type,payload) {
  const r=send(s,type,payload);
  assert.ok(r.ok,r.reason);
  return r.state;
}
const start=()=>play(enableLand(enableTurnFlow(createKingdomGame(117))),'StartTurn');
const reload=s=>restoreGameState(JSON.stringify(s));
function round(s) {
  for(const t of pendingTurnTasks(s)) s=play(s,'SkipTurnAction',{taskId:t.id});
  const ai=continentRound(play(s,'EndTurn'));
  let r;
  do r=ai.next();while(!r.done);
  return r.value;
}
const found=(s,kind)=>play(s,'FoundFaith',{cityId:home,kind});
const faithId='church-kingdom-1-coin';

test('seeded folk beliefs overlap and differ by location, without identifying unexplored countries',()=>{
  const a=start(),b=start();
  assert.deepEqual(a.faith,b.faith);
  assert.equal(Object.keys(a.faith.religions).length,4);
  const scores=regional(a,a.cities[home].centerHex);
  assert.ok(Object.values(scores).every(n=>n>0));
  assert.notDeepEqual(scores,regional(a,a.cities[other].centerHex));
  const s=round(a),v=playerView(s);
  assert.equal(Object.keys(v.faith.communities).length,1);
  assert.ok(!v.faith.nations['kingdom-2']);
  assert.ok(!v.faith.communities[other]);
  assert.ok(!Object.values(v.faith.religions).some(r=>r.founder&&!support(v,home,r.id)));
});

test('a nation can found multiple churches, retain its first one, and spend only once per turn',()=>{
  const s=start(),before=forecastCity(s,s.cities[home]).yieldSummary;
  const a=found(s,'coin');
  const after=forecastCity(a,a.cities[home]).yieldSummary;
  assert.equal(after.gold,before.gold+3);
  assert.equal(a.kingdoms[id].progress.religion,2);
  assert.equal(s.kingdoms[id].progress.religion,12);
  assert.equal(leading(a,home),faithId);
  assert.equal(militaryFaith(a,id),null);
  assert.equal(send(a,'PatronFaith',{faithId}).ok,false);
  const b=round(a);
  b.kingdoms[id].progress.religion=12;
  assert.equal(send(b,'FoundFaith',{cityId:home,kind:'coin'}).ok,false);
  const c=found(b,'arcane');
  assert.equal(churches(c,id).length,2);
  assert.equal(c.kingdoms[id].progress.religion,0);
  assert.ok(support(c,home,faithId)>0);
  assert.equal(leading(c,home),'church-kingdom-1-arcane');
  assert.deepEqual(reload(c).faith,c.faith);
});

test('foreign missions require a discovered city and domestic support, preserve totals and do not change ownership',()=>{
  const a=round(found(start(),'coin'));
  const p={faithId,targetId:other};
  a.kingdoms[id].progress.religion=4;
  assert.equal(send(a,'SpreadFaith',p).ok,false);
  const c=a.cities[other];
  a.exploration.charts[id].cities[c.centerHex]=other;
  const b=play(a,'SpreadFaith',p);
  assert.equal(b.kingdoms[id].progress.religion,0);
  assert.equal(support(b,other,faithId),support(a,other,faithId)+16);
  assert.equal(b.cities[other].ownerId,c.ownerId);
  assert.equal(Object.values(b.faith.communities[other].shares).reduce((n,v)=>n+v),100);
});

test('military modifiers follow patron support, do not compound, and affect battle forecasts',()=>{
  const a=round(found(start(),'coin'));
  const strength=s=>partyCombatStrength(s,s.parties['party-1'],'defense');
  const b=play(a,'PatronFaith',{faithId});
  assert.equal(strength(b),strength(a)-1);
  assert.equal(strength(playerView(b)),strength(b));
  assert.equal(strength(reload(b)),strength(b));
  assert.equal(faithBonus(b,id,'ranged'),2);
  b.faith.communities[home].shares={[faithId]:24,none:76};
  assert.equal(strength(b),strength(a));
  assert.equal(leading(b,home),null);
});

test('local faith emerges without orders, national religions compete and rival AI attempts foreign missions',()=>{
  let s=start();
  for(let turn=0;turn<22;turn++)s=round(s);
  for(const kid of s.turnOrder.slice(1)){
    assert.equal(churches(s,kid).length,2);
    assert.ok(s.faith.nations[kid].patron);
  }
  assert.equal(churches(s,id).length,0);
  assert.ok(s.faith.communities[home].emerged);
  // New troops explore as soon as they arrive. Check the mission against
  // first contact rather than assuming an enemy city is known on turn 22.
  const sighted=()=>s.turnOrder.slice(1).some(kid=>Object.values(s.exploration.charts[kid].cities)
    .some(cid=>s.cities[cid] && s.cities[cid].ownerId!==kid));
  for (let i=0;i<10 && !sighted();i++) s=round(s);
  assert.ok(sighted(),'a rival must discover a foreign city');
  const mission=()=>s.eventLog.some(e=>e.type==='FaithSpread'&&s.cities[e.cityId]?.ownerId!==e.kingdomId);
  for (let i=0;i<3 && !mission();i++) s=round(s);
  assert.ok(mission(),'a rival must send a mission by the next three-turn cycle');
  for(const {shares} of Object.values(s.faith.communities))
    assert.equal(Object.values(shares).reduce((n,v)=>n+v),100);
  assert.deepEqual(reload(s).faith,s.faith);
});

test('religious buildings, local support and the cost of prosperity affect settlement',()=>{
  const a=found(start(),'crown'),b=found(start(),'coin');
  const c=a.cities[home],rate=forecastCity(a,c).yieldSummary.religion;
  c.buildings.push('宗教区','祭壇','神殿','大聖堂','聖廟');
  assert.equal(forecastCity(a,c).yieldSummary.religion,rate+5);
  advanceFaith(a,[]);advanceFaith(b,[]);
  assert.equal(a.kingdoms[id].stockpiles.popularSupport-b.kingdoms[id].stockpiles.popularSupport,3);
});

test('invalid orders and forged religion data are rejected, legacy saves keep old rules',()=>{
  const a=start();
  for(const p of [{cityId:home,kind:'__proto__'},{cityId:other,kind:'war'},{cityId:home,kind:'coin',free:true}]){
    assert.equal(send(a,'FoundFaith',p).ok,false);
  }
  for(const damage of [
    f=>f.communities[home].shares.none++,f=>f.nations[id].patron='bad',
    f=>f.religions['folk-tide'].kind='bad',f=>f.anchors[0].center='bad',
    f=>f.nations[id].last=99
  ]) {
    const copy=structuredClone(a);damage(copy.faith);assert.throws(()=>reload(copy),/faith/);
  }
  delete a.faith;
  assert.equal(reload(a).faith,undefined);
  assert.equal(send(a,'FoundFaith',{cityId:home,kind:'coin'}).ok,false);
});
