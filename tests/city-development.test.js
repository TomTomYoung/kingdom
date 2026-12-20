import test from 'node:test';
import assert from 'node:assert/strict';
import { allItems } from '../src/core/chronicle.js';
import { SITES, settleCrown } from '../src/systems/crown.js';
import { command } from '../src/core/commands.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { createChronicleGameState, createTwoCityGameState } from '../src/core/scenarios.js';
import { createCrownGameState } from '../src/core/crown-scenario.js';
import { enableTurnFlow } from '../src/core/turn-tasks.js';
import { processTurnEnd } from '../src/core/turn-engine.js';
import { addCity, serializeGameState, restoreGameState } from '../src/core/game-state.js';
import { packChronicle } from '../src/core/chronicle-save.js';
import { enableLand } from '../src/systems/land-system.js';
import { forecastCity, forecastDistrict, tileYields } from '../src/systems/yield-system.js';
import { developmentPolicies, policyFor } from '../src/systems/city-development.js';
import { initialCampaign, simulatePolicy } from '../tools/qa/city-development.js';

const cityId = 'city-1', player = 'kingdom-1', center = '0,0,0', vein = '-1,0,1';
const town = s => s.cities[cityId], forecast = s => forecastCity(s, town(s));
const execute = (s,type,payload) => RuleSystem.execute(s,command(type,player,s.currentTurn,payload,'test-' + s.commandLog.length));
function play(s,type,payload) {
  const result = execute(s,type,payload);
  assert.ok(result.ok,result.reason);
  return result.state;
}
const start = (s = createChronicleGameState()) => play(enableTurnFlow(s), 'StartTurn');
const change = (s, policy, id = cityId) => play(s, 'SetCityDevelopment', { cityId:id, policy });
const advance = s => play(s, 'AdvanceChronicle', {skipPending:true, turns:1});
const restore = s => restoreGameState(serializeGameState(s));

test('old saves keep the original score and coordinate tie-break, switching back restores the same forecast', () => {
  const s = start(), previous = structuredClone(s);
  assert.deepEqual(restore(s), s);
  assert.equal(policyFor(town(s)), 'balanced');
  assert.deepEqual(forecast(s).workedTiles, ['-1,1,0','1,-1,0']);
  const scores = forecastCity(s, {...town(s), population:10}).workPlan;
  assert.equal(scores.length, 7);
  assert.deepEqual([center,'-1,1,0',vein].map(key => scores.find(row => row.key === key).score), [6,8,7]);
  const next = change(change(s,'industry'),'balanced');
  assert.deepEqual(town(next),town(s));
  assert.deepEqual(forecast(next),forecast(s));
  assert.deepEqual(s,previous);
  const classic = start(createChronicleGameState(117,{layers:false}));
  assert.deepEqual(restore(classic),classic);
  assert.equal(execute(classic,'SetCityDevelopment',{cityId,policy:'science'}).ok,false);
  town(classic).developmentPolicy = 'science';
  assert.throws(() => restore(classic), /developmentPolicy/);
});

test('all seven choices settle exactly the projected workers and amounts, without persisting display data', () => {
  const original = start();
  const targets = {growth:['food',5],industry:['production',6],science:['science',3],
    mana:['mana',2],culture:['culture',2],commerce:['gold',3]};
  for (const id of Object.keys(developmentPolicies)) {
    const s = id === 'balanced' ? original : change(original,id);
    const before = structuredClone(s), projected = forecast(s);
    if (id !== 'balanced') {
      const [stat, value] = targets[id];
      assert.equal(projected.yieldSummary[stat],value,id);
      assert.ok(projected.workPlan.some(x => x.focus === stat));
      assert.deepEqual(s.eventLog.at(-1),{type:'CityDevelopmentChanged',turn:1,cityId,policy:id});
    }
    assert.deepEqual(town(s).lastYieldBreakdown,town(original).lastYieldBreakdown);
    assert.deepEqual(s.kingdoms,original.kingdoms);
    assert.deepEqual(s.rng,original.rng);
    assert.deepEqual(s,before);
    const after = advance(restore(s));
    assert.deepEqual(town(after).lastYieldBreakdown,projected.lastYieldBreakdown);
    assert.deepEqual(town(after).workedTiles,projected.workedTiles);
    assert.equal(town(after).workPlan,undefined);
    assert.equal(after.eventLog.filter(e => e.type === 'YieldCollected').length,1);
    assert.deepEqual(restore(after),after);
  }
});

