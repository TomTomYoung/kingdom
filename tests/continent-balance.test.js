import test from 'node:test';
import assert from 'node:assert/strict';
import { AIController, runAiTurn } from '../src/core/ai-controller.js';
import { command } from '../src/core/commands.js';
import { restoreGameState } from '../src/core/game-state.js';
import { pendingTurnTasks } from '../src/core/turn-tasks.js';
import { Hex } from '../src/world/hex.js';
import { start, step, simulate } from '../tools/balance/match.mjs';
import { choose } from '../tools/balance/policies.mjs';
import { summarize } from '../tools/balance/report.mjs';

function play(s,type,payload={}) {
  return step(s,command(type,s.activePlayerId,s.currentTurn,payload,'test-'+s.commandLog.length)).state;
}
function finish(s) {
  for (const task of pendingTurnTasks(s)) s=play(s,'SkipTurnAction',{taskId:task.id});
  return play(s,'EndTurn');
}
function place(s,p,key) {
  p.location=key;
  for (const id of p.unitIds) s.units[id].location=key;
}

test('first AI can fall, turn order wraps once and the normal save format remains human-first',()=>{
  let s=start(117,18,4,120);
  assert.throws(()=>restoreGameState(JSON.stringify(s)));
  s=finish(s);
  s.cities['city-1'].defense.hp=0;
  place(s,s.parties['party-2'],s.cities['city-1'].centerHex);
  s=play(s,'CaptureCity',{partyId:'party-2',cityId:'city-1'});
  assert.equal(s.gameResult,null);
  assert.equal(s.scenarioObjective.participantIds.length,4);
  assert.deepEqual(s.turnOrder,['kingdom-2','kingdom-3','kingdom-4']);
  s=finish(finish(finish(s)));
  assert.equal(s.currentTurn,2);
  assert.equal(s.activePlayerId,'kingdom-2');
  assert.equal(s.eventLog.filter(e=>e.type==='TurnSettled').length,1);
  s.scenarioObjective.turnLimit=2;
  assert.deepEqual(finish(finish(finish(s))).gameResult,
    {outcome:'draw',reason:'turn-limit',turn:2,winnerId:null});
});

test('a surviving AI claims the last city, including when seat 1 is the last opponent',()=>{
  const s=finish(start(117,18,4,120));
  for (const i of [3,4]) {
    const city=s.cities['city-'+i];
    city.ownerId='kingdom-2';
    s.kingdoms['kingdom-'+i].cityIds=[];
    s.kingdoms['kingdom-2'].cityIds.push(city.id);
  }
  s.cities['city-1'].defense.hp=0;
  place(s,s.parties['party-2'],s.cities['city-1'].centerHex);
  const end=play(s,'CaptureCity',{partyId:'party-2',cityId:'city-1'});
  assert.deepEqual(end.gameResult,{outcome:'victory',reason:'cities-controlled',turn:1,winnerId:'kingdom-2'});
});

test('city policy produces the stock engine command stream',()=>{
  let s=start(271,24,6,120);
  const expected=runAiTurn(s);
  const ai=new AIController(s.activePlayerId);
  for (const order of expected.commands) {
    const actual=choose(s,'city',ai);
    assert.deepEqual(actual,order);
    s=step(s,actual).state;
  }
  assert.deepEqual(s,expected.state);
});

test('the last-hit policy holds fire until the real preview predicts a kill',()=>{
  const s=start(117,18,4,120), ai=new AIController(s.activePlayerId);
  s.kingdoms[s.activePlayerId].research.completedTechnologyIds=['writing','engineering','agriculture'];
  const key=Hex.range(Hex.fromKey(s.frontier.castle),1).find(h=>h.key!==s.frontier.castle && h.key!==s.frontier.vault).key;
  place(s,s.parties['party-1'],key);
  s.frontier.siege={total:3000,stage:4,hp:900};
  assert.notEqual(choose(s,'last',ai).type,'AssaultFrontier');
  assert.equal(choose(s,'hunt',ai).type,'AssaultFrontier');
  s.frontier.siege.hp=1;
  const order=choose(s,'last',ai);
  const end=step(s,order);
  assert.equal(end.state.gameResult.reason,'demon-king');
  assert.equal(end.events.find(e=>e.type==='FrontierAssault').damage,1);
});

test('short limits fork without changing the next turn or counting a match twice',async()=>{
  const config={seed:117,radius:18,lineup:['city','econ','hunt','last']};
  const a=await simulate({...config,limits:[1,2,3]});
  const b=await simulate({...config,limits:[3]});
  const eraseTiming=({ms,cutoffBytes,...row})=>row;
  assert.deepEqual(a.rounds.map(eraseTiming),b.rounds.map(eraseTiming));
  assert.equal(a.rounds[0].actors,4);
  assert.ok(a.rounds[0].cutoffBytes.stored<a.rounds[0].cutoffBytes.json);
  assert.equal(a.rounds.at(-1).settled,false);
  assert.equal(a.forced,0);
  for (const g of summarize([{...a,set:'mixed'}])) {
    assert.equal(g.games,1);
    assert.equal(g.outcomes['turn-limit'].pct,100);
    assert.equal(g.policies.econ.entries,1);
    assert.equal(g.policies.econ.settledCountryTurns,g.limit-1);
  }
  await assert.rejects(simulate({...config,limits:[4,3]}));
  await assert.rejects(simulate({...config,lineup:['city','city','city','typo']}));
});
