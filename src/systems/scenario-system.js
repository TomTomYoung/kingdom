import { validateFrontier } from '../core/frontier-validation.js';
import { crownOutcome, isCrown, validateCrownSave } from './crown.js';
import { hasCityObjective } from './city-capture.js';
import { hasActiveUnits } from '../models/party.js';

// Optional objectives: historical sandboxes never acquire victory rules on load.
export function scenarioOutcome(state, { roundComplete = false } = {}) {
  const objective = state.scenarioObjective;
  if (!objective) return null;
  const slayer=state.frontier?.siege?.winnerId;
  if (slayer) return {outcome:'victory',winnerId:slayer,reason:'demon-king',turn:state.currentTurn};
  if (objective.type==='demon-king') return null;
  const cities = hasCityObjective(state);
  const survivors = objective.participantIds.filter(ownerId => cities
    ? Object.values(state.cities).some(city => city.ownerId === ownerId)
    : Object.values(state.parties).some(party => party.ownerId === ownerId && party.status === 'active' && hasActiveUnits(state, party)));
  if (state.scenarioId==='continent' && state.kingdoms['kingdom-1'].controllerType==='human' && !survivors.includes('kingdom-1'))
    return {outcome:'defeat',winnerId:null,reason:'cities-lost',turn:state.currentTurn};
  if (survivors.length < 2) return { outcome: survivors.length === 1 ? 'victory' : 'draw', winnerId: survivors[0] ?? null, reason: cities ? 'cities-controlled' : 'elimination', turn: state.currentTurn };
  if (isCrown(state)) return crownOutcome(state);
  if (roundComplete && state.currentTurn >= objective.turnLimit) return { outcome: 'draw', winnerId: null, reason: 'turn-limit', turn: state.currentTurn };
  return null;
}

export function resolveScenario(state, events, options) {
  if (!state.scenarioObjective || state.gameResult) return;
  const result = scenarioOutcome(state, options);
  if (!result) return;
  state.gameResult = result; state.phase = 'GAME_OVER';
  events.push({ type: 'ScenarioFinished', ...result });
}

// Turn order is stable in saves even as countries fall. The last surviving
// player's EndTurn settles the round exactly once, including the turn limit.
export function nextPlayerIndex(state) {
  let i=state.activePlayerIndex+1;
  if (state.scenarioId==='continent') {
    while (i<state.turnOrder.length && !state.kingdoms[state.turnOrder[i]].cityIds.length) i++;
  }
  return i % state.turnOrder.length;
}

export function validateScenarioSave(state) {
  validateCrownSave(state);
  validateFrontier(state);
  const invalid = detail => { throw new Error(`セーブデータが不正です: scenario.${detail}`); };
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const hasObjective = Object.hasOwn(state, 'scenarioObjective'), hasResult = Object.hasOwn(state, 'gameResult');
  if (!hasObjective && !hasResult) {
    if (state.phase === 'GAME_OVER' || ['ai-skirmish', 'ai-reinforcements', 'ai-conquest','continent'].includes(state.scenarioId)) invalid('missing objective');
    return;
  }
  const objective = state.scenarioObjective;
  if (!hasObjective || !hasResult || !record(objective) || !['eliminate-parties', 'control-cities','demon-king'].includes(objective.type)) invalid('objective');
  if (state.scenarioId === 'ai-conquest' && objective.type !== 'control-cities' || ['ai-skirmish', 'ai-reinforcements'].includes(state.scenarioId) && objective.type !== 'eliminate-parties') invalid('objective type');
  const ids = objective.participantIds;
  const solo=objective.type==='demon-king', continent=state.scenarioId==='continent';
  const count=continent ? state.turnOrder.length : solo?1:2;
  if (continent) {
    const r=state.world.radius;
    if (!state.frontier || ![18,24].includes(r) || Object.keys(state.world.tiles).length!==1+3*r*(r+1)
      || ![4,6].includes(count) || objective.type!=='control-cities' || objective.turnLimit!==120
      || state.cityDefenseVersion!==3 || state.activeAbilityVersion!==3 || state.researchVersion!==1
      || state.aiExpansionVersion!==1 || state.aiInfrastructureVersion!==1
      || !state.kingdoms[state.activePlayerId].cityIds.length) invalid('continent');
    for (const [i,id] of state.turnOrder.entries()) {
      const k=state.kingdoms[id];
      if (id!=='kingdom-'+(i+1) || ids?.[i]!==id || (!state.cities['city-'+(i+1)] && !state.realms?.separated?.['city-'+(i+1)])
        || k.controllerType!==(i?'ai':'human') || (i && k.aiPolicy!=='reinforcements')) invalid('kingdom');
      if (!k.cityIds.length && (k.unitIds.some(uid=>state.units[uid].currentHp>0)
        || Object.values(state.parties).some(p=>p.ownerId===id && p.status==='active'))) invalid('elimination');
    }
  }
  if (!Array.isArray(ids) || ids.length !== count || new Set(ids).size !== count || ids.some(id => typeof id !== 'string' || !Object.hasOwn(state.kingdoms, id))
    || state.turnOrder.length !== count || state.turnOrder.some(id => !ids.includes(id))) invalid('participantIds');
  if (solo) {
    if (!state.chronicle || !state.frontier || Object.hasOwn(objective,'turnLimit')) invalid('demon-king');
  } else if (!Number.isSafeInteger(objective.turnLimit) || objective.turnLimit < 1 || objective.turnLimit > 1000 || state.currentTurn > objective.turnLimit) invalid('turnLimit');
  if (state.gameResult === null) {
    if (state.phase === 'GAME_OVER' || scenarioOutcome(state)) invalid('unfinished result');
    return;
  }
  const result = state.gameResult;
  if (!record(result) || state.phase !== 'GAME_OVER' || !['elimination', 'cities-controlled', 'turn-limit', 'renown', 'prosperity', 'demon-king','cities-lost'].includes(result.reason)) invalid('result');
  if (['turn-limit', 'renown', 'prosperity'].includes(result.reason) && nextPlayerIndex(state) !== 0) invalid('incomplete round');
  const expected = scenarioOutcome(state, { roundComplete: result.reason === 'turn-limit' });
  if (!expected || Object.keys(expected).some(key => result[key] !== expected[key])) invalid('result mismatch');
}
