import { developmentOf } from '../core/chronicle.js';
import { active, available, chronicleMana, isChronicle, knowledge } from '../core/chronicle.js';
import { RULESET } from '../core/ruleset.js';
import { unassignedScience } from '../models/kingdom.js';
import { council, revised } from './council.js';
import { SITES, isCrown, siteControl } from './crown.js';

export const developmentPolicies = Object.freeze({
  balanced: { name: '均衡', focus: null },
  growth: { name: '人口成長', focus: 'food' },
  industry: { name: '工業', focus: 'production' },
  science: { name: '科学', focus: 'science' },
  mana: { name: '魔力', focus: 'mana' },
  culture: { name: '文化', focus: 'culture' },
  commerce: { name: '商業', focus: 'gold' },
});
export const validDevelopmentPolicy = id => typeof id === 'string' && Object.hasOwn(developmentPolicies, id);
export const policyFor = city => city.developmentPolicy ?? 'balanced';
export const growthCost = city => RULESET.growthFoodBase + city.population * RULESET.growthFoodPerPopulation;

export function setCityDevelopment(state, city, policy, events) {
  if (!state.world.landVersion || !city) return '三層地図の都市が必要です';
  if (!validDevelopmentPolicy(policy)) return '不明な発展方針です';
  if (policyFor(city) === policy) return 'この発展方針は設定済みです';
  if (policy === 'balanced') delete city.developmentPolicy;
  else city.developmentPolicy = policy;
  events.push({ type: 'CityDevelopmentChanged', cityId: city.id, policy });
}

// Freeze the kingdom's outstanding targets before any city pays in. At settlement
// the council and tower have already paid. Forecasts must anticipate those credits.
export function developmentContext(state, kingdom, settledRates) {
  const projecting = settledRates === undefined;
  const rates = projecting && revised(state) ? council(state, kingdom) : settledRates;
  const studies = [];
  if (isChronicle(state)) {
    const c = developmentOf(state,kingdom.id);
    for (const [track, stat] of [['T','science'], ['M','mana'], ['C','culture']]) {
      const name = active(c, track);
      if (!name) continue;
      const credit = track === 'M'
        ? kingdom.stockpiles.mana - c.reserve + chronicleMana(c)
        : available(kingdom, c, track);
      const target = knowledge.get(name).cost - (c.pending[name] ?? 0) - credit;
      if (target > 0) studies.push({ stat, name, target, bonus: 1 });
    }
  } else if (kingdom.research?.currentTechnologyId) {
    const r = kingdom.research, id = r.currentTechnologyId, tech = RULESET.technologies[id];
    const tower = projecting && isCrown(state) && siteControl(state, SITES[0]).owner === kingdom.id ? SITES[0].amount : 0;
    const credit = unassignedScience(kingdom) + tower + (projecting ? rates?.science ?? 0 : 0);
    const target = tech.scienceCost - (r.progressByTechnology[id] ?? 0) - credit;
    if (target > 0) studies.push({ stat: 'science', name: tech.name, target, bonus: 1 });
  }
  return { rates, studies };
}

const balancedScore = y => y.food * 3 + y.production * 2 + y.gold + y.science + y.mana + y.religion + y.culture;
const byKey = (a, b) => a.key.localeCompare(b.key);

// Each bonus is limited to unmet demand. Re-evaluate after each worker so a
// single missing hammer cannot attract the entire population to construction.
export function planWorkers(city, candidates, base, context) {
  const fixed = new Set(city.priorityTiles), policy = policyFor(city);
  const { focus } = developmentPolicies[policy];
  const order = (a, b) => Number(fixed.has(b.key)) - Number(fixed.has(a.key))
    || balancedScore(b.yields) - balancedScore(a.yields) || byKey(a,b);
  candidates.sort(order);
  if (!focus) return candidates.slice(0, city.population).map(({key, yields}) =>
    ({ key, fixed: fixed.has(key), score: balancedScore(yields) }));

  const { rates, studies, item, itemYields } = context;
  const targets = [...studies];
  const cost = growthCost(city);
  if (city.population < candidates.length) {
    // Aim for growth within four collections, stopping at the amount still due.
    targets.push({ stat: 'food', name: '人口成長', target: Math.min(cost - city.foodStorage, Math.ceil(cost / 4)), bonus: 2 });
  }
  if (item) {
    const remaining = item.productionCost - (city.production.progressByItem[item.itemId] ?? 0);
    targets.push({ stat: 'production', name: item.name, target: remaining, bonus: itemYields?.[focus] ? 3 : 2 });
  }
  const total = { ...base };
  const choices = [];
  function choose(index, evaluation) {
    const [{key, yields}] = candidates.splice(index, 1);
    for (const stat in yields) total[stat] += yields[stat];
    choices.push({ key, fixed: fixed.has(key), ...evaluation });
  }
  while (choices.length < city.population && candidates.length && fixed.has(candidates[0].key)) choose(0);
  candidates.sort(byKey);
  while (choices.length < city.population && candidates.length) {
    const needs = targets.map(({ stat, target, ...rest }) => {
      const current = Math.max(0, total[stat] + (city.yieldModifiers?.[stat] ?? 0));
      const adjusted = Math.max(0, current + (stat === 'food' || stat === 'production' ? rates?.[stat] ?? 0 : 0));
      return { stat, ...rest, missing: target - adjusted };
    }).filter(n => n.missing > 0);
    let winner = 0, best = -Infinity;
    for (const [i, { yields: y }] of candidates.entries()) {
      let score = balancedScore(y) + 8 * y[focus];
      for (const n of needs) score += n.bonus * Math.min(n.missing, y[n.stat]);
      if (score > best) { winner = i; best = score; }
    }
    const y = candidates[winner].yields;
    choose(winner, { score: best, focus: y[focus] ? focus : null,
      goals: needs.filter(n => y[n.stat]).map(n => n.name) });
  }
  return choices;
}
