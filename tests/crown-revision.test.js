import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrownGameState } from '../src/core/crown-scenario.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { HumanController } from '../src/core/human-controller.js';
import { setPolicy } from '../src/core/commands.js';
import { pendingTurnTasks } from '../src/core/turn-tasks.js';
import { serializeGameState, restoreGameState, addCity } from '../src/core/game-state.js';
import { Hex } from '../src/world/hex.js';
import { createUnit } from '../src/models/unit.js';
import { council } from '../src/systems/council.js';
import { crownBoard, crownHistory, forecastCrown, goalFor, SITES, siteControl, prosperityNeeds } from '../src/systems/crown.js';
import { partyCombatStrength, boundedDamage, previewPartyAttack } from '../src/systems/combat-system.js';
import { researchForecast } from '../src/systems/research-system.js';
import { productionForecast } from '../src/ui/production-queue.js';
import { musicForState, soundForResult } from '../src/ui/audio.js';
import { marchOrders } from '../src/ui/march-orders.js';
import { readHonours, recordVictory } from '../src/ui/crown-records.js';

const a = 'kingdom-1', b = 'kingdom-2', human = new HumanController(a);
const load = s => restoreGameState(serializeGameState(s));
function run(s, command) {
  const result = RuleSystem.execute(s,command);
  assert.ok(result.ok,result.reason);
  return result.state;
}
function start(seed = 117, version = 2) {
  const s = createCrownGameState(seed,'regent',version);
  return run(s,human.startTurn(s));
}
function finish(s) {
  const h = new HumanController(s.activePlayerId);
  for (const task of pendingTurnTasks(s)) s = run(s,h.skipTurnAction(s,task.id));
  return run(s,h.endTurn(s));
}
const round = s => finish(finish(s));
const decree = (s,choice) => setPolicy(a,s.currentTurn,choice,human.nextId(s));
function place(s,n,key) {
  const p = s.parties['party-'+n];
  p.location = key;
  for (const id of p.unitIds) s.units[id].location = key;
}
const gate = SITES[1];

test('revised starts vary by seed, keeping both armies and every tile rotationally symmetric', () => {
  const starts = new Set();
  for (const seed of [117,10001,10003,2392,774,999999,428,385,292]) {
    const s = start(seed);
    assert.equal(goalFor(s),36);
    assert.deepEqual(s,start(seed));
    assert.deepEqual(s,load(s));
    for (const t of Object.values(s.world.tiles)) assert.equal(t.terrainId,s.world.tiles[new Hex(-t.q,-t.r).key].terrainId);
    for (const i of [1,3]) {
      const {q,r} = Hex.fromKey(s.parties['party-'+i].location);
      assert.equal(s.parties['party-'+(i+1)].location,new Hex(-q,-r).key);
    }
    starts.add(s.parties['party-1'].location);
  }
  assert.ok(starts.size >= 3);
  assert.throws(()=>createCrownGameState(117,'regent',3));
});

test('a policy can change once, never pays immediately and cannot be forged in a save', () => {
  let s = start();
  const before = structuredClone(s);
  for (const key of ['commons','constructor','__proto__',null,[]]) assert.equal(RuleSystem.execute(s,decree(s,key)).ok,false);
  assert.deepEqual(s,before);
  s = run(s,decree(s,'market'));
  assert.deepEqual(s.kingdoms[a].stockpiles,before.kingdoms[a].stockpiles);
  assert.deepEqual(load(s),s);
  assert.equal(RuleSystem.execute(s,decree(s,'levy')).ok,false);
  for (const edit of [s=>s.kingdoms[a].policy='levy', s=>s.kingdoms[a].policyTurn=2,
    s=>s.commandLog.at(-1).payload.choice='bogus',s=>s.parties['party-1'].morale=101]) {
    const bad = structuredClone(s); edit(bad); assert.throws(()=>load(bad));
  }
  s = finish(s);
  assert.equal(s.kingdoms[a].stockpiles.gold,100);
  s = finish(load(s));
  assert.equal(s.kingdoms[a].stockpiles.gold,111);
  assert.equal(s.kingdoms[a].stockpiles.popularSupport,31);
  assert.equal(run(s,decree(s,'levy')).kingdoms[a].policy,'levy');
});

test('tower plus scholars is a real two-round writing forecast and does not spend science early', () => {
  let s = start();
  place(s,3,SITES[0].key);
  s = run(s,decree(s,'scholars'));
  s = run(s,human.selectResearch(s,'writing'));
  const before = structuredClone(s);
  assert.deepEqual(researchForecast(s.kingdoms[a],s),{progress:0,cost:12,rate:6,turns:2});
  assert.deepEqual(s,before);
  s = round(s);
  assert.equal(s.kingdoms[a].research.progressByTechnology.writing,6);
  assert.equal(researchForecast(s.kingdoms[a],s).turns,1);
  const contested = structuredClone(s);
  place(contested,4,'2,-3,1');
  assert.equal(researchForecast(contested.kingdoms[a],contested).rate,4);
  s = round(load(s));
  assert.deepEqual(s.kingdoms[a].research.completedTechnologyIds,['writing']);
});

