import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrownGameState } from '../src/core/crown-scenario.js';
import { createAiConquestGameState } from '../src/core/scenarios.js';
import { addCity, restoreGameState, serializeGameState } from '../src/core/game-state.js';
import { pendingTurnTasks } from '../src/core/turn-tasks.js';
import { HumanController } from '../src/core/human-controller.js';
import { runAiTurn } from '../src/core/ai-controller.js';
import { issueEdict } from '../src/core/commands.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { SITES, LEVELS, crownBoard, crownHistory, forecastCrown, siteControl } from '../src/systems/crown.js';
import { validateCitySite } from '../src/systems/founding-system.js';
import { mapIntel } from '../src/ui/atlas.js';
import { quickOrder } from '../src/ui/quick-orders.js';
import { Hex } from '../src/world/hex.js';

const a = 'kingdom-1', b = 'kingdom-2';
const readBack = s => restoreGameState(serializeGameState(s));
function execute(s, cmd) {
  const result = RuleSystem.execute(s, cmd);
  assert.equal(result.ok, true, cmd.type + ': ' + result.reason);
  return result.state;
}
function start(seed = 117, level = 'regent') {
  const s = createCrownGameState(seed, level, 1);
  return execute(s, new HumanController(a).startTurn(s));
}
function moveFixture(s, n, location) {
  const p = s.parties['party-' + n];
  p.location = location; p.unitIds.forEach(id => { s.units[id].location = location; });
}
function finish(s) {
  const h = new HumanController(s.activePlayerId);
  for (const t of pendingTurnTasks(s)) s = execute(s, h.skipTurnAction(s, t.id));
  return execute(s, h.endTurn(s));
}
const round = s => finish(finish(s));
const edict = (s, key) => issueEdict(a, s.currentTurn, key, 'edict-' + s.commandLog.length);
const gate = SITES[1];
function withSeal() {
  let s = start();
  moveFixture(s,1,gate.key);
  for (let i = 0; i < 4; i++) s = round(s);
  return s;
}

test('frontiers are deterministic, rotationally balanced and have equal initial military and income', () => {
  for (const seed of [117, 682, 999999]) {
    const s = start(seed);
    assert.deepEqual(s, start(seed));
    assert.deepEqual(readBack(s), s);
    for (const t of Object.values(s.world.tiles)) assert.equal(t.terrainId, s.world.tiles[new Hex(-t.q,-t.r).key].terrainId);
    for (const site of SITES) assert.equal(validateCitySite(s, a, site.key).ok, false);
    assert.deepEqual(s.cities['city-1'].yieldSummary, s.cities['city-2'].yieldSummary);
    assert.deepEqual(s.kingdoms[a].stockpiles, s.kingdoms[b].stockpiles);
    assert.equal(s.kingdoms[a].derived.militaryPower, s.kingdoms[b].derived.militaryPower);
    assert.equal(s.kingdoms[a].unitIds.length,7);
  }
  assert.throws(() => start(0)); assert.throws(() => start(1000000)); assert.throws(() => start(42,'constructor'));
});

test('only the final handoff pays each site once, before research funding, and a third hold triples renown', () => {
  let s = start();
  moveFixture(s,1,gate.key); moveFixture(s,3,SITES[0].key); moveFixture(s,4,SITES[2].key);
  s = execute(s, new HumanController(a).selectResearch(s,'writing'));
  const before = structuredClone(s);
  assert.equal(forecastCrown(s).next.sides[a].score, 2);
  assert.deepEqual(s, before);
  s = finish(s); assert.equal(s.crown.rounds.length, 0); assert.equal(s.kingdoms[a].stockpiles.gold, 100);
  s = finish(readBack(s));
  assert.equal(s.kingdoms[a].stockpiles.gold, 110);
  assert.equal(s.kingdoms[a].research.progressByTechnology.writing, 3);
  assert.equal(s.kingdoms[b].stockpiles.mana, 14);
  s = round(round(s));
  assert.deepEqual(crownHistory(s), [[2,1],[4,2],[10,5]]);
  assert.equal(s.eventLog.filter(e => e.type === 'SiteHeld' && e.turn === 3 && e.points === 3).length,3);
  assert.deepEqual(s,readBack(s));
});

