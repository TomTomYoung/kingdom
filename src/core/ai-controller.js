import { itemOrder } from './item-ai.js';
import { faithOrder } from './faith-ai.js';
import { rewardOptions, sightRadius, vision } from '../systems/exploration.js';
import { navalOrder } from './naval-ai.js';
import { developmentOrder } from './development-ai.js';
import { continentPlan } from './continent-strategy.js';
import { SearchQueue, pathKeys } from '../world/search.js';
import { frontierEntryError } from '../systems/frontier.js';
import { forecastAssault } from '../systems/frontier-combat.js';
import { command as order } from './commands.js';
import { crownTactics, holdingSite } from './crown-ai.js';
import { pendingTurnTasks } from './turn-tasks.js';
import { chooseAbilityCommand } from './ai-abilities.js';
import { chooseExpeditionCommand, isExpansionParty } from './ai-expansion.js';
import { chooseResearchCommand } from '../systems/research-system.js';
import { validateCityBombardment } from '../systems/city-bombardment.js';
import { previewPartyRest, validateRemoveCasualties } from '../systems/party-care.js';
import { RULESET } from './ruleset.js';
import { hasCityRetaliation, hasCityDefense, isCityDefended, cityEntryError } from '../models/city-defense.js';
import { previewCityAttack, validateCityAttack } from '../systems/city-siege.js';
import { skipTurnAction, bombardParty, restParty, removeCasualties, attackCity, captureCity, attackParty, moveParty, endTurn } from './commands.js';
import { chooseCityExitCommand, chooseDeploymentCommand, chooseSupplyCommand, chooseReinforcementCommand, chooseMergeCommand } from './ai-economy.js';
import { RuleSystem } from './rule-system.js';
import { validatePartyAttack } from '../systems/combat-system.js';
import { participatingUnits } from '../systems/combat-attacks.js';
import { marchCost, validatePartyPath, getReachablePartyPaths } from '../systems/movement-system.js';
import { isActiveUnit, occupiesMapTile, hasActiveUnits } from '../models/party.js';
import { hasCityObjective, validateCaptureCity } from '../systems/city-capture.js';
import { Hex } from '../world/hex.js';

export const AI_TURN_COMMAND_LIMIT = 128;
const ordered = records => Object.values(records).sort((a, b) => a.id.localeCompare(b.id));
function cityAttackTypeAt(state, party, city) {
  const planned = { ...state, parties: { ...state.parties, [party.id]: party } };
  return ['ranged', 'melee'].find(kind => {
    if (!validateCityAttack(planned, party.ownerId, party.id, city.id, kind).ok) return false;
    if (kind !== 'melee' || !hasCityRetaliation(state)) return true;
    const preview = previewCityAttack(planned, party.ownerId, party.id, city.id, kind);
    return !party.unitIds.filter(id => isActiveUnit(state.units[id])).every(id => preview.damage[id].min >= state.units[id].currentHp);
  });
}
const attackTypeAt = (state, party, enemy) => ['ranged', 'melee'].find(kind => validatePartyAttack(state, party, enemy, kind).ok);

// Search the whole map for a firing position, then take the affordable prefix.
// This permits detours around Void and occupied tiles without reading any RNG.
export function approachPath(state, party, enemies) {
  if (!enemies.length) return null;
  const near=firingPositions(party,state,enemies.map(p=>p.location));
  return pathToward(state, party, key => near.has(key) && enemies.some(enemy => attackTypeAt(state, { ...party, location: key }, enemy)));
}

// Geometric shortlist only. Final calls still validate range, formation,
// city defenses, retaliation and occupancy with the actual combat rules.
function firingPositions(party,state,targets) {
  const range=Math.max(1,...party.unitIds.map(id=>state.units[id].range));
  if (range>8 || !Number.isInteger(range)) return {has:()=>true};
  const keys=new Set();
  for (const key of targets) for(const h of Hex.range(Hex.fromKey(key),range)) keys.add(h.key);
  return keys;
}