test('levy and unrest change production estimates, real output and field morale together', () => {
  let s = start();
  s.kingdoms[a].stockpiles.popularSupport = 17;
  s = run(s,decree(s,'levy'));
  s = run(s,human.setProduction(s,'city-1','archer'));
  const rates = council(s,s.kingdoms[a]), city = s.cities['city-1'];
  assert.equal(rates.unrest,true);
  assert.equal(rates.production,1);
  const step = city.yieldSummary.production + 1;
  assert.equal(productionForecast(city,undefined,s)[0].turns,Math.ceil(18/step));
  s = round(s);
  assert.equal(s.cities['city-1'].production.progressByItem.archer,step);
  assert.equal(s.kingdoms[a].stockpiles.popularSupport,14);
  assert.equal(s.parties['party-1'].morale,95);
  const k = s.kingdoms[a];
  k.derived.governanceLoad = k.derived.governanceCapacity + 17;
  for (let i=0;i<5;i++) {
    const id = 'reserve-'+i;
    s.units[id] = createUnit(id,a,'warrior',city.centerHex); k.unitIds.push(id);
  }
  assert.equal(council(s,k).strain,2);
  assert.equal(council(s,k).army,2);
});

test('rest restores morale even at full health and the pending order can be saved', () => {
  let s = start();
  s.parties['party-1'].morale = 25;
  s = run(s,human.restParty(s,'party-1'));
  s = round(load(s));
  assert.equal(s.parties['party-1'].morale,59);
  assert.equal(s.parties['party-1'].restOrder,undefined);
});

test('an 80 HP surround flips a held sanctuary, a 79 HP lead only denies points', () => {
  const s = start();
  place(s,1,gate.key); place(s,2,'1,0,-1');
  const u = s.units[s.parties['party-1'].unitIds[0]];
  u.hp = u.currentHp = 21;
  assert.ok(siteControl(s,gate).contested);
  assert.equal(siteControl(s,gate).owner,null);
  u.hp = u.currentHp = 20;
  assert.equal(siteControl(s,gate).owner,b);
  assert.equal(forecastCrown(s).next.sides[b].score,1);
  place(s,1,'-1,0,1');
  assert.equal(siteControl(s,gate).owner,null);
});

test('festivals pay two, seals arrive for both sides and the rally is paid exactly once', () => {
  let s = start();
  place(s,1,gate.key); place(s,3,SITES[0].key);
  for (let i=0;i<9;i++) s = round(load(s));
  assert.deepEqual(crownHistory(s).slice(0,3),[[2,0],[4,0],[8,0]]);
  assert.equal(crownBoard(s).sides[a].seals,2);
  assert.equal(crownBoard(s).sides[b].seals,3);
  assert.equal(s.eventLog.filter(e=>e.type==='Rallied').length,1);
  const festival = s.eventLog.find(e=>e.type==='SiteHeld' && e.points===2);
  assert.equal(soundForResult({ok:true,events:[festival]},{playerId:a}),'se-festival');
  assert.deepEqual(s,load(s));
});

function develop(s,id) {
  const k = s.kingdoms[id];
  addCity(s,{ownerId:id,id:id===a?'city-3':'city-4',centerHex:id===a?'-5,5,0':'5,-5,0'});
  k.progress.science = 52;
  k.research.completedTechnologyIds = ['writing','agriculture','engineering'];
  s.cities[k.cityIds[0]].buildings = ['library','workshop','granary'];
  k.stockpiles.popularSupport = 60;
  assert.ok(prosperityNeeds(s,id).every(Boolean));
}
test('prosperity needs two consecutive checks, can be interrupted, saved, and can win from behind', () => {
  let s = start();
  place(s,2,gate.key); place(s,4,SITES[0].key);
  develop(s,a);
  s = round(s);
  assert.equal(crownBoard(s).sides[a].prosperity,1);
  assert.equal(musicForState(s),'bgm-crown-finale');
  s.kingdoms[a].stockpiles.popularSupport = 29;
  s = round(s);
  assert.equal(crownBoard(s).sides[a].prosperity,0);
  assert.equal(s.gameResult,null);
  s = round(s);
  assert.equal(crownBoard(s).sides[a].prosperity,1);
  assert.equal(s.gameResult,null);
  s = round(load(s));
  assert.ok(crownBoard(s).sides[b].score>crownBoard(s).sides[a].score);
  assert.deepEqual(s.gameResult,{reason:'prosperity',winnerId:a,outcome:'victory',turn:4});
  assert.deepEqual(load(s),s);
  const bad = structuredClone(s); bad.crown.rounds.at(-1).prosperity = [];
  assert.throws(()=>load(bad));
  const store = new Map(), storage = {getItem:key=>store.get(key),setItem:(key,data)=>store.set(key,data)};
  recordVictory(s,readHonours(storage,2),storage);
  assert.equal(readHonours(storage,2).best.regent.turn,4);
  assert.deepEqual(readHonours(storage,1).best,{});
});

