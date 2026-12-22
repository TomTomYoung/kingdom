import { setPartyStance, skipTurnAction, resumeTurnAction, useAbility, selectResearch, bombardParty, restParty, removeCasualties, attackCity, captureCity, reinforceParty, mergeParties, splitParty, attackParty, createParty, endTurn, foundCity, moveParty, purchaseCityItem, purchaseTile, setCityProduction, setFormation, setGuardOrder, startTurn } from './commands.js';
export class HumanController {
  constructor(playerId) { this.playerId = playerId; }
  nextId(state) { return `${this.playerId}-${state.currentTurn}-${state.commandLog.length + 1}`; }
  startTurn(state) { return startTurn(this.playerId, state.currentTurn, this.nextId(state)); }
  setProduction(state, cityId, itemId, queue = []) { return setCityProduction(this.playerId, state.currentTurn, cityId, itemId, queue, this.nextId(state)); }
  purchaseItem(state, cityId, itemId) { return purchaseCityItem(this.playerId, state.currentTurn, cityId, itemId, 'gold', this.nextId(state)); }
  purchaseTile(state, cityId, tileKey) { return purchaseTile(this.playerId, state.currentTurn, cityId, tileKey, this.nextId(state)); }
  createParty(state, unitIds, location) { return createParty(this.playerId, state.currentTurn, unitIds, location, this.nextId(state)); }
  setFormation(state, partyId, formation) { return setFormation(this.playerId, state.currentTurn, partyId, formation, this.nextId(state)); }
  moveParty(state, partyId, path) { return moveParty(this.playerId, state.currentTurn, partyId, path, this.nextId(state)); }
  attackParty(state, attackerPartyId, defenderPartyId, attackType = 'melee', targeting = {}) { return attackParty(this.playerId, state.currentTurn, attackerPartyId, defenderPartyId, attackType, this.nextId(state), targeting); }
  setGuardOrder(state, partyId, guardUnitId, targetUnitId, mode) { return setGuardOrder(this.playerId, state.currentTurn, partyId, guardUnitId, targetUnitId, mode, this.nextId(state)); }
  foundCity(state, partyId, settlerUnitId) { return foundCity(this.playerId, state.currentTurn, partyId, settlerUnitId, this.nextId(state)); }
  reinforceParty(state, partyId, unitIds) { return reinforceParty(this.playerId, state.currentTurn, partyId, unitIds, this.nextId(state)); }
  mergeParties(state, sourcePartyId, targetPartyId) { return mergeParties(this.playerId, state.currentTurn, sourcePartyId, targetPartyId, this.nextId(state)); }
  splitParty(state, partyId, unitIds, location) { return splitParty(this.playerId, state.currentTurn, partyId, unitIds, location, this.nextId(state)); }
  attackCity(state, partyId, cityId, attackType = 'melee') { return attackCity(this.playerId, state.currentTurn, partyId, cityId, attackType, this.nextId(state)); }
  captureCity(state, partyId, cityId) { return captureCity(this.playerId, state.currentTurn, partyId, cityId, this.nextId(state)); }
  bombardParty(state, cityId, defenderPartyId) { return bombardParty(this.playerId, state.currentTurn, cityId, defenderPartyId, this.nextId(state)); }
  setPartyStance(state, partyId, mode) { return setPartyStance(this.playerId, state.currentTurn, partyId, mode, this.nextId(state)); }
  restParty(state, partyId) { return restParty(this.playerId, state.currentTurn, partyId, this.nextId(state)); }
  removeCasualties(state, partyId) { return removeCasualties(this.playerId, state.currentTurn, partyId, this.nextId(state)); }
  selectResearch(state, technologyId) { return selectResearch(this.playerId, state.currentTurn, technologyId, this.nextId(state)); }
  useAbility(state, partyId, casterUnitId, abilityId, targetUnitId) { return useAbility(this.playerId, state.currentTurn, partyId, casterUnitId, abilityId, targetUnitId, this.nextId(state)); }
  skipTurnAction(state, taskId) { return skipTurnAction(this.playerId, state.currentTurn, taskId, this.nextId(state)); }
  resumeTurnAction(state, taskId) { return resumeTurnAction(this.playerId, state.currentTurn, taskId, this.nextId(state)); }
  endTurn(state) { return endTurn(this.playerId, state.currentTurn, this.nextId(state)); }
}
