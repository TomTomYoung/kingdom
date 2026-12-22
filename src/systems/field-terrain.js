import { Hex } from '../world/hex.js';
import { hasLand } from '../world/land.js';
import { occupiesMapTile, isActiveUnit } from '../models/party.js';

// Trace both sides of exact hex-edge ties. Either clear ray suffices.
// The endpoints themselves never screen a shot.
export function clearShot(s,from,to) {
  if (!s.unified?.orders) return true;
  const start=Hex.fromKey(from), end=Hex.fromKey(to), n=start.distance(end);
  if (n<2) return true;
  const tiles=s.world.tiles, high=hasLand(tiles[from],'hills');
  return [1e-6,-1e-6].some(e=>{
    for (let i=1;i<n;i++) {
      const q=start.q+(end.q-start.q)*i/n+e, r=start.r+(end.r-start.r)*i/n+e;
      const t=tiles[Hex.round(q,r).key];
      if (!t || t.hidden || t.land?.relief==='mountain' ||
          (!high && (hasLand(t,'hills') || hasLand(t,'forest')))) return false;
    }
    return true;
  });
}

// Moving between two adjacent hexes controlled by the same hostile land
// force consumes the remaining movement. Entering or withdrawing is legal.
export function controlZones(s,p) {
  if (!s.unified?.orders) return null;
  const zones=new Set();
  for (const enemy of Object.values(s.parties)) {
    if (enemy.ownerId===p.ownerId || !occupiesMapTile(enemy) || s.world.tiles[enemy.location]?.water==='sea') continue;
    if (enemy.unitIds.some(id=>isActiveUnit(s.units[id]) && s.units[id].meleeStrength>0 && !s.units[id].rangedStrength))
      zones.add(enemy.location);
  }
  for (const c of Object.values(s.cities)) if (c.ownerId!==p.ownerId && c.defense?.hp>0) zones.add(c.centerHex);
  return zones;
}

export function controlledStep(s,zones,a,b) {
  if (!zones?.size || s.world.tiles[a]?.water || s.world.tiles[b]?.water) return false;
  const from=Hex.fromKey(a), to=Hex.fromKey(b);
  for (let d=0;d<6;d++) {
    const hex=from.neighbor(d);
    if (zones.has(hex.key) && hex.distance(to)===1) return true;
  }
  return false;
}
