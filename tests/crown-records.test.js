import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrownGameState } from '../src/core/crown-scenario.js';
import { crownBoard, crownBreakdown } from '../src/systems/crown.js';
import { readHonours, recordVictory } from '../src/ui/crown-records.js';

function fixture() {
  const state = createCrownGameState(774, 'sovereign', 1);
  const [a,b] = state.turnOrder;
  const held = (owner, feats = []) => ({ owners: [owner,owner,owner], feats: { [a]: feats, [b]: [] } });
  state.crown.rounds = [held(b), held(b), held(a), held(a,[0]), held(a,[1,2])];
  state.gameResult = { turn: 5, winnerId: a, outcome: 'victory', reason: 'renown' };
  return state;
}

test('score sources count each festival once and separate feats from sacred grounds', () => {
  const s = fixture();
  assert.deepEqual(crownBreakdown(s).map(r => r.points), [[5,2],[5,2],[5,2],[9,0]]);
  s.crown.rounds[3].owners[1] = null;
  const rows = crownBreakdown(s);
  assert.deepEqual(rows[1].points,[2,2]);
  s.turnOrder.forEach((id,i) => assert.equal(rows.reduce((sum,row) => sum + row.points[i],0),crownBoard(s).sides[id].score));
});

test('medals and records are idempotent and cannot modify game state or previous records', () => {
  const s = fixture(), initial = structuredClone(s), records = readHonours();
  let writes = 0, saved;
  const storage = { setItem(key,data){ saved=data; writes++; }, getItem(){ return saved; } };
  const win = recordVictory(s,records,storage);
  assert.equal(win.fastest,true);
  assert.deepEqual(win.gained,['speed','rally','all','builder','sovereign']);
  assert.deepEqual(readHonours(storage),win.records);
  assert.deepEqual(s,initial);
  assert.deepEqual(records,{ best:{}, medals:[] });
  assert.deepEqual(recordVictory(s,win.records,storage).gained,[]);
  assert.equal(writes,1);
  s.seed = 303;
  s.gameResult.turn = 17;
  s.gameResult.reason = 'cities-controlled';
  const next = recordVictory(s,win.records,storage);
  assert.deepEqual(next.gained,['conquest']);
  assert.deepEqual(next.records.best.sovereign,{turn:5, seed:774});
  assert.equal(next.fastest,false);
  s.crown.level = 'regent';
  const lower = recordVictory(s,next.records,storage);
  assert.equal(lower.fastest,true);
  assert.deepEqual(lower.records.best.regent,{turn:17,seed:303});
  s.gameResult.turn = 10;
  assert.equal(recordVictory(s,lower.records,storage).records.best.regent.turn,10);
});

test('loss, draw, unfinished or disabled storage cannot create a spurious persistent record', () => {
  const s = fixture();
  const storage = { getItem(){throw Error('blocked')}, setItem(){throw Error('blocked')} };
  const records = readHonours(storage);
  const result=recordVictory(s,records,storage);
  assert.equal(result.saved,false);
  assert.ok(result.records.medals.includes('rally'));
  for (const gameResult of [null, {winnerId:null}, {winnerId:s.turnOrder[1]}]) {
    s.gameResult = gameResult;
    assert.deepEqual(recordVictory(s,records,storage),{ records, gained:[], fastest:false });
  }
  for (const str of ['!','null','{"best":{"regent":{"turn":-3,"seed":34}},"medals":["foo"]}']) {
    assert.deepEqual(readHonours({getItem:()=>str}),records);
  }
});