test('neighbouring military HP can break a streak, injured troops count at current HP, and reinforcements restore control', () => {
  let s = start(); moveFixture(s,1,gate.key);
  s = round(round(s));
  moveFixture(s,2,'1,0,-1');
  assert.equal(siteControl(s,gate).contested,true);
  s = round(s);
  assert.equal(crownBoard(s).sites[1].streak,0);
  s.units['unit-6'].currentHp = s.units['unit-6'].hp = 99;
  assert.equal(siteControl(s,gate).owner,a);
  moveFixture(s,4,'0,1,-1');
  assert.equal(siteControl(s,gate).owner,null);
  moveFixture(s,3,'-1,0,1');
  assert.equal(siteControl(s,gate).owner,a);
  s = round(s); assert.equal(crownBoard(s).sides[a].score,3);
});

test('a feat pays once even across reloads and the same city has no repeating reward', () => {
  let s = start(); addCity(s,{ownerId:a,id:'city-3',centerHex:'-5,5,0'});
  s = round(readBack(round(s)));
  assert.deepEqual(crownBoard(s).sides[a].feats,[0]);
  assert.equal(crownBoard(s).sides[a].score,3);
  assert.equal(s.eventLog.filter(e=>e.type === 'CrownFeat').length,1);
});

test('one earned seal buys one decree, unused seals survive a save, failed orders leave no trace', () => {
  const s = withSeal(), before = structuredClone(s);
  assert.equal(crownBoard(s).sides[a].seals, 1);
  for (const cmd of [edict(s,'constructor'), edict(s,'relief'), { ...edict(s,'treasury'), payload: {choice:'treasury', gold:1000} }]) {
    const result = RuleSystem.execute(s,cmd);
    assert.equal(result.ok,false); assert.equal(result.state,s); assert.deepEqual(s,before);
  }
  const paid = execute(readBack(s), edict(s,'treasury'));
  assert.equal(paid.kingdoms[a].stockpiles.gold,s.kingdoms[a].stockpiles.gold+84);
  assert.equal(crownBoard(readBack(paid)).sides[a].seals,0);
  assert.equal(RuleSystem.execute(paid,edict(paid,'academy')).ok,false);
  const research = execute(s,edict(s,'academy'));
  assert.equal(research.kingdoms[a].progress.science, s.kingdoms[a].progress.science+14);
  assert.equal(research.kingdoms[a].stockpiles.mana,20);
  s.units['unit-1'].currentHp = s.units['unit-1'].hp = 10;
  s.units['unit-2'].currentHp = s.units['unit-2'].hp = 95;
  const healed = execute(s,edict(s,'relief'));
  assert.equal(healed.units['unit-1'].hp,34); assert.equal(healed.units['unit-2'].hp,100);
  assert.deepEqual(healed, readBack(healed));
});

test('simultaneous threshold tie continues, then a lead wins and saves restore the finished match', () => {
  let s = start(); moveFixture(s,1,SITES[0].key); moveFixture(s,2,SITES[2].key);
  for (let i=0;i<15;i++) s=round(s);
  assert.deepEqual(crownHistory(s).at(-1),[25,25]); assert.equal(s.gameResult,null);
  moveFixture(s,2,'3,0,-3'); s=round(s);
  assert.deepEqual(s.gameResult,{ outcome:'victory',winnerId:a,reason:'renown',turn:16 });
  assert.deepEqual(readBack(s),s);
  assert.equal(RuleSystem.execute(s,edict(s,'treasury')).ok,false);
  s.gameResult.winnerId=b; assert.throws(()=>readBack(s));
});

test('turn 30 resolves ties and unequal scores below the goal after simultaneous settlement', () => {
  let s = start();
  for(let i=0;i<29;i++) s=round(s);
  const tie=round(s); assert.equal(tie.gameResult.outcome,'draw'); assert.deepEqual(tie, readBack(tie));
  moveFixture(s,2,gate.key); const win=round(s);
  assert.equal(win.gameResult.winnerId,b); assert.equal(win.currentTurn,30); assert.deepEqual(win,readBack(win));
});

test('conquest wins immediately, without an extra payout', () => {
  const s=start(), city=s.cities['city-2'];
  city.defense.hp=0; moveFixture(s,1,city.centerHex);
  const order=quickOrder(s,s.parties['party-1'],city.centerHex,new HumanController(a));
  const win=execute(s,order.build());
  assert.equal(win.gameResult.reason,'cities-controlled'); assert.equal(win.crown.rounds.length,0);
  assert.deepEqual(readBack(win), win);
});

