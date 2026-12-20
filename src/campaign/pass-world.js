// Roads cost one completed round per edge. This graph is shared by orders,
// blockades, convoys, forecasts and the route painted on the field.
import { depths } from '../systems/expedition-data.js';
import { createParty } from '../models/party.js';
import { createUnit } from '../models/unit.js';
import { createCity } from '../models/city.js';
import { createKingdom } from '../models/kingdom.js';
import { initialChronicle } from '../core/chronicle.js';
import { LIMIT } from '../systems/crown.js';

export const lastTurn = LIMIT;
export const nations = ['dawn','dusk'];
export const rival = side => side === 'dawn' ? 'dusk' : 'dawn';
export const sites = {
  dawn:  [108,291,'暁都','首都。攻め落とされると敗北。'],
  pine:  [155,161,'松林砦','北道を守る砦。守備時の被害 −8。'],
  west:  [286,101,'西峠','山道の西端。銀塔まで1手。'],
  tower: [426,76,'白銀の塔','占領中は毎ターン名声＋1。守備時の被害 −8。'],
  east:  [565,101,'東峠','山道の東端。銀塔まで1手。'],
  post:  [685,161,'関所','鉄嶺の北の守り。守備時の被害 −8。'],
  mine:  [712,291,'鉄嶺','占領中は毎ターン名声＋1。3ターンごとに鉄を首都へ発送。'],
  ford:  [822,221,'浅瀬','東岸へ渡る唯一の浅瀬。輸送隊も通る。'],
  farm:  [933,263,'麦野','夕映王国の前線。敵都まで1手。'],
  bridge:[770,68,'吊橋','夕映軍の迂回路。鉄嶺を避けて東峠へ向かえる。'],
  dusk:  [982,127,'黄昏都','夕映王国の首都。陥落させると即勝利。'],
  gate:  [415,303,'大水門','開通すると両国とも暁都と鉄嶺を2手で往来できる。'],
  cave:  [121,522,depths[0][0],'狩猟団で入場。奥の祭壇を守る岩鬼を討つ。'],
  altar: [318,555,'骨笛の祭壇',depths[0][1]+'を倒すと地下2層への階段が開く。'],
  pool:  [542,555,depths[1][0],depths[1][1]+'を倒して盃を取り、大水門へ進む。'],
  sluice:[745,511,'水門機室','水門の南側。ここからも開閉命令を出せる。']
};
export const nameOf = key => sites[key][2];
export const underground = ['cave','altar','pool','sluice'];
export const roads = [
  ['dawn','pine','west','tower','east','post','mine','ford','farm','dusk'],
  ['dawn','gate','mine'], ['dawn','cave','altar','pool','sluice','gate'], ['ford','bridge','east']
];
export const edges = roads.flatMap((route,line)=>route.slice(1).map((to,i)=>[route[i],to,line]));
export const bosses = ['altar','pool'];
export const living = (s,key) => bosses.includes(key) && s.monsters[key]>0;
export const known = (s,side,key) => s.realms[side].chronicle.completed.includes(key);
export const troops = (s,key,side) => Object.values(s.parties).filter(p=>p.location===key && (!side || side===p.ownerId));
export const contested = (s,key) => nations.every(side=>troops(s,key,side).length);
export const hp = (s,p) => s.units[p.leaderUnitId].currentHp;
export const controls = (s,side,key) => s.cities[key]?.ownerId===side && !contested(s,key);
export const controller = (s,key) => s.cities[key]?.ownerId ?? null;
export function edgeOpen(s,[a,b,line],side,freight=false) {
  if (line===0 || line===3) return true;
  if (line===1) return s.open || (a==='dawn' && s.cleared===2);
  if (freight || !known(s,side,'狩猟団')) return false;
  return (a!=='altar' || s.cleared>=1) && (!['pool','sluice'].includes(a) || s.cleared>=2);
}

// A path excludes its starting vertex. Never sneak around a closed gate through
// dungeon rooms or walk past a living guardian. Combat can stop the next step.
export function pathTo(s,side,from,to,freight=false) {
  if (!sites[from] || !Object.hasOwn(sites,to)) return null;
  const queue=[[from,[]]],seen=new Set([from]);
  for (const [at,path] of queue) {
    if (at===to) return path;
    if (at!==from && !freight && living(s,at)) continue;
    for (const edge of edges) {
      const [a,b]=edge, next=a===at?b:b===at?a:null;
      if (!next || seen.has(next) || !edgeOpen(s,edge,side,freight)) continue;
      if (freight && (troops(s,next,rival(side)).length || controller(s,next)===rival(side))) continue;
      if (!underground.includes(from) && !underground.includes(to) && underground.includes(next)) continue;
      seen.add(next); queue.push([next,[...path,next]]);
    }
  }
  return null;
}
export const levels = { scout:'騎士', regent:'国王', sovereign:'覇王' };
export function enlist(s,id,side,title,type,job) {
  const unit=createUnit(id,side,type,side);
  unit.partyId=id;
  s.units[id]=unit;
  s.realms[side].unitIds.push(id);
  const p=createParty(id,side,[id],side);
  Object.assign(p,{title,job,destination:null,recover:0,victories:0,explored:0});
  s.parties[id]=p;
}
export function createPass(level='regent',seed=117) {
  if (typeof level!=='string'||!Object.hasOwn(levels,level)||!Number.isInteger(seed)||seed<1||seed>999999)
    throw Error('難易度または戦場番号が不正です');
  const s={version:1, level, seed, turn:1, result:null, open:false, cleared:0,
    monsters:{altar:56,pool:78}, relics:[], cities:{}, parties:{}, units:{}, realms:{}, wagons:[], history:[], reports:[]};
  for (const side of nations) {
    const k=createKingdom(side,side==='dawn'?'黎明王国':'夕映王国',[side],side==='dawn'?'human':'ai');
    s.realms[side]=Object.assign(k,{score:0,iron:0,delivered:0,work:0,chronicle:initialChronicle(),
      order:'walls',used:[],wall:72,reinforced:false});
    k.stockpiles.gold=12;
    k.chronicle.goals={T:'工学',M:'治癒術',C:'常備軍制'};
    s.cities[side]=Object.assign(createCity(side,side,side,nameOf(side)),{developmentPolicy:'balanced'});
  }
  for (const key of ['tower','mine']) s.cities[key]=createCity(key==='mine'?'dawn':null,key,key,nameOf(key));
  s.realms.dawn.cityIds.push('mine');
  enlist(s,'a','dawn','燈火隊','洞窟案内人','guide');
  enlist(s,'b','dawn','若葉隊','archer','bow');
  enlist(s,'c','dawn','白盾隊','warrior','shield');
  enlist(s,'x','dusk','赤槍隊','warrior','shield');
  enlist(s,'y','dusk','梟弓隊','archer','bow');
  enlist(s,'z','dusk','夕星隊','warrior','shield');
  s.parties.c.location=s.units.c.location='mine';
  return s;
}
