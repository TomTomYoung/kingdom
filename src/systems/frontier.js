import { travelerAt, encounter } from './travelers.js';
import { siteAt } from './realm-catalog.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { Hex } from '../world/hex.js';
import { SeededRng } from '../core/rng.js';
import { RULESET } from '../core/ruleset.js';
import { developmentOf, knowledge, neighbors, ruin, allUnits, districtAt } from '../core/chronicle.js';
import { isActiveUnit, occupiesMapTile } from '../models/party.js';
import { SITES } from './crown.js';

// The castle and its underground approach share one siege. Damage never
// spills over to a new floor, even when several parties act on the same turn.
export const stages = [
  { name:'地下1層　灰の衛兵', shortcut:'排水路', share:12, kind:'vault' },
  { name:'地下2層　鎖の巨人', shortcut:'鎖橋', share:15, kind:'vault' },
  { name:'地下3層　封印の竜', shortcut:'火口回廊', share:18, kind:'vault' },
  { name:'魔王城　黒鉄の門', share:20, kind:'castle' },
  { name:'玉座　魔王ヴェルガ', share:35, kind:'castle' },
];
export const wildNames = {
  band:['石斧の一族','戦車の掠奪隊','赤槍の傭兵団','野盗騎士団','呪術騎兵','火筒の略奪団','装甲馬賊','機兵の反乱軍','次元海賊','神狩りの軍勢'],
  nest:['狼の巣','大蜘蛛の巣','大蠍の巣','岩鬼の巣','飛竜の巣','火蜥蜴の巣','鉄喰いの巣','機竜の巣','虚空獣の巣','古竜の巣'],
};
export const distance = (a,b) => Hex.fromKey(a).distance(Hex.fromKey(b));
const origin = '0,0,0';
const hostile = (s,key) => s.frontier?.foes.find(f => f.key===key)??travelerAt(s,key);
export const inWaste = (s,key) => !!s.frontier && distance(s.frontier.castle,key)<=2;
export const reserved = (s,key) => !!s.exploration?.huts[key] || !!s.world.tiles[key]?.water || inWaste(s,key) || !!hostile(s,key) || !!siteAt(s,key);
export const soldiers = (s,p) => (p?.unitIds ?? []).map(id=>s.units[id])
  .filter(u=>isActiveUnit(u) && !allUnits[u.typeId].civilian);

export function citadelSite(s) {
  if (s.scenarioId==='continent') {
    const rng=new SeededRng(Math.imul(s.seed,0x9e3779b1)^0x543f24ab);
    const castle=rng.pick(Hex.range(new Hex(0,0),2)).key;
    return {castle,vault:rng.pick(neighbors(s,castle)).key};
  }
  // Ring 7 keeps both sites and their full approaches off the void rim.
  // Use original starts, never the ownership of a possibly captured capital.
  const starts = s.crown ? ['-5,0,5','5,0,-5'] : s.chronicle ? [origin] : [origin,'4,-4,0'];
  const ring=s.chronicle ? s.world.radius-3 : 7;
  const candidates = Hex.range(new Hex(0,0),ring).map(h=>h.key).filter(key=>
    distance(origin,key)===ring && starts.every(start=>distance(start,key)>=6) &&
    (!s.crown || Math.abs(distance(key,starts[0])-distance(key,starts[1]))<=1));
  const rng = new SeededRng(Math.imul(s.seed,0x9e3779b1)^0x543f24ab);
  const castle = rng.pick(candidates);
  const vault = rng.pick(neighbors(s,castle).filter(t=>distance(origin,t.key)===ring-1)).key;
  return { castle, vault };
}

export function worldEra(s) {
  if (s.chronicle) return Math.max(1,...s.turnOrder.flatMap(id=>developmentOf(s,id).completed.map(n=>knowledge.get(n).era)));
  // The two short wars use the original three-technology tree.
  return Math.max(...Object.values(s.kingdoms).map(k=>{
    const done = k.research?.completedTechnologyIds ?? [];
    return done.includes('engineering') ? 3 : done.length ? 2 : 1;
  }));
}

export function enableFrontier(s) {
  if (s.frontier || s.commandLog.length) throw Error('魔境は新規開始時にのみ配置できます');
  s.frontier = { version:1, ...citadelSite(s), siege:null, foes:[], era:1, serial:0, nextBand:4, nextNest:7 };
  if (s.chronicle) {
    s.scenarioObjective = { type:'demon-king', participantIds:[...s.turnOrder] };
    s.gameResult = null;
  }
  return s;
}

