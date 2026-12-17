import { isChronicle, settleStudies } from './chronicle.js';
import { revised, settleCouncil } from '../systems/council.js';
import { hasTurnTasks } from './turn-tasks.js';
import { rechargeAbilities } from './abilities.js';
import { applyResearch } from '../systems/research-system.js';
import { processPartyRest } from '../systems/party-care.js';
import { hasCityBombardment, hasCityRetaliation } from '../models/city-defense.js';
import { recoverCityDefense } from '../systems/city-siege.js';
import { RULESET } from './ruleset.js';
import { calculateCityYields } from '../systems/yield-system.js';
import { applyProduction } from '../systems/production-system.js';
import { expandTerritory } from '../systems/territory-system.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { isActiveUnit, hasActiveUnits } from '../models/party.js';

function collectRound(state, events) {
  // Resolve all rest orders against the same round boundary before any city
  // expands territory; kingdom iteration order must not decide recovery.
  for (const party of Object.values(state.parties)) processPartyRest(state, party, events);
  for (const kingdom of Object.values(state.kingdoms)) {
    const rates = revised(state) ? settleCouncil(state, kingdom, events) : null;
    if (!rates) {
      const paid = Math.min(kingdom.stockpiles.popularSupport, kingdom.supportUpkeep);
      kingdom.stockpiles.popularSupport = Math.min(RULESET.popularSupportCap, kingdom.stockpiles.popularSupport - paid + kingdom.supportIncome);
      events.push({ type: 'PopularSupportResolved', kingdomId: kingdom.id, income: kingdom.supportIncome, upkeepPaid: paid });
    }
    for (const cityId of kingdom.cityIds) {
      const city = state.cities[cityId]; const breakdown = calculateCityYields(state, city);
      events.push({ type: 'YieldCollected', cityId, breakdown });
      city.foodStorage += city.yieldSummary.food + (rates?.food ?? 0);
      const foodCost = RULESET.growthFoodBase + city.population * RULESET.growthFoodPerPopulation;
      if (city.foodStorage >= foodCost) { city.foodStorage -= foodCost; city.population += 1; kingdom.humanResources.native += 1; events.push({ type: 'CityGrew', cityId, population: city.population }); }
      recoverCityDefense(state, city, events);
      applyProduction(state, city, Math.max(0, city.yieldSummary.production + (rates?.production ?? 0)), events);
      kingdom.stockpiles.gold += city.yieldSummary.gold; kingdom.stockpiles.mana += city.yieldSummary.mana;
      if (state.world.landVersion) kingdom.progress.religion += city.yieldSummary.religion;
      kingdom.progress.science += city.yieldSummary.science; kingdom.progress.culture += city.yieldSummary.culture;
      city.localCultureProgress += city.yieldSummary.culture;
      while (city.localCultureProgress >= RULESET.cultureExpansionCost) {
        if (!expandTerritory(state, city, events)) break;
        city.localCultureProgress -= RULESET.cultureExpansionCost;
      }
    }
    // Science has already been collected once above. Allocate its unassigned portion.
    if (isChronicle(state)) settleStudies(state,kingdom,events);
    else applyResearch(state, kingdom, events);
    updateDerivedCapabilities(kingdom, state);
  }
}

export function processTurnEnd(state, events, completedTurn) {
  if (!hasTurnTasks(state) || state.lastSettledTurn >= completedTurn) return;
  const start = events.length;
  events.push({ type: 'TurnSettlementStarted', turn: completedTurn });
  collectRound(state, events);
  state.lastSettledTurn = completedTurn;
  events.push({ type: 'TurnSettled', turn: completedTurn });
  for (let i = start; i < events.length; i++) events[i].turn = completedTurn;
}

export function processTurnStart(state, events) {
  if (state.lastProcessedTurn === state.currentTurn) return;
  if (!hasTurnTasks(state)) collectRound(state, events);
  for (const city of Object.values(state.cities)) {
    if (hasCityRetaliation(state)) city.defense.counterattacksRemaining = RULESET.cityDefense.counterattacksPerRound;
    if (hasCityBombardment(state)) city.defense.bombardmentsRemaining = RULESET.cityBombardment.attacksPerRound;
  }
  for (const kingdom of Object.values(state.kingdoms)) {
    for (const party of Object.values(state.parties).filter(({ ownerId }) => ownerId === kingdom.id)) {
      const active = party.status === 'active' && hasActiveUnits(state, party);
      party.movementRemaining = active ? party.movementMaximum : 0;
      party.attacksRemaining = active ? party.attacksMaximum : 0;
      party.activationState = active ? 'ready' : 'ended';
      party.hasMoved = false; party.hasAttacked = false; party.reactionCharges = active ? 1 : 0;
      for (const unitId of party.unitIds) {
        const unit = state.units[unitId];
        if (unit) unit.guardCapacityRemaining = active && isActiveUnit(unit) ? unit.guardCapacityMax : 0;
      }
    }
  }
  rechargeAbilities(state);
  state.lastProcessedTurn = state.currentTurn; state.phase = 'PLAYER_ACTION';
}
