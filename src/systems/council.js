import { isActiveUnit } from '../models/party.js';
import { RULESET } from '../core/ruleset.js';

export const revised = state => state.crown?.version === 2;
export const policies = {
  commons: { name: '民政', detail: '人心 +4、各都市の食料 +2', support: 4, food: 2 },
  scholars: { name: '学府', detail: '科学 +3、人心 +1', support: 1, science: 3 },
  levy: { name: '動員', detail: '各都市の生産 +3、人心 −3', support: -3, production: 3 },
  market: { name: '通商', detail: '金貨 +9、人心 +1', support: 1, gold: 9 },
};

// Keep all rates on the same round boundary. A policy never pays on selection.
export function council(state, kingdom, key = kingdom.policy) {
  const plan = policies[key];
  const power = kingdom.derived;
  const soldiers = kingdom.unitIds.filter(id => isActiveUnit(state.units[id]) && !RULESET.unitTypes[state.units[id].typeId].civilian).length;
  const strain = Math.ceil(Math.max(0, power.governanceLoad - power.governanceCapacity - 8) / 8);
  const army = Math.ceil(Math.max(0, soldiers - 8) / 3);
  const support = Math.max(0, Math.min(100, kingdom.stockpiles.popularSupport + plan.support - strain - army));
  const unrest = support < 15;
  return { key, strain, army, support, unrest, gold: plan.gold ?? 0, science: plan.science ?? 0,
    food: plan.food ?? 0, production: (plan.production ?? 0) - (unrest ? 2 : 0),
    rally: unrest ? -5 : support >= 40 ? 10 : 4 };
}

export function changePolicy(state, playerId, key, events) {
  const k = state.kingdoms[playerId];
  if (!revised(state) || typeof key !== 'string' || !Object.hasOwn(policies, key)) return 'この国是は選べません';
  if (k.policy === key) return 'すでに選択されています';
  if (k.policyTurn === state.currentTurn) return '国是の変更は1ターンに1回です';
  k.policy = key;
  k.policyTurn = state.currentTurn;
  events.push({ type: 'PolicyChanged', kingdomId: playerId, key });
  return null;
}

export function settleCouncil(state, kingdom, events) {
  const rates = council(state, kingdom);
  const before = kingdom.stockpiles.popularSupport;
  kingdom.stockpiles.popularSupport = rates.support;
  kingdom.stockpiles.gold += rates.gold;
  kingdom.progress.science += rates.science;
  for (const p of Object.values(state.parties)) {
    if (p.ownerId !== kingdom.id || p.status !== 'active') continue;
    const home = state.world.tiles[p.location].ownerId === kingdom.id;
    p.morale = Math.min(100, Math.max(0, p.morale + rates.rally + (home ? 8 : 0)));
  }
  events.push({type: 'CouncilSettled', kingdomId: kingdom.id, before, ...rates});
  return rates;
}
