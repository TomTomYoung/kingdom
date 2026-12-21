// Each productive hex has three independent descriptors. Only IDs and optional
// deposits are persisted. Never count the legacy map symbol as another yield.
import { RULESET } from '../core/ruleset.js';
import { SeededRng } from '../core/rng.js';
import { climateAt } from './watershed.js';
import { Hex } from './hex.js';

const entry = (name, resource, yields, flags = {}) => ({ name, resource, yields, ...flags });
export const relief = {
  plain: entry('平地', '耕地', { food:1 }),
  terrace: entry('台地', '作業用地', { production:1 }),
  hills: entry('丘陵', '斜面の作業場', { production:1 }, { high:true }),
  basin: entry('盆地', '集散地', { gold:1 }),
  valley: entry('谷底平野', '水田', { food:1 }),
  mountain: entry('山地', '地層観察', { science:1 }, { high:true }),
};
export const geology = {
  granite: entry('花崗岩', '石材', { production:1 }),
  basalt: entry('玄武岩', '砕石', { production:1 }),
  limestone: entry('石灰岩', '石灰', { production:1 }),
  sandstone: entry('砂岩', '切石', { production:1 }),
  tuff: entry('凝灰岩', '加工石', { gold:1 }),
  clay: entry('粘土層', '陶土', { gold:1 }),
  gravel: entry('砂礫層', '骨材', { production:1 }),
  shale: entry('頁岩', '地質標本', { science:1 }),
};
export const vegetation = {
  grass: entry('草原', '牧草', { food:1 }),
  meadow: entry('花草原', '蜜源植物', { food:1, gold:1 }),
  scrub: entry('低木林', '薬草', { gold:1, science:1 }),
  broadleaf: entry('広葉樹林', '木の実・森の伝承', { food:1, culture:1 }, { forest:true }),
  conifer: entry('針葉樹林', '木材', { production:1 }, { forest:true }),
  mixed: entry('混交林', '木材・山菜', { production:1, food:1 }, { forest:true }),
  reed: entry('湿原', '葦・水草', { production:1, food:1 }, { slow:true }),
  bare: entry('無植生', 'なし', {}),
};
export const deposits = {
  iron: entry('鉄鉱床', '鉄鉱石', { production:1 }),
  copper: entry('銅鉱床', '銅鉱石', { gold:1 }),
  gem: entry('宝石鉱床', '宝石', { gold:2 }),
  fossil: entry('化石層', '化石', { science:1 }),
  crystal: entry('魔石鉱床', '魔石', { mana:1 }),
};
export const climates = {
  snow: { name:'雪原', note:'積雪に覆われ、食料を産出しません。進入には移動力2が必要です。' },
  tundra: { name:'ツンドラ', note:'草木がまばらです。食料は平地と谷底平野でのみ1を産出します。' },
  desert: { name:'砂漠', note:'乾燥のため食料を産出しません。砂地への進入には移動力2が必要です。' },
};
export const waters = {
  sea: { name:'海', note:'「測量と造船」で乗船・上陸が可能になります。海に接する陸地には港湾区・軍港区を建設できます。' },
  bridge: { name:'橋', note:'どの国の陸上部隊も移動力1で通れます。都市建設・領土取得はできません。' },
  river: { name:'川', note:'浅瀬か橋を通ってください。「工学」を習得すると隣の陸地にいる部隊が架橋できます。' },
  ford: { name:'浅瀬', note:'移動力2で川に入れる渡河地点です。領土の取得や都市建設はできません。' },
};
const ley = entry('霊脈', '霊力', { mana:2, religion:1 });
export function sources(l) {
  const parts = [relief[l.relief], geology[l.geology], vegetation[l.vegetation]];
  if (l.climate && l.climate!=='tundra' && parts[0].yields.food)
    parts[0]={...parts[0],resource:'耕作不可',yields:{}};
  if (l.deposit) parts.push(deposits[l.deposit]);
  if (l.ley) parts.push(ley);
  return parts;
}
const totals = new Map();
export function landYields(tile) {
  const l = tile.land;
  if (tile.water) return RULESET.terrain.void.yields;
  if (!l) return RULESET.terrain[tile.terrainId].yields;
  const key = [l.relief,l.geology,l.vegetation,l.deposit,l.ley,l.climate].join('/');
  if (!totals.has(key)) {
    const y = { ...RULESET.terrain.void.yields };
    for (const part of sources(l)) for (const [id,n] of Object.entries(part.yields)) y[id] += n;
    totals.set(key,Object.freeze(y));
  }
  return totals.get(key);
}
export function landName(tile) {
  const l = tile.land;
  if (tile.water) return waters[tile.water].name;
  if (!l) return RULESET.terrain[tile.terrainId].name;
  const parts=l.climate ? [climates[l.climate].name,relief[l.relief].name]
    : [relief[l.relief].name,vegetation[l.vegetation].name];
  if (l.ley) parts.push('霊脈');
  return parts.join('・');
}
export function hasLand(tile, id) {
  const l = tile.land;
  if (!l) return tile.terrainId === id;
  if (id === 'forest') return !!vegetation[l.vegetation].forest;
  if (id === 'hills') return !!relief[l.relief].high;
  if (id === 'arcane') return l.ley;
  return tile.terrainId === id;
}
// Compatibility symbol for the existing movement/AI, minimap and event log.
// Rough ground costs 2 even when several penalties overlap (party budget 2).
export function symbol(l) {
  if (relief[l.relief].high) return 'hills';
  const v = vegetation[l.vegetation];
  if (v.forest) return 'forest';
  if (v.slow) return 'grassland';
  if (l.ley) return 'arcane';
  return ['grass','meadow'].includes(l.vegetation) ? 'grassland' : 'plains';
}
const ores = {
  granite:['gem','copper','crystal'], basalt:['iron','copper'], limestone:['fossil','crystal'],
  sandstone:['copper','fossil'], tuff:['crystal','gem'], clay:['fossil'], gravel:['gem','iron'], shale:['fossil','iron'],
};
const covers = {
  plain:['grass','bare','meadow','broadleaf','mixed','scrub'],
  terrace:['grass','meadow','scrub','conifer','broadleaf','bare'],
  hills:['conifer','mixed','broadleaf','grass','scrub','bare'],
  valley:['reed','reed','broadleaf','meadow','grass','mixed'],
  basin:['grass','meadow','scrub','reed','broadleaf','bare'],
  mountain:['conifer','conifer','scrub','mixed','bare','bare'],
};
export function validLand(tile) {
  const l = tile.land;
  const climate=!!l && Object.hasOwn(l,'climate');
  return !!l && Object.keys(l).length===(climate?6:5) && typeof l.relief==='string' && Object.hasOwn(relief,l.relief)
    && typeof l.geology==='string' && Object.hasOwn(geology,l.geology)
    && (climate ? (typeof l.climate==='string' && Object.hasOwn(climates,l.climate)
      && l.vegetation===(l.climate==='tundra'?'scrub':'bare')) : covers[l.relief].includes(l.vegetation)) && typeof l.ley==='boolean'
    && (l.deposit===null || ores[l.geology].includes(l.deposit)) && tile.terrainId===symbol(l);
}
function place(tile, land) {
  tile.land = land;
  tile.terrainId = symbol(land);
}

