import { displayIncome, hall } from '../systems/items.js';
import { faithBuildings, faithIncome } from '../systems/faith.js';
import { fallsProduction } from './realm-effects.js';
import { developmentContext, planWorkers, policyFor } from './city-development.js';
import { landYields, hasLand } from '../world/land.js';
import { allItems, developmentOf, isChronicle, districtAt, neighbors, startDistrict } from '../core/chronicle.js';
import { getCityTerritoryTiles } from './city-territory.js';
const YIELDS = ['food', 'production', 'gold', 'science', 'mana', 'religion', 'culture'];
export const emptyYields = () => Object.fromEntries(YIELDS.map((key) => [key, 0]));

const center = { food: 2, production: 1, gold: 2, science: 1, culture: 1 };

function fixedIncome(state, city) {
  const base = { ...emptyYields(), ...center };
  for(const [k,v] of Object.entries(displayIncome(state,city,hall)))base[k]+=v;
  const buildings = city.buildings.map(buildingId => {
    const yields = buildingYields(state, city, buildingId);
    for (const stat of YIELDS) base[stat] += yields[stat];
    return { buildingId, yields };
  });
  return { base, buildings };
}

export function assignWorkedTiles(state, city, base = fixedIncome(state, city).base, context) {
  const candidates = getCityTerritoryTiles(state, city)
    .filter(tile => tile.terrainId !== 'void' && !districtAt(state, tile.key))
    .map(tile => ({ key: tile.key, yields: landYields(tile) }));
  let goals;
  if (policyFor(city) !== 'balanced') {
    const item = allItems[city.production.currentItemId];
    goals = { ...(context ?? developmentContext(state, state.kingdoms[city.ownerId])), item,
      itemYields: item?.category === 'building' ? buildingYields(state, city, item.itemId) : null };
  }
  const plan = planWorkers(city, candidates, base, goals);
  city.workedTiles = plan.map(entry => entry.key);
  return plan;
}

// A freshly bought library or a new worker affects the very next collection.
// The historical assignment and previous settlement in the save stay intact.
export function forecastCity(state, city) {
  if (!city || (!state?.crown && !isChronicle(state) && !state?.world?.landVersion)) return city;
  const copy = { ...city };
  copy.workPlan = computeYields(state, copy);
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

export function buildingYields(state,city,id,{exhibits=true}={}) {
  const yields = id === 'monument' ? { ...emptyYields(), culture: 2 } : { ...emptyYields(), ...allItems[id].yields };
  if (exhibits) for(const [k,v] of Object.entries(displayIncome(state,city,id)))yields[k]+=v;
  if(state.faith&&faithBuildings.includes(id))yields.religion+=1;
  const key=developmentOf(state,city.ownerId)?.sites[city.id]?.[id];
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

function computeYields(state, city, context) {
  const { base: total, buildings } = fixedIncome(state, city);
  const plan = assignWorkedTiles(state, city, total, context);
  const tiles = city.workedTiles.map((key) => {
    const tile = state.world.tiles[key], yields = { ...landYields(tile) };
    for (const stat of YIELDS) total[stat] += yields[stat];
    return { tileKey: key, terrainId: tile.terrainId, yields };
  });
  const modifiers = displayIncome(state,city,hall);
  YIELDS.forEach((name) => {
    const before = total[name];
    total[name] = Math.max(0, before + (city.yieldModifiers?.[name] ?? 0));
    if (Object.hasOwn(city.yieldModifiers ?? {}, name)) modifiers[name] = (modifiers[name]??0)+total[name] - before;
  });
  for(const [key,value] of Object.entries(faithIncome(state,city))){
    const delta=Math.max(-total[key],value);
    total[key]+=delta;
    modifiers[key]=(modifiers[key]??0)+delta;
  }
  const falls=fallsProduction(state,city);
  if (falls) {total.production+=falls;modifiers.production=(modifiers.production??0)+falls;}
  city.yieldSummary = total;
  city.lastYieldBreakdown = { tiles, buildings, center: { ...center }, modifiers, total: { ...total } };
  return plan;
}

export function calculateCityYields(state, city, context) {
  computeYields(state, city, context);
  return city.lastYieldBreakdown;
}

// Compare the same population and knowledge at three stages. Only the
// prospective district, its queue and its workers change in this projection.
export function forecastDistrict(state, city, itemId, tileKey) {
  const c = state.chronicle, p = city.production;
  const draft = { ...city, production: { ...p, queue: [...p.queue] } };
  const sites = { ...c.sites, [city.id]: { ...c.sites[city.id] } };
  const preview = { ...state, cities: { ...state.cities, [city.id]: draft }, chronicle: { ...c, sites } };
  if (startDistrict(preview, draft, { itemId, tileKey }, [])) return null;
  const current = forecastCity(state, city).yieldSummary;
  const change = () => {
    const next = forecastCity(preview, draft).yieldSummary;
    return Object.fromEntries(YIELDS.map(stat => [stat, next[stat] - current[stat]]));
  };
  const construction = change();
  draft.buildings = [...city.buildings, itemId];
  draft.production = p;
  return { construction, completed: change() };
}