export function pathToward(state, party, isGoal, { preserveGoal = false } = {}) {
  if (party.movementRemaining <= 0 || party.activationState !== 'ready' || !participatingUnits(state, party, 'melee').length) return null;
  const occupied = new Set(Object.values(state.parties).filter(other => other.id !== party.id && occupiesMapTile(other)).map(other => other.location));
  const queue = new SearchQueue((a,b)=>a.cost-b.cost || a.key.localeCompare(b.key));
  queue.push({key:party.location,cost:0,previous:null});
  const costs = new Map([[party.location, 0]]), visited = new Set();
  while (queue.length) {
    const current = queue.pop(); if (visited.has(current.key)) continue; visited.add(current.key);
    if (current.previous && isGoal(current.key)) {
      const prefix = []; let budget = party.movementRemaining, from=party.location;
      for (const key of pathKeys(current)) {
        const cost = marchCost(state,party,state.world.tiles[key],from); from=key;
        if (cost > budget) break; prefix.push(key); budget -= cost;
      }
      if (!prefix.length) return preserveGoal ? [] : null;
      return validatePartyPath(state, party, prefix).ok ? prefix : null;
    }
    const hex = Hex.fromKey(current.key);
    for (let direction = 0; direction < 6; direction++) {
      const key = hex.neighbor(direction).key, tile = state.world.tiles[key];
      if (!tile || occupied.has(key) || frontierEntryError(state,party,key) || cityEntryError(state, party.ownerId, key) || visited.has(key)) continue;
      const stepCost = marchCost(state,party,tile,current.key);
      if (stepCost===null) continue;
      const cost = current.cost + stepCost;
      if (stepCost > party.movementMaximum || cost >= (costs.get(key) ?? Infinity)) continue;
      costs.set(key, cost); queue.push({ key, cost, previous:current });
    }
  }
  return null;
}

