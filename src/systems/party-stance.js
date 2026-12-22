import { hasActiveUnits, isActiveUnit, occupiesMapTile } from '../models/party.js';

export const stanceNames = Object.freeze({
  wait: '待機', fortify: '防御', heal: '回復するまで防御', wake: '解除',
});

const wounded = (s, p) => p.unitIds.map(id => s.units[id]).filter(u => isActiveUnit(u) && u.currentHp < u.maxHp);

export function fortification(s, p) {
  if (!p?.stance || p.stance.mode === 'wait') return 0;
  return s.currentTurn > p.stance.since ? 6 : 3;
}

export function recoveryRate(s, p) {
  const tile = s.world.tiles[p.location];
  if (s.cities[tile.cityId]?.ownerId === p.ownerId) return 20;
  if (tile.ownerId === p.ownerId) return 15;
  return tile.ownerId == null ? 10 : 5;
}

export function stanceError(s, playerId, p, mode) {
  if (!s.unified || !Object.hasOwn(stanceNames, mode)) return '不明な部隊指示です';
  if (s.gameResult || s.phase !== 'PLAYER_ACTION' || playerId !== s.activePlayerId) return '現在の手番ではありません';
  if (!occupiesMapTile(p) || p.ownerId !== playerId || !hasActiveUnits(s,p)) return '自国の地図上の部隊を選択してください';
  if (mode === 'wake') return p.stance ? null : '解除する指示がありません';
  if (p.stance || p.restOrder || p.activationState !== 'ready' || p.hasAttacked || p.movementRemaining < 1)
    return '行動できる部隊を選択してください';
  if (mode === 'heal' && !wounded(s,p).length) return '生存者は全員HPが満タンです';
  return null;
}

// Reserve only the budget left at the time of the order. Waking never
// refunds movement, attacks, guard capacity or any other spent resource.
export function holdPosition(p) {
  p.stance.move = p.movementRemaining;
  p.stance.attacks = p.attacksRemaining;
  p.activationState = 'ended';
  p.movementRemaining = p.attacksRemaining = 0;
}

function release(p, reason, events) {
  const { mode, move, attacks } = p.stance;
  delete p.stance;
  if (occupiesMapTile(p)) {
    p.activationState = 'ready';
    p.movementRemaining = Math.min(move, p.movementMaximum);
    p.attacksRemaining = Math.min(attacks, p.attacksMaximum);
  }
  events.push({type:'PartyStanceEnded', partyId:p.id, mode, reason});
}

export function setPartyStance(s, playerId, {partyId, mode}, events) {
  const p = s.parties[partyId];
  const reason = stanceError(s, playerId, p, mode);
  if (reason) return reason;
  if (mode === 'wake') release(p, 'manual', events);
  else {
    p.stance = {mode, since:s.currentTurn};
    holdPosition(p);
    events.push({type:'PartyStanceStarted', partyId, mode});
  }
  return null;
}

// Healing items, changes of leadership and casualties can finish an order
// outside settlement. A defeated party never regains an activation.
export function reconcileStance(s, p, events) {
  if (!p.stance) return;
  if (!occupiesMapTile(p)) release(p, 'removed', events);
  else if (p.stance.mode === 'heal' && !wounded(s,p).length) release(p, 'healed', events);
}

export function settleStance(s, p, events) {
  if (!p.stance || p.stance.since >= s.currentTurn) return;
  if (p.stance.mode === 'wait') return release(p, 'nextTurn', events);
  if (!p.hasMoved && !p.hasAttacked && occupiesMapTile(p)) {
    const rate = recoveryRate(s,p);
    const recovery = wounded(s,p).map(u => {
      const hp = Math.min(rate, u.maxHp - u.currentHp);
      u.currentHp += hp;
      u.hp = u.currentHp;
      return {unitId:u.id, hp, remainingHp:u.currentHp};
    });
    if (recovery.length) events.push({type:'PartyStanceRecovery', partyId:p.id, recovery});
  }
  reconcileStance(s,p,events);
}
