import { SeededRng } from '../core/rng.js';
import { Hex } from '../world/hex.js';
import { inWaste } from './frontier.js';
import { ports, landmarks, wonders, sizes } from './realm-catalog.js';

function draw(rng,deck,n) {
  return Array.from({length:n},()=>deck.splice(rng.integer(deck.length),1)[0]);
}

// Reserve a connected footprint before choosing the next site. Keep a
// three-hex buffer around capitals and never consume world/combat RNG.
export function createAtlas(s,all) {
  const rng=new SeededRng(Math.imul(s.seed,2654435761)^0x712598);
  const [portCount,landCount,wonderCount]=sizes(s.world.radius,all);
  const starts=Object.values(s.cities).map(c=>Hex.fromKey(c.centerHex));
  const open=new Set(Object.values(s.world.tiles).filter(t=>!t.ownerId && t.terrainId!=='void' &&
    !inWaste(s,t.key) && starts.every(h=>h.distance(Hex.fromKey(t.key))>=3)).map(t=>t.key));
  const sites={},zones={};
  const groups=[draw(rng,Object.keys(ports),portCount),draw(rng,Object.keys(landmarks),landCount)];
  const used=[];
  for (const [g,deck] of groups.entries()) {
    for (const [i,id] of deck.entries()) {
      const radius=g?4:5, cap=starts[i], size=g?landmarks[id].size??1:1;
      const candidates=Array.from(open,Hex.fromKey).filter(h=>
        used.every(other=>h.distance(other)>=3) && (cap?h.distance(cap)===radius:starts.every(c=>h.distance(c)>=6)));
      let area;
      while (candidates.length && !area) {
        const [center]=draw(rng,candidates,1), cells=new Set([center.key]);
        for (const key of cells) {
          const h=Hex.fromKey(key), start=rng.integer(6);
          for (let n=0;n<6 && cells.size<size;n++) {
            const next=h.neighbor((start+n)%6).key;
            if (open.has(next)) cells.add(next);
          }
          if (cells.size===size) break;
        }
        if (cells.size===size) area=[...cells];
      }
      if (!area) throw Error('遺産を配置できません');
      const [key]=area;
      used.push(Hex.fromKey(key));
      for (const cell of area) {open.delete(cell); if(g) zones[cell]=key;}
      sites[key]=g?{kind:'landmark',id,seen:[],area}:{kind:'port',id,votes:{},envoys:{},trades:{},available:1};
      if (id==='giants') sites[key].steps={};
      if (id==='titan') sites[key].heat=0;
    }
  }
  s.realms={version:2,all,sites,zones,pool:draw(rng,Object.keys(wonders),wonderCount),
    projects:{},built:{},separated:{},effects:Object.fromEntries(s.turnOrder.map(id=>[id,{}])),unrest:{}};
  return s;
}