test('city choices are independent and pins survive changes, growth, and a packed Chronicle save', () => {
  let s = start(enableLand(createTwoCityGameState()));
  s = play(s, 'SetWorkPriority', {cityId,tileKey:center,priority:true});
  s = change(change(s,'science'),'industry','city-2');
  assert.deepEqual(forecast(s).workedTiles,[center,vein]);
  assert.equal(forecast(s).workPlan[0].fixed,true);
  assert.equal(forecastCity(s,s.cities['city-2']).yieldSummary.production,6);
  assert.deepEqual(restore(s),s);
  s = play(s, 'SetWorkPriority', {cityId,tileKey:'-1,1,0',priority:true});
  assert.deepEqual(new Set(forecast(change(s,'mana')).workedTiles),new Set([center,'-1,1,0']));
  let campaign = change(play(start(),'SetWorkPriority',{cityId,tileKey:center,priority:true}),'mana');
  for (let i=0; i<50; ++i) campaign = advance(campaign);
  assert.ok(town(campaign).population>2 && forecast(campaign).workedTiles.includes(center));
  const packed = packChronicle(campaign);
  assert.ok(packed.chronicleYieldRows);
  assert.deepEqual(restore(packed),campaign);
});

test('invalid, duplicate, foreign and out-of-turn orders are atomic and never create an invalid save', () => {
  const s = start(enableLand(createCrownGameState())), old = structuredClone(s);
  for (const policy of [null, {}, 2, ['mana'], 'toString','__proto__','unknown','']) {
    const fake = structuredClone(s);
    town(fake).developmentPolicy = policy;
    assert.throws(() => restore(fake), /developmentPolicy/);
    assert.equal(execute(s,'SetCityDevelopment',{cityId,policy}).ok,false);
  }
  for (const payload of [{cityId,policy:'balanced'}, {cityId}, {cityId:'city-2',policy:'growth'},
    {cityId:'missing',policy:'mana'}, {cityId,policy:'growth',amount:42}]) {
    const result = execute(s,'SetCityDevelopment',payload);
    assert.equal(result.ok,false);
    assert.equal(result.state,s);
    assert.deepEqual(result.events,[]);
  }
  const other = command('SetCityDevelopment','kingdom-2',1,{cityId:'city-2',policy:'growth'},'wrong');
  assert.equal(RuleSystem.execute(s,other).ok,false);
  assert.deepEqual(s,old);
});

test('the last flexible worker responds to food in storage, building needs and remaining production', () => {
  const s = change(start(),'mana'), c = town(s);
  assert.ok(forecast(s).workedTiles.includes('1,-1,0'));
  c.foodStorage = 23;
  assert.ok(forecast(s).workedTiles.includes('-1,1,0'));
  c.foodStorage = 0;
  const build = play(s,'SetCityProduction',{cityId,itemId:'monument',queue:[]});
  assert.ok(forecast(build).workPlan.some(x => x.goals.includes('モニュメント')));
  assert.ok(forecast(build).workedTiles.includes('-1,1,0'));
  town(build).production.progressByItem.monument = 19;
  assert.deepEqual(forecast(build).workedTiles,forecast(s).workedTiles);
  assert.ok(!forecast(build).workPlan.some(x => x.goals.includes('モニュメント')));
  const done = advance(build);
  assert.ok(town(done).buildings.includes('monument'));
  assert.deepEqual(town(done).yieldSummary,forecast(build).yieldSummary);
  assert.equal(forecast(done).yieldSummary.culture,forecast(build).yieldSummary.culture + 2);
});

test('study targets respect unassigned science, active prerequisites, reserved mana and income already available', () => {
  const s = change(start(),'growth');
  assert.ok(!forecast(s).workedTiles.includes(vein));
  const research = play(s,'Study',{track:'T', goal:'工学'});
  assert.ok(forecast(research).workPlan.some(x => x.key === vein && x.goals.includes('文字')));
  research.kingdoms[player].progress.science = 11;
  assert.deepEqual(forecast(research).workedTiles,forecast(s).workedTiles);
  const magic = play(s,'Study',{track:'M', goal:'魔力感知'});
  magic.kingdoms[player].stockpiles.mana = 5;
  assert.deepEqual(forecast(magic).workedTiles,forecast(s).workedTiles);
  const reserve = play(magic,'Study',{track:'reserve',goal:5});
  assert.ok(forecast(reserve).workPlan.some(x => x.goals.includes('魔力感知')));
  const culture = play(change(start(),'culture'),'Study',{track:'C',goal:'公共教育'});
  assert.ok(forecast(culture).workPlan.some(x => x.goals.includes('口承伝承')));
});

test('both cities plan from the same study budget even if the first city can finish the technology', () => {
  const s = play(change(change(start(enableLand(createTwoCityGameState())),'science'),'science','city-2'),
    'SelectResearch',{technologyId:'writing'});
  s.kingdoms[player].progress.science = 10;
  const before = Object.values(s.cities).map(c => forecastCity(s,c));
  assert.ok(before.every(c => c.workPlan.some(x => x.goals.includes('文字'))));
  processTurnEnd(s, [], 1);
  for (const c of before) assert.deepEqual(s.cities[c.id].workedTiles,c.workedTiles);
  assert.deepEqual(s.kingdoms[player].research.completedTechnologyIds,['writing']);
});