export class AIController {
  constructor(playerId) { this.playerId = playerId; }
  nextCommand(state, { forceEnd = false } = {}) {
    if (state.gameResult || state.phase !== 'PLAYER_ACTION' || state.activePlayerId !== this.playerId || state.kingdoms[this.playerId]?.controllerType !== 'ai') return null;
    const id = `ai-${this.playerId}-${state.currentTurn}-${state.commandLog.length + 1}`;
    const actual=state;
    const finish = () => {
      const task = pendingTurnTasks(actual, this.playerId)[0];
      return task ? skipTurnAction(this.playerId, state.currentTurn, task.id, id) : endTurn(this.playerId, state.currentTurn, id);
    };
    const visit=state.exploration?.pending;
    if (visit) {
      const options=rewardOptions(state,visit);
      const gift=['heal','level','people','science'].find(g=>options.includes(g))??options[0];
      return order('ChooseGift',this.playerId,state.currentTurn,{tileKey:visit.tileKey,gift},id);
    }
    if (forceEnd) return finish();
    if(state.unified){
      const faith=faithOrder(state,id);
      if(faith)return faith;
      const item=itemOrder(state,id);
      if(item)return item;
      const development=developmentOrder(state,id);
      if (development) return development;
      const fleet=navalOrder(state,id);
      if (fleet) return fleet;
    }
    const conquest = hasCityObjective(state);
    const book=state.exploration?.charts[this.playerId];
    const visible=book&&vision(state,this.playerId);
    const enemyCities = conquest ? ordered(state.cities).filter(city => city.ownerId !== this.playerId &&
      (!book || book.cities[city.centerHex] || visible.has(city.centerHex))) : [];
    if (conquest) for (const party of ordered(state.parties).filter(p => !p.deployment && !isExpansionParty(state, p))) for (const city of enemyCities) {
      if (validateCaptureCity(state, this.playerId, party.id, city.id).ok) return captureCity(this.playerId, state.currentTurn, party.id, city.id, id);
    }
    if (state.realms) {
      const reserved=new Set();
      const order=continentPlan(state,id,reserved);
      if (order) return order;
      if (reserved.size) {
        state={...state,parties:{...state.parties}};
        for (const pid of reserved) state.parties[pid]={...state.parties[pid],activationState:'ended'};
      }
    }
    // Capture remains first. City fire spends no garrison action and reads no RNG.
    for (const city of ordered(state.cities).filter(c => c.ownerId === this.playerId)) {
      const target = ordered(state.parties).filter(p => validateCityBombardment(state, this.playerId, city.id, p.id).ok)
        .sort((a, b) => Number(!!participatingUnits(state, b).length) - Number(!!participatingUnits(state, a).length)
          || Hex.fromKey(a.location).distance(Hex.fromKey(city.centerHex)) - Hex.fromKey(b.location).distance(Hex.fromKey(city.centerHex))
          || a.id.localeCompare(b.id))[0];
      if (target) return bombardParty(this.playerId, state.currentTurn, city.id, target.id, id);
    }
    if (state.scenarioId === 'crown') {
      const priority = crownTactics(state, this.playerId, id);
      if (priority) return priority;
    }
    for (const party of ordered(state.parties).filter(p => p.ownerId === this.playerId)) {
      if (validateRemoveCasualties(state, this.playerId, party.id).ok) return removeCasualties(this.playerId, state.currentTurn, party.id, id);
      if (party.unitIds.some(id => isActiveUnit(state.units[id]) && state.units[id].currentHp / state.units[id].maxHp <= RULESET.partyRecovery.aiRestHpRatio) && previewPartyRest(state, this.playerId, party.id).ok) return restParty(this.playerId, state.currentTurn, party.id, id);
    }
    const ability = chooseAbilityCommand(state, this.playerId, id);
    if (ability) return ability;
    const expedition = chooseExpeditionCommand(state, this.playerId, id);
    if (expedition) return expedition;
    const recruits = state.kingdoms[this.playerId].aiPolicy === 'reinforcements';
    if (recruits) {
      const command = chooseReinforcementCommand(state, this.playerId, id) ?? chooseCityExitCommand(state, this.playerId, id) ?? chooseDeploymentCommand(state, this.playerId, id);
      if (command) return command;
    }
    const parties = ordered(state.parties), enemies = parties.filter(p => p.ownerId !== this.playerId && occupiesMapTile(p) && hasActiveUnits(state, p) && (!visible||visible.has(p.location)));
    const own = parties.filter(p => !isExpansionParty(state, p) && p.ownerId === this.playerId && occupiesMapTile(p) && p.activationState === 'ready' && p.attacksRemaining > 0 && hasActiveUnits(state, p));
    for (const party of own) for (const enemy of enemies) {
      const kind = attackTypeAt(state, party, enemy);
      if (kind) return attackParty(this.playerId, state.currentTurn, party.id, enemy.id, kind, id);
    }
    if (hasCityDefense(state)) for (const party of own) for (const city of enemyCities) {
      const kind = cityAttackTypeAt(state, party, city);
      if (kind) return attackCity(this.playerId, state.currentTurn, party.id, city.id, kind, id);
    }
    if (state.frontier) for (const party of own) {
      const f=state.frontier;
      for (const tileKey of [f.castle,f.vault,...[...f.foes,...(state.exploration?.roamers??[]),...(state.exploration?.camps??[])].map(x=>x.key)]) {
        const r=forecastAssault(state,party,tileKey);
        if (!r.reason && !r.fallen) return order('AssaultFrontier',this.playerId,state.currentTurn,{partyId:party.id,tileKey,ward:false},id);
      }
    }
    if (recruits && state.scenarioId !== 'crown') {
      const command = chooseMergeCommand(state, this.playerId, id);
      if (command) return command;
    }
    for (const party of own) {
      if (holdingSite(state, party)) continue;
      if (!party.movementRemaining) continue;
      const near=conquest && firingPositions(party,state,enemyCities.map(c=>c.centerHex));
      const path = (conquest ? pathToward(state, party, key => near.has(key) && enemyCities.some(city => isCityDefended(state, city) ? cityAttackTypeAt(state, { ...party, location: key }, city) : city.centerHex === key), { preserveGoal: true }) : null) ?? approachPath(state, party, enemies);
      if (path?.length) return moveParty(this.playerId, state.currentTurn, party.id, path, id);
      if (book && !party.hasMoved && !path && !party.restOrder) {
        // Without a known military objective, favour revealing new land.
        const known=new Set(book.land);
        let best=0, route;
        for(const [key,move] of getReachablePartyPaths(state,party)) {
          const gain=Hex.range(Hex.fromKey(key),sightRadius(state,party))
            .filter(h=>state.world.tiles[h.key]&&!known.has(h.key)).length;
          if(gain>best){best=gain;route=move.path;}
        }
        if(route)return moveParty(this.playerId,state.currentTurn,party.id,route,id);
      }
    }
    if (recruits) {
      const command = chooseSupplyCommand(state, this.playerId, id);
      if (command) return command;
    }
    const research = chooseResearchCommand(state, this.playerId, id);
    return research ?? finish();
  }
}

// A single validated command is also the UI's scheduling boundary.
export function executeAiStep(state, options) {
  const command = new AIController(state.activePlayerId).nextCommand(state, options);
  return command ? { ...RuleSystem.execute(state, command), command } : { ok: false, reason: 'AIの手番ではありません', state, events: [], command: null };
}

export function runAiTurn(original, { commandLimit = AI_TURN_COMMAND_LIMIT } = {}) {
  if (!Number.isSafeInteger(commandLimit) || commandLimit < 1 || commandLimit > AI_TURN_COMMAND_LIMIT) throw new Error('AIの命令数上限が不正です');
  let state = original; const playerId = state.activePlayerId, turn = state.currentTurn, commands = [], events = [];
  while (!state.gameResult && state.phase === 'PLAYER_ACTION' && state.activePlayerId === playerId && state.currentTurn === turn && state.kingdoms[playerId]?.controllerType === 'ai') {
    const result = executeAiStep(state, { forceEnd: commands.length >= commandLimit });
    if (!result.ok) return { ...result, commands, events };
    state = result.state; commands.push(result.command); events.push(...result.events);
  }
  return { ok: true, state, commands, events };
}
