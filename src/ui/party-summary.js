import { ABILITIES, abilityAvailable } from '../core/abilities.js';
import { hasCityDefense } from '../models/city-defense.js';
import { rangedWallBonus } from '../systems/city-siege.js';
import { FORMATION_SLOTS } from '../models/party.js';
import { directHitContext } from '../systems/combat-attacks.js';
import { partyCombatProfile } from '../systems/combat-system.js';
import { partyForce } from '../systems/crown.js';
import { availableGuards, exposedUnits, isProtectionDisabled } from '../systems/damage-grid.js';

const total = (units, key) => units.reduce((sum, unit) => sum + unit[key], 0);

// One row per distinct set of participants. An archer contributes at 1–2,
// while a ballista may be the only participant at distance 3.
function attackBands(state, party) {
  const melee = partyCombatProfile(state, party);
  if (!melee.units.length && !state.unified?.orders) return [];
  const bands = melee.units.length?[{ kind: 'melee', first: 1, last: 1, ...melee }]:[];
  const ranged = partyCombatProfile(state, party, 'ranged');
  const limits = new Set(ranged.units.map(unit => Math.floor(unit.range)));
  let first = 1;
  for (const last of [...limits].sort((a, b) => a - b)) {
    const profile = first === 1 ? ranged : partyCombatProfile(state, party, 'ranged', first);
    const wallBonus = hasCityDefense(state) ? rangedWallBonus(profile.units) : 0;
    bands.push({ kind: 'ranged', first, last, wallBonus, ...profile });
    first = last + 1;
  }
  if (state.unified?.orders) {
    const magic=partyCombatProfile(state,party,'magic').units;
    let start=1;
    for (const end of [...new Set(magic.map(u=>u.range))].sort((a,b)=>a-b)) {
      bands.push({kind:'magic',first:start,last:end,...partyCombatProfile(state,party,'magic',start)});
      start=end+1;
    }
  }
  return bands;
}

function guardDuty(state, party, unit) {
  const order = party.guardOrders?.[unit.id];
  if (!order) return null;
  const target = state.units[order.targetUnitId];
  const priority = availableGuards(state, party, target).findIndex(([id]) => unit.id === id);
  return { target, priority, mode: order.mode };
}

// These are learned ranges, independent of the current target and mana.
// Spell strength alone does not teach a chronicle troop an attack spell.
function spellRanges(state, units) {
  return Object.values(ABILITIES).filter(ability => ability.effect === 'magic-damage'
    && abilityAvailable(state, ability.id)
    && units.some(unit => !isProtectionDisabled(unit) && unit.magicStrength > 0
      && ability.unitTypes.includes(unit.typeId) && unit.abilityStates?.[ability.id]
      && unit.charges?.[ability.id] >= ability.chargeCost));
}

export function summarizeParty(state, party) {
  const defense = partyCombatProfile(state, party, 'defense');
  const attacks = attackBands(state, party);
  const soldiers = attacks[0]?.units ?? [];
  const ranged = attacks.find(band => band.kind === 'ranged')?.units ?? [];
  const exposed = exposedUnits(state, party).map(entry => entry.unit);
  const covers = new Set(defense.units.map(unit => directHitContext(state, party, unit, 1).cover));
  const members = FORMATION_SLOTS.filter(slot => party.formation[slot]).map(slot => {
    const unit = state.units[party.formation[slot]];
    const range = ranged.includes(unit) ? Math.floor(unit.range) : soldiers.includes(unit) ? 1 : 0;
    return { unit, slot, range, guard: guardDuty(state, party, unit),
      taunt: exposed.includes(unit) && !isProtectionDisabled(unit) ? unit.tauntStrength : 0,
      cover: covers.has(unit) ? unit.coverPower : 0 };
  });
  const troops = new Map();
  for (const { unit } of members) troops.set(unit.typeId, (troops.get(unit.typeId) ?? 0) + 1);
  return {
    members, troops, attacks, defense, spells: spellRanges(state, defense.units),
    force: partyForce(state, party), hp: total(defense.units, 'currentHp'),
    maxHp: total(members.map(member => member.unit), 'maxHp'),
    maxRange: Math.max(0,...attacks.map(b=>b.last)),
    active: defense.units.length,
  };
}