test('the district preview accounts for lost priority, construction and adjacency without changing state', () => {
  let s = play(change(start(),'industry'),'Study',{track:'plan',goal:'学術区'});
  while (!s.chronicle.completed.includes('公共教育') || !s.chronicle.completed.includes('文字')) {
    assert.ok(s.currentTurn < 80);
    s = play(s,'AdvanceChronicle',{skipPending:true});
  }
  const key = '0,1,-1', itemId = '学術区';
  s = play(s,'SetWorkPriority',{cityId,tileKey:key,priority:true});
  const before = structuredClone(s), old = forecast(s).yieldSummary;
  const impact = forecastDistrict(s,town(s),itemId,key);
  assert.deepEqual(s,before);
  s = play(s,'StartDistrict',{cityId,itemId,tileKey:key});
  assert.deepEqual(town(s).priorityTiles,[]);
  assert.ok(!forecast(s).workedTiles.includes(key));
  assert.equal(tileYields(s,s.world.tiles[key]).science,0);
  for (const stat in old) assert.equal(forecast(s).yieldSummary[stat]-old[stat],impact.construction[stat]);
  const projected = structuredClone(s);
  town(projected).buildings.push(itemId);
  town(projected).production.currentItemId = null;
  assert.equal(tileYields(projected,projected.world.tiles[key]).science,3);
  for (const stat in old) assert.equal(forecast(projected).yieldSummary[stat]-old[stat],impact.completed[stat]);
  const cancelled = play(s,'SetCityProduction',{cityId,itemId:null,queue:[]});
  assert.deepEqual(town(cancelled).priorityTiles,[]);
  const repinned = play(cancelled,'SetWorkPriority',{cityId,tileKey:key,priority:true});
  assert.deepEqual(forecast(repinned).yieldSummary,forecast(before).yieldSummary);
});

test('a 100-turn replay balances the ledgers and compares every policy from the same untouched campaign', () => {
  const start = initialCampaign(117), copy = structuredClone(start);
  for (const policy of Object.keys(developmentPolicies)) {
    const {rows} = simulatePolicy(start,policy);
    assert.equal(rows.length,100);
    for (const [i,r] of rows.entries()) {
      assert.equal(r.turn,i+1);
      assert.equal(r.foodStorage,r.balance.food);
      for (const stat of Object.keys(r.earned)) {
        assert.equal(r.income[stat], (rows[i-1]?.income[stat] ?? 0) + r.earned[stat]);
        assert.ok(r.balance[stat]>=0);
      }
    }
    assert.ok(rows.some(r => r.completed.includes('学術区')));
    assert.ok(rows.some(r => r.completed.includes('魔法区')));
    assert.deepEqual(rows.slice(0,4),simulatePolicy(start,policy,4).rows);
  }
  assert.deepEqual(start,copy);
});

test('a neighbouring district completed across a city boundary pays from the following collection', () => {
  const s = createChronicleGameState();
  addCity(s, { ownerId: player, id: 'city-2', centerHex: '3,-3,0' });
  const second = s.cities['city-2'];
  assert.equal(s.world.tiles['2,-2,0'].territoryCityId, second.id);
  enableTurnFlow(s);
  s.chronicle.sites = { [cityId]: { '魔法区': '1,-1,0' }, [second.id]: { '学術区': '2,-2,0' } };
  const p = town(s).production;
  p.currentItemId = '魔法区';
  p.progressByItem['魔法区'] = allItems['魔法区'].productionCost - 1;
  second.buildings.push('学術区');
  second.developmentPolicy = 'science';
  const before = forecastCity(s,second);
  processTurnEnd(s, [], 1);
  assert.ok(town(s).buildings.includes('魔法区'));
  assert.deepEqual(second.yieldSummary,before.yieldSummary);
  assert.equal(forecastCity(s,second).yieldSummary.science, before.yieldSummary.science + 2);
});

test('Crown council and tower science are credited once, even near a technology threshold', () => {
  let s = change(start(enableLand(createCrownGameState())),'growth');
  s = play(s,'SelectResearch',{technologyId:'writing'});
  s = play(s,'SetPolicy',{choice:'scholars'});
  const p = s.parties['party-1'];
  p.location = SITES[0].key;
  for (const id of p.unitIds) s.units[id].location = p.location;
  s.kingdoms[player].progress.science = 6;
  const before = forecast(s);
  assert.ok(before.workPlan.every(x => !x.goals.includes('文字')));
  settleCrown(s, []);
  processTurnEnd(s, [], 1);
  assert.deepEqual(town(s).yieldSummary, before.yieldSummary);
  assert.equal(s.kingdoms[player].progress.science, 6 + 3 + 2 + before.yieldSummary.science);
});

test('occupation clears the previous owner’s pins and policy', () => {
  const s = start(enableLand(createCrownGameState())), city = s.cities['city-2'];
  city.priorityTiles = [city.centerHex];
  city.developmentPolicy = 'science';
  city.defense.hp = 0;
  const p = s.parties['party-1'];
  p.location = city.centerHex;
  for (const id of p.unitIds) s.units[id].location = p.location;
  const after = play(s,'CaptureCity',{partyId:p.id, cityId:city.id});
  const captured = after.cities[city.id];
  assert.equal(policyFor(captured),'balanced');
  assert.equal(captured.priorityTiles,undefined);
  assert.equal(captured.ownerId,player);
});
