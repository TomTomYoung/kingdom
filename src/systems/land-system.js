import { generateLand } from '../world/land.js';
import { calculateCityYields } from './yield-system.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { districtAt, ruin } from '../core/chronicle.js';
import { SITES } from './crown.js';

// Only called at scenario setup, before the first command. Loading a save
// must not regenerate any part of the world or collect additional resources.
export function enableLand(state) {
  if (state.commandLog.length || state.world.landVersion) throw new Error('地図は新規開始時にのみ設定できます');
  generateLand(state,state.chronicle ? ruin : null,state.crown ? SITES.map(s=>s.key) : []);
  for (const city of Object.values(state.cities)) calculateCityYields(state,city);
  for (const k of Object.values(state.kingdoms)) {
    if(!state.faith)k.progress.religion = 0;
    updateDerivedCapabilities(k,state);
  }
  return state;
}

export function setWorkPriority(state,city,{tileKey,priority},events) {
  if (!state.world.landVersion || !city) return '三層地図の都市が必要です';
  const tile = state.world.tiles[tileKey];
  if (!tile?.land || tile.territoryCityId!==city.id || tile.ownerId!==city.ownerId || districtAt(state,tileKey))
    return 'この都市の作業可能な領土を指定してください';
  const fixed = city.priorityTiles ?? [];
  if (fixed.includes(tileKey)===priority) return 'この作業指定は設定済みです';
  if (priority && fixed.length>=city.population) return '人口の上限です。別の作業指定を解除してください';
  city.priorityTiles = priority ? [...fixed,tileKey] : fixed.filter(k=>k!==tileKey);
  events.push({ type:'WorkPriorityChanged',cityId:city.id,tileKey,priority });
}
