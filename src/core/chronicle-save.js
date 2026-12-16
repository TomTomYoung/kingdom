// A long campaign can contain thousands of copies of an unchanged tile or
// building yield. Intern only these rows for browser storage. The canonical
// GameState, replay format and event history remain unchanged.
export function packChronicle(state) {
  if (!state.chronicle || state.eventLog.length < 256) return state;
  const rows = [], index = new Map();
  function intern(row) {
    const key = JSON.stringify(row);
    if (!index.has(key)) {
      index.set(key,rows.length);
      rows.push(row);
    }
    return index.get(key);
  }
  const eventLog = state.eventLog.map(event => {
    if (event.type !== 'YieldCollected') return event;
    const b = event.breakdown;
    return { ...event, breakdown:{ ...b, tiles:b.tiles.map(intern), buildings:b.buildings.map(intern) } };
  });
  return { ...state, eventLog, chronicleYieldRows:rows };
}

export function expandChronicle(state) {
  if (!state.chronicle || !Object.hasOwn(state,'chronicleYieldRows')) return;
  const rows = state.chronicleYieldRows;
  const invalid = () => { throw new Error('年代記の産出記録を読み取れません'); };
  if (!Array.isArray(rows) || !Array.isArray(state.eventLog)) invalid();
  function expand(i) {
    if (!Number.isSafeInteger(i) || i<0 || i>=rows.length || !rows[i]?.yields) invalid();
    return structuredClone(rows[i]);
  }
  for (const event of state.eventLog) {
    if (event?.type !== 'YieldCollected') continue;
    const b = event.breakdown;
    if (!Array.isArray(b?.tiles) || !Array.isArray(b?.buildings)) invalid();
    b.tiles=b.tiles.map(expand);
    b.buildings=b.buildings.map(expand);
  }
  delete state.chronicleYieldRows;
}
