// Shared by the Node report and the browser comparison. Use the playable
// Chronicle commands, including real prerequisites, sites, queues and RNG.
import { createChronicleGameState } from '../../src/core/scenarios.js';
import { enableTurnFlow } from '../../src/core/turn-tasks.js';
import { command } from '../../src/core/commands.js';
import { RuleSystem } from '../../src/core/rule-system.js';
import { active, allItems, available, chronicleLock, districtCap, itemId, knowledge, plans, tracks, unmet } from '../../src/core/chronicle.js';
import { developmentPolicies, growthCost } from '../../src/systems/city-development.js';
import { emptyYields, forecastCity } from '../../src/systems/yield-system.js';

const cityId = 'city-1', player = 'kingdom-1';
const sites = { 農業区: '1,0,-1', 学術区: '0,1,-1', 魔法区: '-1,1,0', 商業区: '0,-1,1', 冒険者街: '1,-1,0' };
const order = [...new Set([
  'モニュメント', '図書館', '穀物庫', '工房', '農業区', '学術区', '魔法区', '商業区', '冒険者街',
  '灌漑施設', '学校', '魔法学校', '大学', '研究所',
  ...Array.from(plans.values()).filter(p => p.kind === 'city' || p.kind === 'building' && Object.hasOwn(sites, p.detail)).map(p => p.name),
])];
const research = { T: ['文字','農業','工学','遺物解析'], M: ['元素魔法'], C: ['公共教育','狩猟団'] };

function execute(state, type, payload = {}) {
  const result = RuleSystem.execute(state, command(type, player, state.currentTurn, payload, 'sim-' + state.commandLog.length));
  if (!result.ok) throw new Error(type + '　' + result.reason);
  return result;
}

// Refill empty tracks and take the first currently legal project. No free
// research, purchases, land edits, or changes to an item already in progress.
function orders(state) {
  for (const track of Object.keys(tracks)) {
    const c = state.chronicle;
    if (c.goals[track]) continue;
    const goal = research[track].find(n => !c.completed.includes(n))
      ?? Array.from(knowledge.values()).find(n => n.track === track && !c.completed.includes(n.name))?.name;
    if (goal) state = execute(state, 'Study', {track, goal}).state;
  }
  const city = state.cities[cityId], c = state.chronicle;
  if (city.production.currentItemId) return state;
  for (const name of order) {
    const id = itemId(name);
    if (city.buildings.includes(id) || unmet(c, city, name).length) continue;
    if (Object.hasOwn(sites, name)) {
      if (Object.keys(c.sites[cityId] ?? {}).length >= districtCap(city)) continue;
      return execute(state, 'StartDistrict', {cityId, itemId: id, tileKey: sites[name]}).state;
    }
    if (!chronicleLock(state, city, id)) {
      return execute(state, 'SetCityProduction', {cityId, itemId: id, queue: []}).state;
    }
  }
  return state;
}

export function initialCampaign(seed = 117) {
  if (!Number.isInteger(seed) || seed < 1 || seed > 999999) throw new RangeError('地図番号は1〜999999です');
  const game = enableTurnFlow(createChronicleGameState(seed));
  return orders(execute(game, 'StartTurn').state);
}

export function simulatePolicy(initial, policy, turns = 100) {
  let state = policy === 'balanced' ? initial : execute(initial, 'SetCityDevelopment', {cityId, policy}).state;
  const income = emptyYields(), spent = emptyYields(), rows = [];
  for (let turn = 1; turn <= turns; ++turn) {
    if (turn > 1) state = orders(state);
    const before = state.cities[cityId], forecast = forecastCity(state, before);
    const old = state.chronicle, manaBefore = state.kingdoms[player].stockpiles.mana;
    const job = allItems[before.production.currentItemId];
    const targets = Object.keys(tracks).map(t => active(old, t)).filter(Boolean);
    const result = execute(state, 'AdvanceChronicle', {skipPending: true, turns: 1});
    state = result.state;
    const city = state.cities[cityId], k = state.kingdoms[player], c = state.chronicle;
    const earned = { ...city.yieldSummary };
    for (const stat of Object.keys(earned)) {
      if (earned[stat] !== forecast.yieldSummary[stat]) throw new Error(policy + ' T' + turn + ' ' + stat + 'の予測が不一致');
    }
    // Country income includes the Chronicle stipend, separate from city yields.
    earned.mana = k.stockpiles.mana - manaBefore + c.manaSpent - old.manaSpent;
    for (const stat of Object.keys(earned)) income[stat] += earned[stat];
    const completed = [];
    for (const event of result.events) {
      if (event.type === 'ProductionProgressed') spent.production += event.amount;
      if (event.type === 'CityGrew') spent.food += growthCost(before);
      if (event.type === 'ItemCompleted') completed.push(allItems[event.itemId].name);
      if (event.type === 'DiscoveryCompleted') completed.push(event.name);
    }
    spent.mana = c.manaSpent;
    spent.science = k.progress.science - available(k, c, 'T');
    spent.culture = k.progress.culture - available(k, c, 'C');
    const balance = Object.fromEntries(Object.keys(income).map(stat => [stat, income[stat] - spent[stat]]));
    const researchProgress = targets.map(name => {
      const { track, cost } = knowledge.get(name);
      return { track, name, cost, progress: c.completed.includes(name) ? cost : c.pending[name] ?? 0 };
    });
    rows.push({
      turn, population: city.population, foodStorage: city.foodStorage, territory: Object.keys(state.world.tiles)
        .filter(key => state.world.tiles[key].territoryCityId === cityId).length,
      earned, income: { ...income }, spent: { ...spent }, balance, completed,
      discoveries: c.completed.length, buildings: city.buildings.length, research: researchProgress,
      construction: job ? { name: job.name, cost: job.productionCost,
        progress: city.buildings.includes(job.itemId) ? job.productionCost : city.production.progressByItem[job.itemId] ?? 0 } : null,
    });
  }
  return { policy, name: developmentPolicies[policy].name, rows };
}
