import test from 'node:test';
import assert from 'node:assert/strict';
import {createKingdomGame,createContinentGameState} from '../src/core/continent.js';
import {developmentOf,knowledge,plans,chronicleLock,settleStudies} from '../src/core/chronicle.js';
import {enableTurnFlow,pendingTurnTasks} from '../src/core/turn-tasks.js';
import {command} from '../src/core/commands.js';
import {RuleSystem} from '../src/core/rule-system.js';
import {continentRound} from '../src/core/continent-round.js';
import {restoreGameState} from '../src/core/game-state.js';
import {packChronicle} from '../src/core/chronicle-save.js';
import {enableLand} from '../src/systems/land-system.js';
import {worldEra} from '../src/systems/frontier.js';
import {Hex} from '../src/world/hex.js';

function attempt(s,type,payload={}) {
  return RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'case-'+s.commandLog.length));
}
function send(s,type,payload) {
  const r=attempt(s,type,payload);
  assert.ok(r.ok,type+' '+r.reason);
  return r.state;
}
const start=(count=4,radius=18,seed=117)=>send(enableLand(enableTurnFlow(
  createKingdomGame(seed,{count,radius,atlas:'all'}))),'StartTurn');
function round(s) {
  for(const t of pendingTurnTasks(s)) s=send(s,'SkipTurnAction',{taskId:t.id});
  s=send(s,'EndTurn');
  // Match the browser's worker boundary, including its abbreviated event history.
  const iter=continentRound({...s,eventLog:[]});
  let step;
  do {step=iter.next();} while(!step.done);
  step.value.eventLog=s.eventLog.concat(step.value.eventLog);
  return step.value;
}

test('a single new game has the full catalogue, capitals, nearby entrances, demon and wonders',()=>{
  assert.deepEqual(['T','M','C'].map(t=>[...knowledge.values()].filter(n=>n.track===t).length),[30,30,30]);
  assert.deepEqual(['unit','district','city','building'].map(t=>[...plans.values()].filter(n=>n.kind===t).length),[111,42,20,165]);
  for(const [count,radius] of [[4,18],[6,18],[4,24],[6,24]]) {
    const s=start(count,radius);
    assert.equal(s.scenarioObjective.type,'control-cities');
    assert.ok(s.frontier.castle&&s.frontier.vault);
    assert.equal(Object.keys(s.realms.sites).length,36);
    assert.equal(s.realms.pool.length,18);
    assert.equal(s.turnOrder.length,count);
    const gates=new Set();
    for(const id of s.turnOrder) {
      const c=developmentOf(s,id), center=s.cities[s.kingdoms[id].cityIds[0]].centerHex;
      assert.equal(c.ownerId,id);
      assert.equal(Hex.fromKey(c.entrance).distance(Hex.fromKey(center)),2);
      assert.equal(s.world.tiles[c.entrance].land.ley,true);
      assert.ok(!s.realms.sites[c.entrance]&&!s.realms.zones[c.entrance]);
      gates.add(c.entrance);
    }
    assert.equal(gates.size,count);
    assert.deepEqual(restoreGameState(JSON.stringify(s)),s);
  }
});

test('national science and culture cannot unlock a neighbour’s plans or be spent a second time',()=>{
  const s=start(), k=s.kingdoms['kingdom-2'], c=developmentOf(s,k.id);
  c.goals.T='文字'; c.goals.C='狩猟団';
  k.progress.science=k.progress.culture=100;
  settleStudies(s,k,[]);
  assert.deepEqual(c.completed,['文字','狩猟団']);
  assert.deepEqual(s.chronicle.completed,[]);
  assert.equal(k.research.completedTechnologyIds.length,1);
  assert.deepEqual(s.kingdoms['kingdom-1'].research.completedTechnologyIds,[]);
  assert.match(chronicleLock(s,s.cities['city-1'],'冒険者街'),/狩猟団/);
  assert.doesNotMatch(chronicleLock(s,s.cities['city-2'],'冒険者街'),/狩猟団/);
  assert.equal(attempt(s,'SelectResearch',{technologyId:'writing'}).ok,false);
  assert.equal(attempt(s,'AdvanceChronicle',{skipPending:true,turns:1}).ok,false);
  assert.equal(worldEra(s),Math.max(...c.completed.map(n=>knowledge.get(n).era)));
});

test('AI develops, fights, builds and explores during the human campaign, replay restores exactly',()=>{
  let s=start(6,24,271);
  for(const [track,goal] of Object.entries({T:'工学',M:'魔力感知',C:'狩猟団'}))s=send(s,'Study',{track,goal});
  for(let i=0;i<15;i++)s=round(s);
  assert.equal(s.currentTurn,16);
  assert.equal(s.eventLog.filter(e=>e.type==='TurnSettled').length,15);
  assert.ok(Object.values(s.unified.others).every(c=>c.completed.length>0));
  assert.ok(!s.chronicle.dungeon);
  for(const type of ['Study','Expedition','StartDistrict','FreeCity','PurchaseCityItem'])
    assert.ok(s.commandLog.some(c=>c.type===type&&c.playerId!=='kingdom-1'),type);
  assert.ok(s.unified.origin);
  const restored=restoreGameState(JSON.stringify(packChronicle(s)));
  assert.deepEqual(restored,s);
  assert.deepEqual(round(s),round(restored));
  const changed=structuredClone(s);
  const foreign=Object.values(changed.unified.others).find(c=>c.dungeon);
  foreign.dungeon.cleared++;
  assert.throws(()=>restoreGameState(JSON.stringify(changed)));
});

test('old saves stay on their recorded rules and inconsistent national ledgers are rejected',()=>{
  const old=send(enableLand(enableTurnFlow(createContinentGameState(117))),'StartTurn');
  assert.deepEqual(restoreGameState(JSON.stringify(old)),old);
  const s=start();
  s.unified.others['kingdom-2'].entrance=s.chronicle.entrance;
  assert.throws(()=>restoreGameState(JSON.stringify(s)),/entrance/);
});
