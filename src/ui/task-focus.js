// Keep the next action, its Skip button and map focus in the same order.
// The rules already exclude inaccessible entities and flag skipped actions.
const priority = { party: 0, unit: 0, production: 1, bombardment: 1 };
export const isMapTask = task => !!task && Object.hasOwn(priority, task.kind);

export function orderedPending(tasks) {
  return tasks.filter(t => !t.skipped).sort((a, b) => (priority[a.kind] ?? 2) - (priority[b.kind] ?? 2));
}

export function mapSelection(state, task) {
  if (!isMapTask(task)) return null;
  const id = task.entityId;
  if (task.kind === 'party') {
    const party = state.parties[id];
    return { kind: 'party', partyId: id, unitId: party.leaderUnitId, key: party.location };
  }
  if (task.kind === 'unit') return { kind: 'unit', unitId: id, key: state.units[id].location };
  return { kind: 'city', cityId: id, key: state.cities[id].centerHex };
}

export function followAction(before, after, command) {
  if (!isMapTask(after[0])) return false;
  const { type, payload } = command;
  if (type === 'SetPartyStance') return payload.mode !== 'wake';
  if (type === 'SkipTurnAction' || type === 'ResumeTurnAction') return true;
  // Nearby units can lose an option when someone else moves. Only advance
  // when the acting entity has finished its own decision.
  const actor = payload.attackerPartyId ?? payload.partyId;
  if (actor) return before.some(t => t.kind === 'party' && t.entityId === actor)
    && !after.some(t => t.kind === 'party' && t.entityId === actor);
  if (payload.cityId) return before.some(t => t.entityId === payload.cityId && isMapTask(t)
    && !after.some(next => next.id === t.id));
  return false;
}

// A manually chosen unit is also the subject of the HUD's Skip button.
// Do not rearrange the list used for cycling between units.
export function currentAction(pending, selectedId) {
  const first = pending[0];
  if (!isMapTask(first)) return first;
  return pending.find(t => t.entityId === selectedId && priority[t.kind] === priority[first.kind]) ?? first;
}
