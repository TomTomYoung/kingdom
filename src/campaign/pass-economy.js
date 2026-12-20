import { settleStudies, knowledge, active } from '../core/chronicle.js';
import { developmentPolicies } from '../systems/city-development.js';
import { EDICTS, sealTurns } from '../systems/crown.js';
import { known, troops, nameOf, pathTo, controls, nations, rival, enlist, hp } from './pass-world.js';

export const policies=developmentPolicies;
export const studies={
  工学:'工業生産＋2。城壁の上限＋30。',
  青銅加工:'全隊の対人攻撃＋5。',
  治癒術:'待機回復＋12。前線でも回復できる。',
  術式記述:'弓隊の攻撃＋9。',
  常備軍制:'全隊が受ける戦闘被害を5軽減。',
  市場と広場:'輸送成功時の名声＋2、金貨＋8。'
};
export const projects={
  walls:['城壁',16,'首都の耐久＋36。上限に達すると工業力を貯める。'],
  company:['増援',30,'一度だけ第4隊を編成。金貨18を消費。'],
  forge:['鍛冶場',22,'鉄1で全隊の攻撃＋7。完成後は城壁に切替。'],
  market:['市庭',18,'金貨収入＋3。完成後は城壁に切替。']
};
export const edicts=EDICTS;
export const seals=(s,side)=>sealTurns.filter(t=>t<=s.turn).length-s.realms[side].used.length;
export const wallCap=(s,side)=>132+30*known(s,side,'工学');
export const hasBuilding=(s,side,key)=>s.cities[side].buildings.includes(key);
export function rates(s,side,policy=s.cities[side].developmentPolicy) {
  const focus=policies[policy].focus, city=s.cities[side], size=Math.floor(city.population/3);
  const income={food:2,production:3+size+2*known(s,side,'工学'),science:2,culture:2,
    mana:0,gold:2+size+3*hasBuilding(s,side,'market')};
  if (focus) {
    income[focus]+=focus==='food'?4:2;
    if (focus!=='production') income.production--;
    else income.culture--;
  }
  return income;
}
export function enact(s,side,id,log) {
  const k=s.realms[side];
  if (!Object.hasOwn(edicts,id)||seals(s,side)<1) throw Error('王印が足りません');
  k.used.push(id);
  if(id==='treasury') k.stockpiles.gold+=84;
  if(id==='academy'){k.progress.science+=14;k.stockpiles.mana+=10;}
  if(id==='relief') for(const p of Object.values(s.parties)) {
    if (p.ownerId===side && p.location) heal(s,p,24);
  }
  log(k.name+'が王令「'+edicts[id].name+'」を発令。');
}
export function heal(s,p,n) {
  const u=s.units[p.leaderUnitId];
  u.hp=u.currentHp=Math.min(u.maxHp,hp(s,p)+n);
}
export function buildBlock(s,side,id) {
  const k=s.realms[side];
  if(id==='company' && k.reinforced || hasBuilding(s,side,id)) return '完成済み';
  if(id==='company' && k.stockpiles.gold<18) return '金貨18が必要';
  if(id==='forge' && !k.iron) return '鉄1の到着待ち';
  if(id==='walls' && k.wall>=wallCap(s,side)) return '耐久上限';
  return '';
}
export function collect(s,side,log) {
  const k=s.realms[side], city=s.cities[side], r=rates(s,side), c=k.chronicle;
  city.foodStorage+=r.food;
  if(city.foodStorage>=14+city.population*3) {
    city.foodStorage-=14+city.population*3;city.population++;
    log(city.name+'の人口が'+city.population+'に増加。');
  }
  k.progress.science+=r.science;k.progress.culture+=r.culture;
  k.stockpiles.gold+=r.gold;k.stockpiles.mana+=r.mana;
  const events=[];
  settleStudies({chronicle:c},k,events);
  for(const e of events) if(side==='dawn') log('「'+e.name+'」を習得。'+(studies[e.name]||''));
  // Continue idle branches, keeping partial progress when a goal is changed.
  for(const goal of Object.keys(studies)){
    const t=knowledge.get(goal).track;
    if(!active(c,t)&&!c.completed.includes(goal)) c.goals[t]=goal;
  }
  k.work=Math.min(60,k.work+r.production);
  const id=k.order, [name,cost]=projects[id];
  if(k.work<cost||buildBlock(s,side,id)) return;
  k.work-=cost;
  if(id==='walls') k.wall=Math.min(wallCap(s,side),k.wall+36);
  else if(id==='company'){
    k.stockpiles.gold-=18;k.reinforced=true;
    enlist(s,side==='dawn'?'d':'w',side,side==='dawn'?'青銅隊':'朱鷺隊','ballista','siege');
  } else {
    if(id==='forge') k.iron--;
    city.buildings.push(id);
  }
  k.order='walls';
  log(city.name+'で'+name+'が完成。');
}

export function ship(s,log) {
  for(const side of nations) {
    const k=s.realms[side];
    if(controls(s,side,'tower'))k.score++;
    if(controls(s,side,'mine')){
      k.score++;
      if(s.turn%3===0) s.wagons.push({owner:side,at:'mine',start:s.turn});
    }
  }
  s.wagons=s.wagons.filter(w=>{
    const side=w.owner,k=s.realms[side];
    if(troops(s,w.at,rival(side)).length || s.cities[w.at]?.ownerId===rival(side)){
      log(nameOf(w.at)+'で'+k.name+'の輸送隊が失われた。');return false;
    }
    if(w.start===s.turn)return true;
    const route=pathTo(s,side,w.at,side,true);
    if(!route?.length)return true;
    w.at=route[0];
    if(w.at!==side)return true;
    const bonus=known(s,side,'市場と広場');
    k.iron++;k.delivered++;k.score+=bonus?4:2;k.stockpiles.gold+=bonus?12:4;
    log(nameOf(side)+'に鉄が到着。名声＋'+(bonus?4:2)+'。');return false;
  });
}
