import { developmentPolicies } from '../../src/systems/city-development.js';
import { initialCampaign, simulatePolicy } from './city-development.js';

const seed = Number(process.argv.slice(2).find(arg => arg !== '--json') ?? 117), initial = initialCampaign(seed);
const results = Object.keys(developmentPolicies).map(policy => simulatePolicy(initial, policy));
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ seed, results }));
} else {
  console.log('年代記　暁都　地図 ' + seed + '　100ターン累計（魔力は国の定期収入込み）');
  console.table(results.map(({name, rows}) => {
    const r = rows.at(-1), y = r.income;
    return { 方針: name, 人口: r.population, 食料: y.food, 生産: y.production, Gold: y.gold,
      科学: y.science, 魔力: y.mana, 信仰: y.religion, 文化: y.culture,
      食料残: r.foodStorage, 魔力残: r.balance.mana, 研究済: r.discoveries, 建設済: r.buildings,
      建設投入: r.spent.production, 学術区完成: rows.find(r => r.completed.includes('学術区'))?.turn ?? '未完成' };
  }));
  console.log('各ターンの収支・進捗は node tools/qa/simulate-development.mjs ' + seed + ' --json で出力できます。');
}
