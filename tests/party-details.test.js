import test from 'node:test';
import assert from 'node:assert/strict';
import { createCrownGameState } from '../src/core/crown-scenario.js';
import { createRangedDuelGameState, createSettlementGameState, createChronicleGameState } from '../src/core/scenarios.js';
import { serializeGameState } from '../src/core/game-state.js';
import { allUnits } from '../src/core/chronicle.js';
import { createUnit } from '../src/models/unit.js';
import { partyCombatStrength } from '../src/systems/combat-system.js';
import { siteControl } from '../src/systems/crown.js';
import { summarizeParty } from '../src/ui/party-summary.js';

const report = state => summarizeParty(state, state.parties['party-1']);
const down = unit => Object.assign(unit, { currentHp: 0, hp: 0, status: 'shattered' });

test('mixed troop report groups equal distances and follows formation without advancing game state', () => {
  const state = createRangedDuelGameState(), before = serializeGameState(state);
  const view = report(state);
  assert.equal(serializeGameState(state), before);
  assert.equal(view.force, 500);
  assert.equal(view.maxRange, 3);
  assert.deepEqual([...view.troops], [['warrior', 2], ['archer', 2], ['ballista', 1]]);
  assert.deepEqual(view.members.map(m => m.unit.id), ['unit-2','unit-1','unit-3','unit-4','unit-5']);
  assert.deepEqual(view.attacks.map(a => [a.kind, a.first, a.last, a.units.length, a.strength]), [
    ['melee', 1, 1, 5, 13.6], ['ranged', 1, 2, 3, 23], ['ranged', 3, 3, 1, 25],
  ]);
  assert.equal(view.defense.strength, 14);
  assert.deepEqual(view.spells, []);
  assert.equal(view.attacks[1].wallBonus, 0);
});

test('dead members keep their slot but contribute no HP, attack, range, guard or defense', () => {
  const state = createRangedDuelGameState();
  down(state.units['unit-5']); down(state.units['unit-2']);
  const view = report(state);
  assert.deepEqual([view.force, view.maxHp, view.maxRange, view.active], [300,500,2,3]);
  assert.equal(view.members[0].guard.priority, -1);
  assert.deepEqual(view.members.map(m => m.range), [0,1,2,2,0]);
  assert.equal(view.defense.units.length, 3);
  state.parties['party-1'].unitIds.forEach(id => down(state.units[id]));
  state.parties['party-1'].status = 'defeated';
  const log = report(state);
  assert.deepEqual([log.force, log.hp, log.maxRange, log.active, log.attacks.length], [0,0,0,0,0]);
});

test('civilian and incapacitated escorts are excluded from force and attack, while civilians can defend', () => {
  const state = createSettlementGameState();
  const view = report(state);
  assert.deepEqual([view.hp,view.force,view.active,view.maxRange], [200,100,2,1]);
  assert.equal(view.defense.strength, 11.5);
  down(state.units['unit-1']);
  const civilian = report(state);
  assert.deepEqual([civilian.hp,civilian.force,civilian.defense.strength,civilian.maxRange], [100,0,5,0]);
  assert.deepEqual(civilian.attacks, []);
});

test('Crown II terrain, HP, morale, siege and cohesion factors match combat and site control', () => {
  const state = createCrownGameState(), party = state.parties['party-1'];
  party.morale = 60; party.cohesion = 80;
  state.units['unit-5'].currentHp = 40;
  state.world.tiles[party.location].terrainId = 'hills';
  const view = report(state), [close,near,far] = view.attacks;
  assert.equal(view.force, 440);
  assert.equal(siteControl(state,{key:party.location}).force[party.ownerId],view.force);
  assert.equal(view.defense.cover,4);
  assert.equal(view.defense.support,3);
  assert.equal(view.defense.strength, 14 * .9 + 4 + 3 - 3 * (1 - .6));
  assert.equal(near.highGround,1.1);
  assert.equal(close.highGround,1);
  assert.equal(near.wallBonus,.5 / 3);
  assert.equal(far.wallBonus,.5);
  assert.equal(far.readiness,.86);
  assert.ok(Math.abs(far.formation - (.06 + .41 * (.65 + .35 * .4))) < 1e-9);
  for (const band of view.attacks) for (let distance = band.first; distance <= band.last; distance++) {
    assert.equal(band.strength, partyCombatStrength(state,party,band.kind,distance));
  }
  state.world.tiles[party.location].terrainId = 'forest';
  assert.equal(report(state).defense.cover, 3);
  assert.equal(report(state).attacks[1].highGround, 1);
  state.crown.version = 1;
  assert.equal(report(state).defense.cover, undefined);
  assert.equal(report(state).attacks[1].strength, 23 * .9);
});

test('protection respects disabled status, placement, guard capacity and reaction charges', () => {
  const state = createCrownGameState(), p = state.parties['party-1'], guard = state.units['unit-2'];
  const member = () => report(state).members.find(m => m.unit === guard);
  assert.equal(member().guard.priority, 0);
  assert.equal(member().cover, .25);
  assert.equal(member().taunt, .15);
  guard.statusEffects = [{ type:'FEAR' }];
  assert.deepEqual([member().guard.priority,member().cover,member().taunt], [-1,0,0]);
  guard.statusEffects = []; guard.guardCapacityRemaining = 0;
  assert.equal(member().guard.priority, -1);
  p.guardOrders[guard.id].mode = 'intercept';
  assert.equal(member().guard.priority, 0);
  p.reactionCharges = 0;
  assert.equal(member().guard.priority, -1);
  p.reactionCharges = 1; p.formation['rear-center'] = guard.id; delete p.formation['front-left'];
  assert.equal(member().guard.priority, -1);
});

test('spell ranges require a trained, living caster with charges and no disabling condition', () => {
  const state = createCrownGameState();
  assert.deepEqual(report(state).spells.map(a=>[a.name,a.range]), [['魔弾',2],['魔力波',2]]);
  state.units['unit-3'].statusEffects = ['break'];
  state.units['unit-4'].charges['arcane-wave'] = 0;
  assert.deepEqual(report(state).spells.map(a=>a.name), ['魔弾']);
  down(state.units['unit-4']);
  assert.deepEqual(report(state).spells, []);
});

test('all chronicle troop types use their actual attack eligibility without assuming learned skills', () => {
  const state = createChronicleGameState();
  for (const [type, definition] of Object.entries(allUnits)) {
    state.units['unit-1'] = createUnit('unit-1','kingdom-1',type,state.parties['party-1'].location);
    const view = report(state);
    assert.deepEqual(view.spells, []);
    assert.equal(view.maxRange, definition.civilian ? 0 : definition.rangedStrength ? definition.range : 1, type);
  }
});
