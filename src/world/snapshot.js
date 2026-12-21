// Commands treat terrain and past records as read-only. A failed command
// discards its draft. Copy the tile dictionary only on its first land change.
const drafts = new WeakMap();
export function commandDraft(original) {
  // The pre-survey checkpoint is a large immutable JSON string. Keep a new
  // wrapper but avoid cloning hundreds of kilobytes per army order.
  const origin=original.unified?.origin;
  const source=origin?{...original,unified:{...original.unified,origin:null}}:original;
  const state=structuredClone({...source,world:null,commandLog:null,eventLog:null});
  if (origin) state.unified.origin={...origin};
  state.commandLog=original.commandLog.slice();
  state.eventLog=original.eventLog.slice();
  state.world={...original.world};
  drafts.set(state.world,false);
  return state;
}

export function changeTile(world,tile,changes) {
  // Setup and migration helpers also operate on standalone mutable maps.
  if (!drafts.has(world)) return Object.assign(tile,changes);
  if (!drafts.get(world)) {
    world.tiles={...world.tiles};
    drafts.set(world,true);
  }
  indexes.delete(world.tiles);
  const updated={...tile,...changes};
  world.tiles[tile.key]=updated;
  return updated;
}

// The index is derived, never serialized. Bypass mutable setup maps and
// rebuild after a worker transfer, restore, purchase, founding or conquest.
const indexes=new WeakMap();
export function territoryIndex(world) {
  if (world.radius<=10 || !drafts.has(world)) return null;
  let index=indexes.get(world.tiles);
  if (!index) {
    index={counts:new Map(),cities:new Map()};
    for (const tile of Object.values(world.tiles)) {
      if (tile.ownerId===null) continue;
      const owner=tile.ownerId, city=tile.territoryCityId;
      index.counts.set(owner,(index.counts.get(owner)??0)+1);
      if (!index.cities.has(city)) index.cities.set(city,[]);
      index.cities.get(city).push(tile);
    }
    indexes.set(world.tiles,index);
  }
  return index;
}
