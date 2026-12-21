import { Hex } from './hex.js';
import { SeededRng } from '../core/rng.js';

// Only new unified maps pass here. Keep the layout independent of the random
// streams for geology, battle, settlement and the draw of wonders.
export function shapeContinent(s) {
  const {radius,tiles}=s.world;
  const rng=new SeededRng(Math.imul(s.seed,0x9e3779b1)^0x48352);
  const cells=Object.values(tiles), center=new Hex(0,0);
  const distance=t=>center.distance(t);
  const adjacent=new Map(cells.map(t=>{
    const h=Hex.fromKey(t.key);
    return [t,Array.from({length:6},(_,d)=>tiles[h.neighbor(d).key]).filter(Boolean)];
  }));
  const capitals=Object.values(s.cities).map(c=>Hex.fromKey(c.centerHex));
  const castle=Hex.fromKey(s.frontier.castle);
  const locked=new Set(), protectedLand=new Set();
  for (const t of cells) {
    const site=s.realms.sites[s.realms.zones?.[t.key]??t.key];
    if (site || castle.distance(t)<=3 || capitals.some(h=>h.distance(t)<=2)) protectedLand.add(t);
    if (castle.distance(t)<=2 || ['sky','frost','tide'].includes(site?.id)) {
      locked.add(t);
      // Keep an inland approach for the day its research gate opens.
      for (const n of adjacent.get(t)) if (distance(n)<distance(t)) protectedLand.add(n);
    }
  }

  // A submerged rim with scalloped bays. Landmarks already on the shore
  // retain their entire footprint, even when several cells wide.
  const sea=new Set(cells.filter(t=>distance(t)===radius && !protectedLand.has(t)));
  const rim=[...sea];
  for (let i=0;i<radius;i++) {
    const bay=Hex.fromKey(rng.pick(rim).key), depth=1+rng.integer(3);
    for (const h of Hex.range(bay,depth)) {
      const t=tiles[h.key];
      if (t && !protectedLand.has(t)) sea.add(t);
    }
  }

  const channels=new Set(), fords=new Set();
  // Flood from the first capital without relying on the demon gate, tides
  // or a research unlock. Reconnect any stranded peninsula by the shortest
  // crossing to known land, turning only those river cells into fords.
  const wet=t=>sea.has(t) || channels.has(t) && !fords.has(t);
  function reconnect(keepCoast) {
    const reached=new Set();
    function flood(start) {
      const queue=[start];
      reached.add(start);
      for (const t of queue) for (const n of adjacent.get(t)) {
        if (locked.has(n) || wet(n) || reached.has(n)) continue;
        reached.add(n);
        queue.push(n);
      }
    }
    flood(tiles[capitals[0].key]);
    for (const t of cells) {
      if (reached.has(t) || wet(t) || locked.has(t)) continue;
      const prev=new Map([[t,null]]), queue=[t];
      for (const n of queue) {
        if (reached.has(n)) {
          for (let p=prev.get(n);p;p=prev.get(p)) {
            sea.delete(p);
            if (channels.has(p)) fords.add(p);
          }
          flood(t);
          break;
        }
        for (const a of adjacent.get(n)) if (!locked.has(a) && !prev.has(a) && (!keepCoast || !sea.has(a))) {
          queue.push(a);
          prev.set(a,n);
        }
      }
    }
  }
  // Finish coast repairs before routing rivers. Inland pockets cut off
  // from the outer sea cannot be harbours.
  reconnect(false);
  const ocean=new Set([...sea].filter(t=>distance(t)===radius));
  for (const t of ocean) for (const n of adjacent.get(t)) if (sea.has(n)) ocean.add(n);
  for (const t of sea) if (!ocean.has(t)) sea.delete(t);
  reconnect(false);

  // Trace a shortest winding outlet from each inland spring. Vary the order
  // of equally good steps and keep independent river courses apart.
  function outlet(start) {
    const queue=[start], prev=new Map([[start,null]]);
    for (const t of queue) {
      const near=adjacent.get(t), first=rng.integer(near.length);
      for (let i=0;i<near.length;i++) {
        const n=near[(first+i)%near.length];
        if (sea.has(n)) {
          const path=[];
          for (let a=t;a;a=prev.get(a)) path.push(a);
          return path;
        }
        if (prev.has(n) || protectedLand.has(n) || channels.has(n) ||
            adjacent.get(n).some(a=>channels.has(a))) continue;
        prev.set(n,t);
        queue.push(n);
      }
    }
    return [];
  }
  const offset=rng.integer(6);
  for (let j=0;j<6;j++) {
    const a=center.neighbor((j+offset)%6), b=center.neighbor((j+offset+1)%6);
    const d=Math.floor(radius*.38), h=Math.floor(d/2);
    const source=new Hex(a.q*h+b.q*(d-h),a.r*h+b.r*(d-h));
    const candidates=Hex.range(source,2).map(x=>tiles[x.key]).filter(t=>
      !protectedLand.has(t) && !channels.has(t) && !adjacent.get(t).some(n=>channels.has(n)));
    if (!candidates.length) continue;
    const path=outlet(rng.pick(candidates));
    if (path.length<5) continue;
    path.forEach((t,i)=>{
      channels.add(t);
      if (i%6===3 && i<path.length-1) fords.add(t);
    });
  }

  reconnect(true);
  s.world.geographyVersion=1;
  for (const t of cells) {
    if (wet(t)) {
      t.water=sea.has(t)?'sea':'river';
      t.terrainId='void';
    } else if (fords.has(t)) {
      t.water='ford';
      t.terrainId='plains';
    } else if (t.terrainId==='void') t.terrainId='plains';
  }
}

// Latitude with an irregular snow line and southern rain shadow. The
// central belt and the immediate surroundings of each start stay fertile.
export function climateAt(state,t) {
  const {radius}=state.world;
  const x=2*t.q+t.r, shift=(state.seed%41)-20;
  const bend=(n,period)=>Math.abs(((n%period)+period)%period-period/2);
  const latitude=t.r+(bend(x+shift,22)-5)*.28+(bend(x-shift,9)-2)*.24;
  if (latitude < -radius*.68) return 'snow';
  if (latitude < -radius*.46) return 'tundra';
  if (latitude > radius*.51 || (latitude>radius*.24 && bend(x+shift,36)<6)) return 'desert';
  return null;
}
