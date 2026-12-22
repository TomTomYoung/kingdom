import { controlZones, controlledStep } from './field-terrain.js';
import { researched } from './maritime.js';
import { vesselOf } from '../core/naval-data.js';
import { hasWonder } from './realm-catalog.js';
import { SearchQueue } from '../world/search.js';
import { frontierEntryError } from './frontier.js';
import { vegetation, relief } from '../world/land.js';
import { cityEntryError } from '../models/city-defense.js';
import { Hex } from '../world/hex.js';
import { hasActiveUnits, occupiesMapTile } from '../models/party.js';

const TERRAIN_MOVE_COST = Object.freeze({ plains: 1, grassland: 1, forest: 2, hills: 2, arcane: 1 });
export function terrainMovementCost(tile) {
  if (tile?.water) return tile.water==='bridge' ? 1 : tile.water==='ford' ? 2 : null;
  if (tile?.land) {
    if (['snow','desert'].includes(tile.land.climate)) return 2;
    const v = vegetation[tile.land.vegetation];
    return relief[tile.land.relief].high || v.forest || v.slow ? 2 : 1;
  }
  const id = typeof tile === 'string' ? tile : tile.terrainId;
  return id === 'void' ? null : TERRAIN_MOVE_COST[id] ?? 1;
}

// Costs belong to an edge: a multi-turn search can embark, sail and
// land without mutating the party or granting a second movement budget.
export function marchCost(state,party,tile,from=party.location) {
  if (!tile) return null;
  if (vesselOf(state,party)) return tile.water==='sea'?1:null;
  if (tile.water==='river' || tile.terrainId==='void'&&tile.water!=='sea') return null;
  const origin=state.world.tiles[from];
  if (tile.water==='sea') {
    if (!researched(state,party.ownerId,'測量と造船')) return null;
    return origin?.water==='sea'?1:origin?.land?2:null;
  }
  if (origin?.water==='sea') return tile.land?2:null;
  if (tile?.ownerId && state.realms?.version===2) {
    if (tile.ownerId===party.ownerId && hasWonder(state,tile.ownerId,'roads')) return 1;
    if (tile.ownerId!==party.ownerId && hasWonder(state,tile.ownerId,'rampart')) return 2;
  }
  if (state.unified?.orders && origin?.ownerId===party.ownerId && tile.ownerId===party.ownerId &&
      researched(state,party.ownerId,'道路網')) return 1;
  return terrainMovementCost(tile);
}
export function validatePartyPath(state, party, path) {
  return checkPath(state,party,path,party && controlZones(state,party));
}
function checkPath(state,party,path,zones) {
  if (!occupiesMapTile(party) || party.activationState === 'ended' || !hasActiveUnits(state, party)) return { ok: false, reason: '移動可能なPartyではありません' };
  if (!Array.isArray(path) || path.length === 0) return { ok: false, reason: '移動経路が必要です' };
  let previous = Hex.fromKey(party.location); let cost = 0;
  for (const key of path) {
    const next = typeof key === 'string' && Object.hasOwn(state.world.tiles, key) && state.world.tiles[key];
    if (next?.water==='river') return {ok:false,reason:'川は浅瀬から渡ってください'};
    const step=marchCost(state,party,next,previous.key);
    if (step===null) return {ok:false,reason:vesselOf(state,party)?'軍艦は海域だけを移動できます':
      next?.water==='sea'?'「測量と造船」の習得後に海岸から乗船してください':'進入できないタイルです'};
    if (previous.distance(Hex.fromKey(key)) !== 1) return { ok: false, reason: '移動経路が連続していません' };
    if (Object.values(state.parties).some((other) => other.id !== party.id && occupiesMapTile(other) && other.location === key)) return { ok: false, reason: '他のPartyが占有しています' };
    const entryError = frontierEntryError(state,party,key,previous.key) || cityEntryError(state, party.ownerId, key); if (entryError) return { ok: false, reason: entryError };
    cost += step;
    if (controlledStep(state,zones,previous.key,key)) cost=Math.max(cost,party.movementRemaining);
    if (cost>party.movementRemaining) return {ok:false,reason:'移動力が不足しています'};
    previous = Hex.fromKey(key);
  }
  return { ok: true, cost, destination: path.at(-1) };
}