test('crown saves reject missing versions, forged dates, invalid owners, duplicated feats and overspending', () => {
  const s=withSeal();
  for(const corrupt of [
    s=>delete s.crown, s=>s.crown.level='unknown',s=>s.crown.rounds.pop(),s=>s.crown.rounds[0].owners[0]='nobody',
    s=>s.crown.rounds[0].feats[a]=[1,1], s=>s.crown.rounds[0].feats[a]=[-1],
    s=>s.commandLog.push({...edict(s,'treasury'),turn:1}),s=>s.scenarioId='ai-conquest',
    s=>s.scenarioObjective.turnLimit=99, s=>s.crown.rounds[0].owners=null,
  ]) {const copy=structuredClone(s); corrupt(copy); assert.throws(()=>readBack(copy));}
  const legacy=createAiConquestGameState();
  assert.deepEqual(readBack(legacy),legacy);
  assert.equal(RuleSystem.execute(legacy,edict(legacy,'academy')).ok,false);
});

test('map forecasts use the combat resolver without advancing simulation or RNG', () => {
  const s=start();moveFixture(s,2,'-1,0,1');
  const before=structuredClone(s), intel=mapIntel(s,a,'party-1',true);
  assert.ok(intel.threats.has('-3,0,3')); assert.ok(intel.attacks.has('-1,0,1'));
  assert.equal(mapIntel(s,a,'party-1',false).threats.size,0);
  const order=quickOrder(s,s.parties['party-1'],'-1,0,1',new HumanController(a));
  assert.match(order.impact,/反撃なし/); assert.equal(order.build().payload.attackType,'ranged');
  assert.deepEqual(s,before);
  assert.equal(execute(s,order.build()).parties['party-1'].attacksRemaining,0);
});

for (const level of Object.keys(LEVELS)) test(level + ' reaches a real victory against a passive player with no invalid commands or AI loop', () => {
  let s=start(117,level);
  while (!s.gameResult) {
    const handed=finish(s), result=runAiTurn(readBack(handed));
    assert.ok(result.ok,result.reason); assert.ok(result.commands.length<40);
    if(s.currentTurn===1) assert.deepEqual(runAiTurn(handed).state,result.state);
    s=result.state;
  }
  assert.equal(s.gameResult.winnerId,b);assert.ok(s.currentTurn<=30);
  assert.deepEqual(readBack(s),s);
  if (level==='sovereign') assert.ok(s.commandLog.some(c=>c.type==='IssueEdict'));
});

test('multi-turn march avoids blockers, validates its first leg and leaves future movement unspent', async () => {
  const {planMarch, validatePartyPath} = await import('../src/systems/movement-system.js');
  const s=start(), p=s.parties['party-1'], before=structuredClone(s);
  const march=planMarch(s,p,gate.key);
  assert.equal(march.turns,2); assert.equal(march.steps.at(-1).key,gate.key);
  assert.equal(validatePartyPath(s,p,march.prefix).cost,2);
  assert.equal(planMarch(s,p,s.parties['party-2'].location),null);
  assert.equal(planMarch(s,p,s.cities['city-2'].centerHex),null);
  assert.deepEqual(s,before);
  moveFixture(s,3,'-2,0,2');
  const detour=planMarch(s,p,gate.key);
  assert.ok(!detour.steps.some(step=>step.key==='-2,0,2'));
  const moved=execute(s,new HumanController(a).moveParty(s,p.id,detour.prefix));
  assert.equal(moved.currentTurn,1);
  assert.notEqual(moved.parties[p.id].location,gate.key);
});

test('a healing edict clears fully healed rest orders, and score history must match actual award events', () => {
  let s=withSeal();
  s.units['unit-1'].hp=s.units['unit-1'].currentHp=89;
  s=execute(s,new HumanController(a).restParty(s,'party-1'));
  s=execute(s,edict(s,'relief'));
  assert.equal(s.parties['party-1'].restOrder,undefined);
  assert.deepEqual(s,readBack(s));
  s.crown.rounds[0].owners[1]=b;
  assert.throws(()=>readBack(s),/crown/);
});