export function passage(s,party) {
  if (party?.levy?.guide) return '共同遠征隊';
  const army = soldiers(s,party);
  if (s.chronicle) {
    const tech=developmentOf(s,party?.ownerId).completed;
    if (tech.includes('広域結界')) return '広域結界';
    if (tech.includes('近代医学')) return '近代医学';
    if (army.some(u=>u.currentHp>=50 && Math.max(u.meleeStrength,u.rangedStrength,u.magicStrength)>=35)) return '精鋭の護衛';
  }
  if (!s.chronicle || s.unified) {
    if (s.kingdoms[party?.ownerId]?.research?.completedTechnologyIds.includes('engineering')) return '工学';
    if (army.some(u=>u.typeId==='ballista') && army.reduce((n,u)=>n+u.currentHp,0)>=450) return '重装部隊';
  }
  return null;
}
export const gateText = s => s.unified
  ? '工学・広域結界・近代医学のいずれか、弩砲を含む戦闘員の合計HP450以上、または攻撃能力35以上かつHP50以上の精鋭'
  : s.chronicle
  ? '広域結界か近代医学を習得、または近接・遠隔・魔力のいずれかが35以上でHP50以上の兵を同行'
  : '工学を習得、または弩砲を含む戦闘員の合計HP450以上';
export function frontierEntryError(s,p,key,from=p?.location) {
  const f = s.frontier;
  if (!f) return null;
  const id=siteAt(s,key)?.id;
  if (id==='sky' || id==='frost' || id==='tide') {
    const research=s.kingdoms[p?.ownerId]?.research?.completedTechnologyIds??[];
    if (id==='frost' && !research.includes('agriculture')) return '防寒装備には農業の研究が必要です';
    if (id==='sky' && !research.includes('engineering')) return '浮遊群島には工学の研究が必要です';
    if (id==='tide' && (s.currentTurn-1)%6>=2 && !research.includes('engineering') && siteAt(s,from)?.id!=='tide') return '満潮です。干潮か工学の研究を待ちます';
  }
  if (inWaste(s,key)) {
    // Wounded escorts can retreat towards the rim but cannot push deeper.
    const leaving=from && distance(f.castle,key)>distance(f.castle,from);
    if (!leaving && !passage(s,p)) return '魔境を通るには'+gateText(s)+'が必要です';
    if (key===f.castle || key===f.vault && (f.siege?.stage??0)<3) return '隣のマスから討伐を指示してください';
  }
  if (hostile(s,key)) return '敵が占拠中です。隣のマスから討伐してください';
  return null;
}

// One point corresponds to one HP of a fighting unit or fortification.
// Solo play has no other kingdom. Use the existing AI's full mobilisation
// allowance for each of three notional opponents, including walled cities.
export function resistance(s,ownerId) {
  const d = RULESET.cityDefense;
  if (s.chronicle && !s.unified) return 3*(RULESET.aiRecruitment.maxCombatUnits*RULESET.unitTypes.warrior.maxHp+
    RULESET.aiExpansion.maxCities*(d.maximumHp+d.wallHp));
  return s.turnOrder.filter(id=>id!==ownerId).reduce((sum,id)=>{
    const k=s.kingdoms[id];
    if (s.scenarioId==='continent' && !k.cityIds.length) return sum;
    const army = k.unitIds.map(uid=>s.units[uid]).filter(u=>isActiveUnit(u)&&!allUnits[u.typeId].civilian)
      .reduce((hp,u)=>hp+u.currentHp,0);
    const cities = k.cityIds.reduce((hp,cid)=>{
      const def=s.cities[cid].defense;
      return hp+(def?.hp??0)+(def?.wallHp??0);
    },0);
    // Routing the rival vanguard before entering cannot trivialise the boss.
    return sum+Math.max((s.crown?7:5)*100+d.maximumHp,army+cities);
  },0);
}
export function stageHp(total,i) {
  const start = stages.slice(0,i).reduce((n,row)=>n+row.share,0);
  return Math.round(total*(start+stages[i].share)/100)-Math.round(total*start/100);
}
export function frontierTarget(s,key,ownerId=s.activePlayerId) {
  const f=s.frontier;
  if (!f || s.world.tiles[key]?.hidden) return null;
  if (key===f.vault || key===f.castle) {
    const kind=key===f.vault?'vault':'castle', stage=f.siege?.stage??0;
    const index=kind==='castle'?Math.max(3,stage):stage;
    const name=kind==='vault'?'封竜の迷宮':'魔王城';
    if (index>=stages.length || kind==='vault' && stage>=3) return {kind,key,name,cleared:true};
    const total=f.siege?.total??f.strength??resistance(s,ownerId), max=stageHp(total,index);
    return {kind,key,name,total,stage:index,enemy:stages[index].name,locked:index!==stage,
      max,hp:index===stage ? f.siege?.hp??max : max};
  }
  const foe=hostile(s,key);
  if (!foe) return null;
  if (foe.role) return encounter(foe);
  const {kind,era}=foe;
  const name={band:'蛮族',nest:'魔物の巣',beast:'魔物'}[kind];
  const enemy=kind==='beast'?wildNames.nest[era-1].slice(0,-2):wildNames[kind][era-1];
  return {...foe,name,enemy:foe.special??enemy,max:foe.special==='大地の巨獣'?360:foeHp(kind,era)};
}