// A nearest-source field makes contiguous rock belts and groups of landforms.
// Work in a stable order and on independent streams from battle and expansion.
function regions(rng, tiles, choices, count) {
  const pool = tiles.slice(), centers = [];
  for (let i=0; i<count && pool.length; i++) {
    const [t] = pool.splice(rng.integer(pool.length),1);
    centers.push({ hex:Hex.fromKey(t.key), value:rng.pick(choices) });
  }
  return t => {
    const hex = Hex.fromKey(t.key);
    let best = Infinity, value;
    for (const c of centers) {
      const d = hex.distance(c.hex);
      if (d < best) { best=d; value=c.value; }
    }
    return value;
  };
}

export function generateLand(state, entrance, sacred = []) {
  const world = state.world, tiles = world.tiles;
  const cells = Object.values(tiles).filter(t=>!t.water && t.terrainId!=='void').sort((a,b)=>a.q-b.q || a.r-b.r);
  const rng = new SeededRng(((state.seed ^ 0x61265ab9)>>>0)||1);
  const rock = regions(rng,cells,Object.keys(geology),32);
  const form = regions(rng,cells,[...Object.keys(relief),'plain','hills'],58);
  world.landVersion = 1;
  const starts=Object.values(state.cities).map(city=>Hex.fromKey(city.centerHex));
  for (const t of cells) {
    if (state.crown && (t.q>0 || (!t.q && t.r>0))) continue;
    const g=rock(t), r=form(t);
    const l = { relief:r, geology:g, vegetation:rng.pick(covers[r]),
      deposit:rng.next()<0.18 ? rng.pick(ores[g]) : null, ley:rng.next()<0.11 };
    if (world.geographyVersion && !starts.some(h=>h.distance(t)<=2)) {
      const climate=climateAt(state,t);
      if (climate) {
        l.climate=climate;
        l.vegetation=climate==='tundra'?'scrub':'bare';
      }
    }
    place(t,l);
    if (state.crown && (t.q || t.r)) place(tiles[new Hex(-t.q,-t.r).key],{...l});
  }
  // Keep scripted approach routes and a reliable early mix of resources.
  const set = (key,r,g,v,magic=false) => {
    if (tiles[key]?.land) place(tiles[key],{relief:r,geology:g,vegetation:v,deposit:null,ley:magic});
  };
  if (state.crown) {
    if (state.crown.version===1 || state.seed===117)
      for (let q=-5;q<=5;q++) set(new Hex(q,0).key,'plain','gravel','grass');
    for (const key of sacred) set(key,'basin','shale','grass',true);
  } else if (state.scenarioId!=='continent' && (state.scenarioId?.startsWith('ai-') || state.turnOrder.length>1)) {
    for(let q=1;q<=6;q++) set(new Hex(q,-q).key,'plain','gravel','grass');
  }
  if (state.scenarioId==='settlement' || state.chronicle && !state.unified)
    for(let q=1;q<=4;q++) set(new Hex(q,0).key,'plain','gravel','grass');
  for (const city of Object.values(state.cities)) {
    const center=Hex.fromKey(city.centerHex);
    const dir=state.crown && center.q>0 ? -1 : 1;
    const local=(q,r,...args)=>set(new Hex(center.q+dir*q,center.r+dir*r).key,...args);
    local(0,0,'hills','granite','conifer');
    local(-1,0,'plain','shale','bare',true);
    local(-1,1,'hills','limestone','broadleaf');
    local(1,-1,'plain','gravel','grass');
    local(0,-1,'terrace','basalt','grass');
    local(0,1,'plain','sandstone','scrub');
    local(1,0,'terrace','sandstone','grass');
  }
  if (state.unified) {
    for(const c of [state.chronicle,...Object.values(state.unified.others)])
      set(c.entrance,'plain','shale','bare',true);
  } else if (entrance) {
    set(entrance,'plain','shale','bare',true);
    // The introduction at 117 has three low-production research outcrops.
    // Preserve the original recruitment schedule for the guided expedition.
    if (state.seed===117) {
      set('-2,0,2','plain','shale','bare',true);
      set('-1,-1,2','plain','shale','bare',true);
      set('-2,2,0','plain','shale','bare',true);
    }
  }
}
