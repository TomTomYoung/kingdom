import { landYields, hasLand } from '../world/land.js';
import { allItems, isChronicle, districtAt, neighbors } from '../core/chronicle.js';
import { getCityTerritoryTiles } from './city-territory.js';
const YIELDS = ['food', 'production', 'gold', 'science', 'mana', 'religion', 'culture'];
export const emptyYields = () => Object.fromEntries(YIELDS.map((key) => [key, 0]));

export function assignWorkedTiles(state, city) {
  const fixed = new Set(city.priorityTiles);
  const owned = getCityTerritoryTiles(state, city)
    .filter(tile => tile.terrainId !== 'void' && !districtAt(state,tile.key))
    .sort((a, b) => {
      const priority = Number(fixed.has(b.key)) - Number(fixed.has(a.key));
      if (priority) return priority;
      const ay = landYields(a), by = landYields(b);
      const score = (y) => y.food * 3 + y.production * 2 + y.gold + y.science + y.mana + y.religion + y.culture;
      return score(by) - score(ay) || a.key.localeCompare(b.key);
    });
  city.workedTiles = owned.slice(0, city.population).map((tile) => tile.key);
}

// A freshly bought library or a new worker affects the very next collection.
// The historical assignment and previous settlement in the save stay intact.
export function forecastCity(state, city) {
  if (!city || (!state?.crown && !isChronicle(state) && !state?.world?.landVersion)) return city;
  const copy = { ...city };
  calculateCityYields(state, copy);
  return copy;
}

export function adjacency(state, id, key) {
  const around = neighbors(state,key), has = name => around.some(t=>districtAt(state,t.key)===name && state.cities[t.territoryCityId]?.buildings.includes(name));
  const land = terrain => around.some(t=>hasLand(t,terrain) && !districtAt(state,t.key));
  if (id==='学術区') return { science: Number(land('hills')) + 2*Number(has('魔法区')) };
  if (id==='魔法区' && land('arcane')) return { mana:3 };
  if (id==='商業区') return { gold:4*Number(has('港湾区')) + 3*Number(has('冒険者街')) };
  if (id==='精霊区' && land('forest')) return { food:1,mana:1 };
  return {};
}

function buildingYields(state,city,id) {
  const yields = id === 'monument' ? { ...emptyYields(), culture: 2 } : { ...emptyYields(), ...allItems[id].yields };
  const key=state.chronicle?.sites[city.id]?.[id];
  if (key) for (const [stat,bonus] of Object.entries(adjacency(state,id,key))) yields[stat]+=bonus;
  return yields;
}

// Yield of one worked tile, or the district replacing it. City-wide income
// and policy modifiers have no tile of their own.
export function tileYields(state,tile,district=districtAt(state,tile.key)) {
  if (!district) return landYields(tile);
  const city=state.cities[tile.territoryCityId];
  return city.buildings.includes(district) ? buildingYields(state,city,district) : emptyYields();
}

export function calculateCityYields(state, city) {
  assignWorkedTiles(state, city);
  const total = emptyYields();
  const tiles = city.workedTiles.map((key) => {
    const tile = state.world.tiles[key]; const yields = { ...landYields(tile) };
    YIELDS.forEach((name) => { total[name] += yields[name]; });
    return { tileKey: key, terrainId: tile.terrainId, yields };
  });
  const buildings = city.buildings.map((buildingId) => {
    const yields=buildingYields(state,city,buildingId);
    YIELDS.forEach((name) => { total[name] += yields[name]; });
    return { buildingId, yields };
  });
  total.food += 2; total.production += 1; total.gold += 2; total.science += 1; total.culture += 1;
  const modifiers = {};
  YIELDS.forEach((name) => {
    const before = total[name];
    total[name] = Math.max(0, before + (city.yieldModifiers?.[name] ?? 0));
    if (Object.hasOwn(city.yieldModifiers ?? {}, name)) modifiers[name] = total[name] - before;
  });
  const center = { food: 2, production: 1, gold: 2, science: 1, culture: 1 };
  city.yieldSummary = total;
  city.lastYieldBreakdown = { tiles, buildings, center, modifiers, total: { ...total } };
  return city.lastYieldBreakdown;
}