const foeHp=(kind,era)=>({band:55,nest:100,beast:40}[kind]+(era-1)*(kind==='nest'?48:25));
const interval=(s,kind)=>Math.max(4,(s.chronicle?15:9)+(kind==='nest'?3:0)-s.frontier.era);
const pace=era=>era>=7?1:2;
const hatch=era=>Math.max(4,9-Math.floor(era/2));
export const available=(s,key)=> {
  const t=s.world.tiles[key];
  return t && t.terrainId!=='void' && !t.cityId && !reserved(s,key) &&
    !(s.crown && SITES.some(site=>site.key===key)) &&
    !(s.chronicle && (s.turnOrder.some(id=>distance(developmentOf(s,id).entrance??ruin,key)<2) || districtAt(s,key))) &&
    !Object.values(s.units).some(u=>isActiveUnit(u)&&u.location===key);
};
export function spawn(s,kind,events,nest) {
  const f=s.frontier, era=nest?.era??f.era;
  if (f.foes.length>=4+Math.ceil(f.era/2) || f.foes.filter(x=>x.kind===kind).length>=
    (kind==='nest'?2:3)+Math.floor(f.era/4)) return;
  const cities=Object.values(s.cities);
  const pool=nest?neighbors(s,nest.key):Object.values(s.world.tiles);
  const safe=pool.filter(t=>available(s,t.key) &&
    cities.every(c=>distance(t.key,c.centerHex)>=(nest?3:5)) &&
    (nest || f.foes.every(x=>distance(x.key,t.key)>=3)));
  let choices=safe.filter(t=>!t.ownerId);
  // A long reign may own the whole world. Prefer unclaimed land and fall
  // back only to unworked, unguarded wilderness on the outer two rings.
  if (!choices.length && s.chronicle) choices=safe.filter(t=>
    distance(t.key,origin)>=s.world.radius-1 &&
    !cities.some(c=>c.workedTiles.includes(t.key) || c.priorityTiles?.includes(t.key)) &&
    !Object.values(s.parties).some(p=>occupiesMapTile(p) && distance(p.location,t.key)<=1));
  if (!choices.length) return;
  const rng=new SeededRng(s.seed^Math.imul(s.currentTurn,0x85ebca6b)^Math.imul(f.serial+1,0x9e3779b1));
  const {key}=rng.pick(choices);
  const foe={id:++f.serial,key,kind,era,hp:foeHp(kind,era),next:s.currentTurn+(kind==='nest'?hatch(era):pace(era))};
  f.foes.push(foe);
  events.push({type:'FrontierSpawned',...foe,enemy:frontierTarget(s,key).enemy});
}

function raid(s,x,events) {
  const city=s.cities[x.lure]??Object.values(s.cities).sort((a,b)=>distance(x.key,a.centerHex)-distance(x.key,b.centerHex))[0];
  const range=distance(x.key,city.centerHex);
  // A garrison holds the town perimeter. Raiders cannot squat indefinitely
  // on a protected construction plot just outside the city centre.
  const guard=Object.values(s.parties).some(p=>occupiesMapTile(p)&&p.ownerId===city.ownerId &&
    (distance(x.key,p.location)<=1 || range===2 && p.location===city.centerHex) && soldiers(s,p).length);
  if (guard) return;
  if (range>1) {
    const next=neighbors(s,x.key).filter(t=>available(s,t.key) && distance(t.key,city.centerHex)<range)
      .sort((a,b)=>Number(a.ownerId!==null)-Number(b.ownerId!==null))[0];
    if (next) x.key=next.key;
    return;
  }
  if (x.special==='大地の巨獣') {
    city.defense.wallHp=Math.max(0,city.defense.wallHp-20);
    city.defense.hp=Math.max(0,city.defense.hp-15);
  }
  const k=s.kingdoms[city.ownerId], gold=Math.min(k.stockpiles.gold,2+x.era);
  k.stockpiles.gold-=gold;
  updateDerivedCapabilities(k,s);
  x.next=s.currentTurn+4;
  events.push({type:'FrontierRaided',kingdomId:k.id,cityId:city.id,key:x.key,gold,enemy:frontierTarget(s,x.key).enemy});
}

// Called once at the start of a new world turn, after research and production.
export function advanceFrontier(s,events) {
  const f=s.frontier;
  if (!f || s.currentTurn===1) return;
  const era=worldEra(s);
  if (era>f.era) {
    f.era=era;
    f.nextBand=Math.min(f.nextBand,s.currentTurn);
    f.nextNest=Math.min(f.nextNest,s.currentTurn+1);
    // Old encounters do not monopolise all slots for the next age.
    f.foes=f.foes.filter(x=>x.era>=era-1);
  }
  for (const x of [...f.foes]) {
    if (x.next>s.currentTurn) continue;
    x.next=s.currentTurn+(x.kind==='nest'?hatch(x.era):pace(x.era));
    if (x.kind==='nest') spawn(s,'beast',events,x);
    else raid(s,x,events);
  }
  if (s.currentTurn>=f.nextBand) { spawn(s,'band',events); f.nextBand=s.currentTurn+interval(s,'band'); }
  if (s.currentTurn>=f.nextNest) { spawn(s,'nest',events); f.nextNest=s.currentTurn+interval(s,'nest'); }
}
