import { settleStance, holdPosition } from '../systems/party-stance.js';
import { advanceFaith } from '../systems/faith.js';
import { advanceTravelers } from '../systems/travelers.js';
import { resetAtlasParty } from '../systems/realm-effects.js';
import { policeCities } from '../systems/realm-independence.js';
import { realmIncome, invest, finishProjects } from '../systems/realms.js';
import { advanceFrontier } from '../systems/frontier.js';
import { creditExpeditions, closeFloors, stranded } from '../systems/sorties.js';
import { developmentContext, growthCost } from '../systems/city-development.js';
import { developmentOf, expeditionViews, isChronicle, settleStudies } from './chronicle.js';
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
  for (const party of Object.values(state.parties)) {
    processPartyRest(state, party, events);
    settleStance(state, party, events);
  }
  policeCities(state,events);
  realmIncome(state,events);
  for (const kingdom of Object.values(state.kingdoms)) {
    if (state.scenarioId==='continent' && !kingdom.cityIds.length) continue;
    const rates = revised(state) ? settleCouncil(state, kingdom, events) : null;
    if (!rates) {
      const paid = Math.min(kingdom.stockpiles.popularSupport, kingdom.supportUpkeep);
      kingdom.stockpiles.popularSupport = Math.min(RULESET.popularSupportCap, kingdom.stockpiles.popularSupport - paid + kingdom.supportIncome);
      events.push({ type: 'PopularSupportResolved', kingdomId: kingdom.id, income: kingdom.supportIncome, upkeepPaid: paid });
    }
    const context = kingdom.cityIds.some(id => state.cities[id].developmentPolicy)
      ? developmentContext(state, kingdom, rates) : undefined;
    // Compute every city's income before any project completes. An adjacent
    // district built across a city boundary starts paying on the next round.
    const cities = kingdom.cityIds.map(id => state.cities[id]);
    for (const city of cities) calculateCityYields(state, city, context);
    for (const city of cities) {
      const { id: cityId, lastYieldBreakdown: breakdown } = city;
      events.push({ type: 'YieldCollected', cityId, breakdown });
      city.foodStorage += city.yieldSummary.food + (rates?.food ?? 0);
      const foodCost = growthCost(city);
      if (city.foodStorage >= foodCost) { city.foodStorage -= foodCost; city.population += 1; kingdom.humanResources.native += 1; events.push({ type: 'CityGrew', cityId, population: city.population }); }
      recoverCityDefense(state, city, events);
      const output=Math.max(0, city.yieldSummary.production + (rates?.production ?? 0));
      applyProduction(state, city, invest(state,cityId,output), events);
      kingdom.stockpiles.gold += city.yieldSummary.gold; kingdom.stockpiles.mana += city.yieldSummary.mana;
      if (state.world.landVersion || state.faith) kingdom.progress.religion += city.yieldSummary.religion;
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
  }
  advanceFaith(state,events);
  finishProjects(state,events);
  for (const k of Object.values(state.kingdoms)) updateDerivedCapabilities(k,state);
}

export function processTurnEnd(state, events, completedTurn) {
  if (!hasTurnTasks(state) || state.lastSettledTurn >= completedTurn) return;
  const start = events.length;
  events.push({ type: 'TurnSettlementStarted', turn: completedTurn });
  for (const view of expeditionViews(state)) creditExpeditions(view,events);
  collectRound(state, events);
  for (const view of expeditionViews(state)) closeFloors(view,events);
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
      const run=developmentOf(state,kingdom.id)?.dungeon?.runs?.[party.id];
      const active = party.status === 'active' && hasActiveUnits(state, party) &&
        (!party.deployment || (run && !stranded(run)));
      resetAtlasParty(state,party);
      party.movementRemaining = active ? party.movementMaximum : 0;
      party.attacksRemaining = active ? party.attacksMaximum : 0;
      party.activationState = active ? 'ready' : 'ended';
      party.hasMoved = false; party.hasAttacked = false; party.reactionCharges = active && !party.deployment ? 1 : 0;
      if (active && party.stance) holdPosition(party);
      for (const unitId of party.unitIds) {
        const unit = state.units[unitId];
        if (unit) unit.guardCapacityRemaining = active && isActiveUnit(unit) ? unit.guardCapacityMax : 0;
      }
    }
  }
  advanceFrontier(state,events);
  advanceTravelers(state,events);
  rechargeAbilities(state);
  state.lastProcessedTurn = state.currentTurn; state.phase = 'PLAYER_ACTION';
}
