import { fieldOrder } from './field-orders.js';
import { previewPartyAttack } from '../systems/combat-system.js';
import { previewCityAttack } from '../systems/city-siege.js';
import { validateCaptureCity } from '../systems/city-capture.js';
import { isActiveUnit, occupiesMapTile } from '../models/party.js';

function range(ids, damage) {
  const sum = field => ids.reduce((n, id) => n + damage[id][field], 0);
  return sum('min') + '〜' + sum('max');
}

export function quickOrder(state, party, key, controller) {
  if (!party || party.ownerId !== controller.playerId || party.status !== 'active') return null;
  const city = state.cities[state.world.tiles[key]?.cityId];
  const enemy = Object.values(state.parties).find(p => p.location === key && p.ownerId !== party.ownerId && occupiesMapTile(p));
  if (city && validateCaptureCity(state, party.ownerId, party.id, city.id).ok) {
    return { label: city.name, impact: '都市と領土を獲得', action: '占領する', build: () => controller.captureCity(state, party.id, city.id) };
  }
  if (state.unified?.orders) {
    const order=fieldOrder(state,party,key,controller);
    return order?.ok?order:null;
  }
  for (const type of ['ranged', 'melee']) {
    const kind = type === 'ranged' ? '遠隔' : '近接';
    if (enemy) {
      const hit = previewPartyAttack(state, party.id, enemy.id, type);
      if (!hit.ok) continue;
      const counter = hit.counter === 'none' ? '反撃なし' : '反撃 ' + range(party.unitIds, hit.damage);
      return { label: kind + '攻撃', impact: '与ダメージ ' + range(enemy.unitIds, hit.damage) + '　' + counter,
        action: '攻撃する', build: () => controller.attackParty(state, party.id, enemy.id, type) };
    }
    if (city && city.ownerId !== party.ownerId) {
      const hit = previewCityAttack(state, party.ownerId, party.id, city.id, type);
      if (!hit.ok) continue;
      const loss = field => hit.cityDamage[field] + hit.wallDamage[field];
      return { label: city.name + '・' + kind + '攻城', impact: '城防 ' + loss('min') + '〜' + loss('max') + (hit.counter === 'none' ? '　反撃なし' : '　反撃 ' + range(party.unitIds, hit.damage)),
        action: '攻城する', build: () => controller.attackCity(state, party.id, city.id, type) };
    }
  }
  return null;
}

export function recruitsAt(state, playerId, location) {
  if (Object.values(state.parties).some(p => p.location === location && occupiesMapTile(p))) return [];
  return Object.values(state.units).filter(u => !u.partyId && isActiveUnit(u) && u.location === location && u.ownerId === playerId).slice(0,5).map(u => u.id);
}
