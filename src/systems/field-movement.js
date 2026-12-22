import { atSea, vesselOf } from '../core/naval-data.js';
import { isActiveUnit } from '../models/party.js';
import { hasWonder, ports } from './realm-catalog.js';

// Seats are additional passengers. Only these abilities can carry another
// unit. A fast unit (including other mounted classes) confers no speed by itself.
export const transport = Object.freeze({
  戦車兵: Object.freeze({ name:'戦車同乗', speed:3, seats:2 }),
  騎兵: Object.freeze({ name:'騎乗随伴', speed:4, seats:1 }),
});

export function marchProfile(units) {
  // A production preview supplies type names. On the map, use each member's
  // actual speed. Wounded passengers keep their place but cannot drive.
  const roster=units.map(u=>typeof u==='string' ? {typeId:u,movement:transport[u]?.speed??2,driver:true}
    : {typeId:u.typeId,movement:u.movement,driver:isActiveUnit(u)});
  const slowest=units.length?Math.min(...roster.map(u=>u.movement)):0;
  const drivers=roster.filter(u=>u.driver && transport[u.typeId]);
  const capacity=drivers.reduce((n,u)=>n+1+transport[u.typeId].seats,0);
  const carried=units.length>1 && capacity>=units.length;
  const speed=carried?Math.min(...drivers.map(u=>u.movement)):slowest;
  return {speed,capacity,carried,slowest};
}

export function armyPace(s,p) {
  if (atSea(s,p)) return vesselOf(s,p)?.speed??2;
  const speed=s.unified?.orders && !p.deployment ? marchProfile(p.unitIds.map(id=>s.units[id])).speed : 2;
  const r=s.realms, owner=p.ownerId;
  if (r?.version!==2) return speed;
  const site=r.sites[p.levy?.tileKey], levy=site && ports[site.id].traits?.speed;
  const domestic=s.world.tiles[p.location].ownerId===owner && hasWonder(s,owner,'roads');
  return (levy||speed)+Number(r.effects[owner].horses>=s.currentTurn)+(domestic?2:0);
}

// Refresh the budget at deployment. Reorganisation never refreshes spent AP.
export function setPace(s,p,fresh=false) {
  if (!s.unified?.orders || !p?.unitIds.length || p.status!=='active' || p.deployment) return;
  const max=armyPace(s,p);
  p.movementMaximum=max;
  p.movementRemaining=fresh ? max : Math.min(max,p.movementRemaining);
}

// A pre-upgrade expedition save has an immutable pre-survey checkpoint.
// Replay its old commands before applying this migration at the same boundary.
export function enableFieldOrders(s) {
  if (!s.unified || s.unified.orders) return;
  s.unified.orders=1;
  if (s.unified.origin) s.unified.origin.ordersOffset=s.commandLog.length;
  for (const u of Object.values(s.units)) if (transport[u.typeId]) u.movement=transport[u.typeId].speed;
  for (const p of Object.values(s.parties)) setPace(s,p,!p.hasMoved && p.activationState==='ready' && !p.hasAttacked);
}