// Dijkstra within this turn's budget. Legality remains in validatePartyPath;
// the UI never teleports units or changes movement costs itself.
export function getReachablePartyPaths(state, party) {
  const paths = new Map();
  if (!party || !occupiesMapTile(party) || party.activationState === 'ended' || !hasActiveUnits(state, party)) return paths;
  const zones=controlZones(state,party);
  const queue = [{ key: party.location, cost: 0, path: [] }], visited = new Set();
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost || a.key.localeCompare(b.key));
    const current = queue.shift();
    if (visited.has(current.key)) continue;
    visited.add(current.key);
    for (let direction = 0; direction < 6; direction++) {
      const key = Hex.fromKey(current.key).neighbor(direction).key;
      if (key === party.location || visited.has(key)) continue;
      const path = [...current.path, key], movement = checkPath(state, party, path, zones);
      if (!movement.ok || (paths.has(key) && paths.get(key).cost <= movement.cost)) continue;
      paths.set(key, { path, cost: movement.cost });
      queue.push({ key, path, cost: movement.cost });
    }
  }
  return paths;
}

// Earliest arrival over several turns. For a given tile an earlier turn,
// or more unspent movement in the same turn, dominates every later arrival.
// Occupancy is a snapshot. The caller must execute only this turn's prefix.
export function planMarch(state, party, destination, { adjacent = false } = {}) {
  if (!party || !occupiesMapTile(party) || party.activationState !== 'ready'
    || !hasActiveUnits(state,party) || !party.movementRemaining || destination === party.location
    || !Object.hasOwn(state.world.tiles,destination)) return null;
  const blocked = new Set(Object.values(state.parties).filter(p => p.id !== party.id && occupiesMapTile(p)).map(p => p.location));
  const zones=controlZones(state,party);
  const target=Hex.fromKey(destination);
  if (!adjacent) {
    const tile=state.world.tiles[destination];
    if (blocked.has(destination) || cityEntryError(state,party.ownerId,destination)) return null;
    if (vesselOf(state,party)) {
      if (tile.water!=='sea') return null;
    } else if (tile.terrainId==='void' && !(tile.water==='sea' && researched(state,party.ownerId,'測量と造船'))) return null;
  }
  const first = { key:party.location, turn:1, left:party.movementRemaining, previous:null };
  const best = new Map([[first.key, first]]);
  const compare = (a,b)=>a.turn-b.turn || b.left-a.left;
  const open = new SearchQueue(compare);
  open.push(first);
  while (open.length) {
    const current = open.pop();
    if (best.get(current.key) !== current) continue;
    if (adjacent ? target.distance(Hex.fromKey(current.key))===1 : current.key === destination) {
      const steps = [];
      for (let step=current; step.previous; step=step.previous) steps.push({key:step.key,turn:step.turn});
      steps.reverse();
      const prefix = steps.filter(step => step.turn === 1).map(step=>step.key);
      if (prefix.length && !validatePartyPath(state,party,prefix).ok) return null;
      return { steps, prefix, turns:current.turn };
    }
    const hex = Hex.fromKey(current.key);
    for (let d=0; d<6; d++) {
      const key=hex.neighbor(d).key, tile=state.world.tiles[key];
      if (!tile || blocked.has(key) || frontierEntryError(state,party,key,current.key) || cityEntryError(state,party.ownerId,key)) continue;
      const cost=marchCost(state,party,tile,current.key);
      if (cost === null || cost > party.movementMaximum) continue;
      const wait = current.left < cost;
      const next = { key, turn:current.turn + Number(wait), left:controlledStep(state,zones,current.key,key) ? 0 : (wait ? party.movementMaximum : current.left) - cost, previous:current };
      if (best.has(key) && compare(best.get(key),next)<=0) continue;
      best.set(key,next); open.push(next);
    }
  }
  return null;
}
