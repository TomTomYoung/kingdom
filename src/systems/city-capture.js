import { evacuateRecruits } from './deployment.js';
import { developmentOf } from '../core/chronicle.js';
import { changeTile } from '../world/snapshot.js';
import { hasCityBombardment, hasCityRetaliation, hasCityDefense, isCityDefended } from '../models/city-defense.js';
import { RULESET } from '../core/ruleset.js';
import { occupiesMapTile } from '../models/party.js';
import { participatingUnits } from './combat-attacks.js';
import { emptyYields } from './yield-system.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';

export const hasCityObjective = state => state.scenarioObjective?.type === 'control-cities';
const reject = reason => ({ ok: false, reason });

export function validateCaptureCity(state, playerId, partyId, cityId) {
  if (!hasCityObjective(state)) return reject('都市占領は都市争奪戦で行えます');
  if (state.gameResult || state.phase !== 'PLAYER_ACTION' || state.activePlayerId !== playerId) return reject('現在は占領を実行できません');
  const city = Object.hasOwn(state.cities, cityId) && state.cities[cityId];
  const party = Object.hasOwn(state.parties, partyId) && state.parties[partyId];
  if (!city || city.ownerId === playerId) return reject('敵国の都市を選択してください');
  if (!party || party.ownerId !== playerId || !occupiesMapTile(party) || !participatingUnits(state, party).length) return reject('生存する軍事Unitを含む自国部隊が必要です');
  if (party.activationState !== 'ready' || party.attacksRemaining < 1) return reject('占領には未終了の行動と攻撃回数1が必要です');
  if (isCityDefended(state, city)) return reject('都市占領には城壁と都市耐久を0にする必要があります');
  if (party.location !== city.centerHex) return reject('敵都市の中心へ部隊を移動してください');
  if (Object.values(state.parties).some(other => other.id !== party.id && occupiesMapTile(other) && other.location === city.centerHex)) return reject('都市中心を他の活動部隊が占有しています');
  return { ok: true };
}

export function resolveCaptureCity(state, playerId, partyId, cityId, events) {
  const validity = validateCaptureCity(state, playerId, partyId, cityId); if (!validity.ok) return validity;
  const city = state.cities[cityId], party = state.parties[partyId], previousOwnerId = city.ownerId;
  evacuateRecruits(state,city);
  state.kingdoms[previousOwnerId].cityIds = state.kingdoms[previousOwnerId].cityIds.filter(id => id !== cityId);
  state.kingdoms[playerId].cityIds.push(cityId); city.ownerId = playerId;
  if (hasCityDefense(state)) city.defense = { hp: RULESET.cityDefense.capturedHp, wallHp: 0, lastDamagedTurn: state.currentTurn };
  if (hasCityRetaliation(state)) city.defense.counterattacksRemaining = 0;
  if (hasCityBombardment(state)) city.defense.bombardmentsRemaining = 0;
  if (state.unified) {
    const source=developmentOf(state,previousOwnerId), target=developmentOf(state,playerId);
    if (source.sites[cityId]) {
      target.sites[cityId]=Object.fromEntries(Object.entries(source.sites[cityId]).filter(([id])=>city.buildings.includes(id)));
      delete source.sites[cityId];
    }
  }
  const territoryKeys = [];
  for (const tile of Object.values(state.world.tiles)) if (tile.territoryCityId === cityId) { changeTile(state.world,tile,{ownerId:playerId}); territoryKeys.push(tile.key); }
  // Capturing neither collects income nor refunds/reuses the old owner's orders.
  city.production = { currentItemId: null, queue: [], progressByItem: {} };
  if (state.realms?.version===2) state.realms.unrest[cityId]=0;
  if (state.realms?.projects[cityId]) {
    events.push({type:'WonderCancelled',kingdomId:previousOwnerId,cityId,wonderId:state.realms.projects[cityId].id});
    delete state.realms.projects[cityId];
  }
  delete city.priorityTiles;
  delete city.developmentPolicy;
  city.workedTiles = []; city.yieldSummary = emptyYields();
  city.lastYieldBreakdown = { tiles: [], buildings: [], center: {}, modifiers: {}, total: emptyYields() };
  party.movementRemaining = 0; party.attacksRemaining = 0; party.reactionCharges = 0; party.activationState = 'ended'; party.hasAttacked = true;
  const fallen=state.kingdoms[previousOwnerId];
  if (state.scenarioId==='continent' && !fallen.cityIds.length) {
    if (state.unified) delete developmentOf(state,previousOwnerId).dungeon;
    // Historical records remain addressable. A defeated army cannot block a
    // road, found a replacement capital or take reactions in another turn.
    for (const id of fallen.unitIds) {
      const unit=state.units[id];
      unit.hp=unit.currentHp=unit.guardCapacityRemaining=0;
      unit.status=unit.scaleClass==='individual'?'downed':'shattered';
    }
    for (const p of Object.values(state.parties)) if (p.ownerId===previousOwnerId) {
      delete p.restOrder; delete p.deployment;
      p.status='defeated';
      p.activationState='ended';
      p.movementRemaining=p.attacksRemaining=p.reactionCharges=0;
    }
    events.push({type:'KingdomEliminated',kingdomId:previousOwnerId,by:playerId});
  }
  for (const owner of [previousOwnerId, playerId]) updateDerivedCapabilities(state.kingdoms[owner], state);
  events.push({ type: 'CityCaptured', cityId, partyId, previousOwnerId, ownerId: playerId, territoryKeys });
  return { ok: true };
}