test('simultaneous prosperity compares renown, with a draw at equal scores', () => {
  for (const extra of [false,true]) {
    let s = start();
    develop(s,a); develop(s,b);
    if (extra) place(s,1,gate.key);
    s = round(round(s));
    assert.equal(s.gameResult.reason,'prosperity');
    assert.equal(s.gameResult.winnerId,extra?a:null);
    assert.equal(s.gameResult.outcome,extra?'victory':'draw');
  }
});

test('five archers outdamage one, wounds and morale reduce power, high ground and cover matter', () => {
  const s = start(), p = s.parties['party-1'];
  const tile = s.world.tiles[p.location];
  const damage = () => boundedDamage(partyCombatStrength(s,p,'ranged',2),18,1);
  for (const id of p.unitIds) s.units[id] = createUnit(id,a,'archer',p.location);
  const full = damage(), all = p.unitIds;
  p.unitIds = all.slice(0,1); assert.ok(damage()<full);
  p.unitIds = all;
  for (const id of all) s.units[id].currentHp = 50;
  assert.ok(damage()<full);
  const half = damage();
  p.morale = 0; assert.ok(damage()<half);
  p.morale = 100;
  const plain = partyCombatStrength(s,p,'defense');
  tile.terrainId = 'forest'; assert.equal(partyCombatStrength(s,p,'defense'),plain+3);
  tile.terrainId = 'hills'; assert.equal(partyCombatStrength(s,p,'defense'),plain+4);
  assert.ok(damage()>half);
});

test('revised combat and retaliation remain inside preview bounds without consuming future rolls', () => {
  for (const seed of [117,333,104,151]) {
    const s = start(seed);
    place(s,1,'-1,0,1'); place(s,2,'0,0,0');
    s.world.tiles['-1,0,1'].terrainId = 'hills';
    s.parties['party-1'].morale = 40;
    const before = structuredClone(s);
    const preview = previewPartyAttack(s,'party-1','party-2','melee');
    assert.ok(preview.ok); assert.deepEqual(s,before);
    const result = run(s,human.attackParty(s,'party-1','party-2','melee'));
    for (const [id,range] of Object.entries(preview.damage)) {
      const amount = s.units[id].currentHp - result.units[id].currentHp;
      assert.ok(amount >= range.min && amount <= range.max);
    }
  }
});

test('group march excludes occupied goals, enemy range, exhausted parties and opponents', () => {
  const s = start();
  const goals = new Map([['party-1','-1,0,1'],['party-2','0,0,0'],['party-3','-5,0,5']]);
  assert.equal(marchOrders(s,a,goals).length,2);
  place(s,2,'0,0,0');
  const orders = marchOrders(s,a,goals);
  assert.deepEqual(orders.map(o=>o.id),['party-3']);
  place(s,2,'-5,0,5');
  s.parties['party-1'].hasMoved = true;
  assert.deepEqual(marchOrders(s,a,goals),[]);
});

test('initial edition keeps its original 24 point rules, without policy commands', () => {
  let s = start(117,1);
  assert.equal(goalFor(s),24);
  assert.equal(RuleSystem.execute(s,decree(s,'market')).ok,false);
  place(s,1,gate.key);
  for (let i=0;i<3;i++) s = round(load(s));
  assert.equal(crownBoard(s).sides[a].score,5);
  assert.equal(s.kingdoms[a].policy,undefined);
  assert.deepEqual(load(s),s);
});

test('a new building contributes to forecast immediately and the forecast leaves historical yields untouched', () => {
  let s = start();
  const k = s.kingdoms[a], city = s.cities['city-1'];
  k.progress.science = 12;
  k.research.completedTechnologyIds = ['writing'];
  s = run(s,human.purchaseItem(s,city.id,'library'));
  s = run(s,human.selectResearch(s,'engineering'));
  const before = structuredClone(s);
  assert.equal(researchForecast(s.kingdoms[a],s).rate,3);
  assert.deepEqual(s,before);
  assert.equal(round(s).kingdoms[a].research.progressByTechnology.engineering,3);
});
