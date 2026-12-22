import { transport, setPace } from './field-movement.js';
import { neighbors, itemsFor, chronicleLock } from '../core/chronicle.js';
import { initializeUnitAbilities } from '../core/abilities.js';
import { createUnit } from '../models/unit.js';
import { createParty, isActiveUnit, occupiesMapTile } from '../models/party.js';
import { frontierEntryError } from './frontier.js';

export const REACH = 3;
export const automaticDeployment = state => !!state.unified &&
  (!state.unified.origin || state.unified.origin.deploymentOffset!==undefined);
export const reservedProduction = ({production:p}) => [p.currentItemId,...p.queue,
  ...(p.muster?.types.slice(0,p.muster.completed)??[]),...(p.readyGroups??[]).flat()];

// Friendly stacks may be crossed during assembly but never share an endpoint.
// Expand by walkable edges, so a river or a hostile screen cannot be jumped.
export function nearbyLand(state, party, mode = 'split') {
  const { location, ownerId } = party;
  const occupied = new Map();
  for (const p of Object.values(state.parties)) if (occupiesMapTile(p)) occupied.set(p.location,p.ownerId);
  for (const u of Object.values(state.units)) if (!u.partyId && isActiveUnit(u)) occupied.set(u.location,u.ownerId);
  const queue = [[location,0]], seen = new Set([location]), cells = new Map();
  for (const [key,d] of queue) {
    const tile = state.world.tiles[key];
    if ((occupied.has(key) && occupied.get(key)!==ownerId) ||
        (tile.cityId && state.cities[tile.cityId]?.ownerId!==ownerId)) continue;
    if (mode==='rally' || !occupied.has(key)) cells.set(key,d);
    if (d===REACH) continue;
    for (const t of neighbors(state,key)) {
      if (seen.has(t.key) || t.terrainId==='void' || ['sea','river'].includes(t.water) ||
          (mode==='launch' && t.ownerId && t.ownerId!==ownerId) || state.exploration?.huts[t.key] ||
          frontierEntryError(state,party,t.key,key)) continue;
      seen.add(t.key);
      queue.push([t.key,d+1]);
    }
  }
  return cells;
}

function deploy(state,city,types,source,events) {
  const { ownerId,centerHex:location } = city;
  const [key] = nearbyLand(state,{ownerId,location,unitIds:[]},'launch').keys();
  if (!key) return false;
  const partyId = 'party-'+state.nextIds.party++;
  const ids = types.map(type => {
    const id = 'unit-'+state.nextIds.unit++;
    const u = state.units[id] = createUnit(id,ownerId,type,key);
    u.partyId = partyId;
    if (state.unified?.orders && transport[type]) u.movement=transport[type].speed;
    initializeUnitAbilities(state,u);
    state.kingdoms[ownerId].unitIds.push(id);
    return id;
  });
  const party = state.parties[partyId] = createParty(partyId,ownerId,ids,key);
  setPace(state,party,true);
  if (ids.length===1) party.formation = {'front-center':ids[0]};
  events.push({ type:'TroopsDeployed', cityId:city.id, partyId, unitIds:ids, location:key, source });
  return ids;
}

function dispatch(state,city,types,source,events) {
  // A move into a hut can free a tile and grant a recruit in the same command.
  // Older groups have priority over this newly arrived recruit.
  retryDeployment(state,city,events);
  const ids = !city.production.readyGroups && deploy(state,city,types,source,events);
  if (!ids) {
    (city.production.readyGroups ??= []).push([...types]);
    events.push({type:'DeploymentQueued',cityId:city.id,types:[...types]});
  }
  return ids;
}

export function retryDeployment(state,city,events) {
  const groups = city.production.readyGroups;
  if (!groups) return;
  while (groups.length && deploy(state,city,groups[0],'reserve',events)) groups.shift();
  if (!groups.length) delete city.production.readyGroups;
}

// The unfinished suffix is a protected prefix of the normal production queue.
// Completed slots have no map identity, upkeep, sight or action until deployed.
export function startMuster(state,city,types,events) {
  const p = city.production;
  if (!state.unified || p.muster) return 'この都市では部隊生産を開始できません';
  if (types.length<2 || types.length>5) return '部隊生産は2〜5体です';
  for (const id of types) {
    if (!Object.hasOwn(itemsFor(state),id) || itemsFor(state)[id].category!=='unit') return '生産可能なユニットを選んでください';
    const locked = chronicleLock(state,city,id);
    if (locked) return locked;
  }
  p.muster = {types:[...types],completed:0};
  p.queue = [...types.slice(1),...[p.currentItemId,...p.queue].filter(Boolean)];
  p.currentItemId = types[0];
  events.push({type:'MusterStarted',cityId:city.id,types:[...types]});
}

export function finishTraining(state,city,itemId,source,events) {
  const p=city.production, m=source==='production' && p.muster;
  const event={type:'ItemCompleted',cityId:city.id,itemId,source};
  events.push(event);
  if (m) {
    m.completed++;
    if (m.completed<m.types.length) return;
  }
  const ids=dispatch(state,city,m?m.types:[itemId],source,events);
  if (ids) event.entityId=ids.at(-1);
  if (m) delete p.muster;
}

export function cancelMuster(state,city,events) {
  const p=city.production, m=p.muster;
  if (!state.unified || !m) return '生産中の部隊がありません';
  p.queue=p.queue.slice(m.types.length-m.completed-1);
  p.currentItemId=p.queue.shift()??null;
  delete p.muster;
  for (const type of m.types.slice(0,m.completed)) dispatch(state,city,[type],'cancel',events);
  events.push({type:'MusterCancelled',cityId:city.id,completed:m.completed});
}

// A captured or seceding city must not hand finished troops to its new owner.
export function evacuateRecruits(state,city) {
  const fallback=state.kingdoms[city.ownerId].cityIds.find(id=>id!==city.id);
  if (!fallback) return;
  const {muster,readyGroups=[]}=city.production;
  const groups=[...readyGroups,...(muster?.types.slice(0,muster.completed)??[]).map(type=>[type])];
  if (groups.length) (state.cities[fallback].production.readyGroups??=[]).push(...groups);
}
