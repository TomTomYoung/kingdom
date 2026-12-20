// One public command per round. The forecast and the saved replay execute
// exactly the orders used in play. No snapshots from storage are trusted.
import { chooseStudy, knowledge } from '../core/chronicle.js';
import { depths } from '../systems/expedition-data.js';
import { nations, rival, sites, nameOf, underground, bosses, living, known, troops, contested,
  controls, pathTo, hp, createPass, lastTurn } from './pass-world.js';
import { collect, ship, enact, heal, hasBuilding, buildBlock, seals, policies, projects, studies } from './pass-economy.js';

export const activeParty = p => !!p.location;
export const roleText = {
  guide:['案内人','対守護者＋18、被害半減'], bow:['弓兵','友軍と同行時に攻撃＋9'],
  shield:['戦士','戦闘被害を8軽減'], siege:['弩砲','攻城時に攻撃＋20']
};
export function canOperate(s,p) {
  return !s.broken && s.cleared===2 && ['gate','sluice'].includes(p.location)
    && !contested(s,p.location) && !troops(s,'gate',rival(p.ownerId)).length;
}
export function power(s,p,kind='field') {
  const u=s.units[p.leaderUnitId], side=p.ownerId;
  let n=Math.max(u.meleeStrength,u.rangedStrength)+6+Math.min(6,p.victories*2);
  n+=7*hasBuilding(s,side,'forge')+5*known(s,side,'青銅加工');
  if(p.job==='bow')n+=9*known(s,side,'術式記述')+9*(troops(s,p.location,side).length>1);
  if(kind==='guardian' && p.job==='guide') n+=18;
  if(kind==='siege' && p.job==='siege') n+=20;
  return n;
}
export function routeError(s,p,to) {
  if(!p?.location)return '負傷して帰還中です';
  if(!Object.hasOwn(sites,to))return '目的地を確認してください';
  if(to===p.location)return '';
  if(underground.includes(to)&&!known(s,p.ownerId,'狩猟団'))return '文化「狩猟団」を習得すると入れます';
  if(to==='gate'&&s.cleared<2)return '地下2層で青銅の番犬を倒してください';
  if(!pathTo(s,p.ownerId,p.location,to))return '手前の守護者を倒して通路を確保してください';
  return '';
}
export function startOfWar(s) {
  return {scout:7,regent:5,sovereign:3}[s.level]+(s.seed%3);
}
export function enemyPlan(s) {
  const k=s.realms.dusk, start=startOfWar(s), t=s.turn, orders={};
  const resistance=troops(s,'mine','dawn').length;
  const exposed=!troops(s,'dawn','dawn').length;
  const gateHeld=troops(s,'gate','dawn').length;
  for(const p of Object.values(s.parties).filter(p=>p.ownerId==='dusk' && p.location)) {
    if(contested(s,p.location)){orders[p.id]='hold';continue;}
    if(t<start+(p.id==='y'?1:p.id==='z'?3:0)){orders[p.id]='hold';continue;}
    const threatened=troops(s,'farm','dawn').length || troops(s,'dusk','dawn').length;
    let goal='mine';
    if(threatened && (p.id==='z'||p.id==='w'||p.location==='dusk'))goal='dusk';
    // Avoid feeding every reserve into a fortified mine. A column that
    // has taken the bridge follows through even after the defenders split.
    else if((p.id==='z' || (p.id==='w' && s.level==='sovereign')) &&
        (resistance>=2 || ['bridge','east','tower','west','pine'].includes(p.location)) &&
        !controls(s,'dusk','mine') && p.location!=='mine')
      goal=controls(s,'dusk','tower')?'dawn':'tower';
    else if(p.location==='dawn')goal='dawn';
    else if(p.location==='gate')goal='dawn';
    else if(controls(s,'dusk','mine')) {
      const keep=p.id==='z' && (!resistance && troops(s,'post','dawn').length);
      const flank=p.id==='y' || (gateHeld && p.id==='w');
      if(keep)goal='mine';
      else if(s.open && !flank && (exposed || !gateHeld))goal='dawn';
      else if(!controls(s,'dusk','tower'))goal='tower';
      else goal=t>21||s.open?'dawn':(flank?'tower':'mine');
    } else if(p.id==='z' && controls(s,'dusk','tower') && p.location==='tower')goal='tower';
    if(hp(s,p)<46 && p.location==='dusk') goal='hold';
    orders[p.id]=goal;
  }
  const project= !k.reinforced?'company': k.iron&&!hasBuilding(s,'dusk','forge')?'forge':'walls';
  const edict=seals(s,'dusk') ? (Object.values(s.parties).some(p=>p.ownerId==='dusk'&&p.location&&hp(s,p)<60)?'relief':null):null;
  return {orders,project,edict};
}
function logFor(s) { return message=>s.reports.push(message); }
const requireThat=(ok,reason)=>{if(!ok)throw Error(reason);};
const record=x=>!!x && typeof x==='object' && !Array.isArray(x);
function prepare(s,side,plan,log) {
  const k=s.realms[side],city=s.cities[side];
  if(plan.policy!==undefined){
    requireThat(typeof plan.policy==='string' && Object.hasOwn(policies,plan.policy),'発展方針が不正です');
    city.developmentPolicy=plan.policy;
  }
  if(plan.project!==undefined){
    requireThat(typeof plan.project==='string'&&Object.hasOwn(projects,plan.project)&&
      buildBlock(s,side,plan.project)!=='完成済み','建設目標が不正です');
    k.order=plan.project;
  }
  if(plan.goals!==undefined) {
    requireThat(record(plan.goals),'研究目標が不正です');
    for(const [track,goal] of Object.entries(plan.goals)){
      requireThat(typeof goal==='string' && Object.hasOwn(studies,goal)&&knowledge.get(goal).track===track,'研究系統が不正です');
      if(k.chronicle.goals[track]===goal)continue;
      const error=chooseStudy({scenarioId:'chronicle',chronicle:k.chronicle},{track,goal},[]);
      requireThat(!error,error);
    }
  }
  if(plan.edict!=null){
    requireThat(typeof plan.edict==='string','王令が不正です');
    enact(s,side,plan.edict,log);
  }
  if(plan.hire!==undefined){
    requireThat(plan.hire===true && k.stockpiles.gold>=32,'急造には金貨32が必要です');
    k.stockpiles.gold-=32; k.work=Math.min(60,k.work+12);
    log(city.name+'で職人を雇った。工業力＋12。');
  }
}
function commands(s,side,plan) {
  const orders=plan.orders??{};
  requireThat(record(orders),'命令の形式が不正です');
  let operator;
  for(const [id,order] of Object.entries(orders)){
    const p=s.parties[id];
    requireThat(Object.hasOwn(s.parties,id)&&p.ownerId===side&&p.location&&typeof order==='string','部隊を指示できません');
    if(order==='operate'){
      requireThat(!operator && canOperate(s,p),'水門には機室か大水門の守備隊が1隊必要です');
      operator=p;p.destination=null;
    } else if(order==='hold')p.destination=null;
    else {
      const error=routeError(s,p,order);requireThat(!error,error);
      p.destination=order===p.location?null:order;
    }
  }
  return operator;
}
function march(s,operator,log){
  const choices=new Map(),moved=new Set();
  for(const p of Object.values(s.parties)){
    if(!p.location||!p.destination||p===operator||contested(s,p.location))continue;
    const next=pathTo(s,p.ownerId,p.location,p.destination)?.[0];
    if(next)choices.set(p,next);
    else {p.destination=null;log(p.title+'の道が閉ざされた。');}
  }
  // Opposing columns cannot exchange places without a battle. Alternate
  // initiative at a crossing; all arrivals on a node fight simultaneously.
  const priority=nations[s.turn%2];
  for(const [p,to] of choices) if(p.ownerId!==priority &&
      [...choices].some(([q,step])=>q.ownerId===priority&&q.location===to&&step===p.location)) choices.delete(p);
  for(const [p,next] of choices) {
    p.location=next;s.units[p.leaderUnitId].location=next;moved.add(p.id);
    if(p.destination===next)p.destination=null;
    if(underground.includes(next))p.explored++;
  }
  return moved;
}
function hurt(s,p,n,log) {
  const u=s.units[p.leaderUnitId];
  u.hp=u.currentHp=Math.max(0,u.currentHp-n);
  if(!u.hp){
    p.recover=3;p.location=u.location=p.destination=null;
    log(p.title+'が壊滅。3ターン後に首都で再編。');
  }
}
function clash(s,at,moved,log){
  const fighters=troops(s,at), hits=new Map();
  // Focus fire on the front rank. Damage is accumulated before any loss.
  for(const p of fighters) {
    const enemies=troops(s,at,rival(p.ownerId));
    enemies.sort((a,b)=>Number(b.job==='shield')-Number(a.job==='shield') || hp(s,a)-hp(s,b));
    const target=enemies[0],cover=(!moved.has(target.id) && ['pine','tower','post'].includes(at))?8:0;
    const armor=(target.job==='shield'?8:0)+5*known(s,target.ownerId,'常備軍制');
    hits.set(target,(hits.get(target)||0)+Math.max(7,power(s,p)-armor-cover));
    p.destination=null;
  }
  log(nameOf(at)+'で交戦。'+[...hits].map(([p,n])=>p.title+' −'+n).join('、')+'。');
  for(const [p,n] of hits)hurt(s,p,n,log);
  if(!contested(s,at))for(const p of troops(s,at))p.victories++;
}
function adventure(s,at,log){
  const group=troops(s,at), index=bosses.indexOf(at);
  if(!group.length||!living(s,at)||contested(s,at))return;
  const [,guardian,relic]=depths[index];
  const hit=group.reduce((n,p)=>n+power(s,p,'guardian'),0);
  s.monsters[at]=Math.max(0,s.monsters[at]-hit);
  if(s.monsters[at]){
    for(const p of group)hurt(s,p,(index?34:24)/(p.job==='guide'?2:1),log);
    log(guardian+'に'+hit+'ダメージ。残りHP '+s.monsters[at]+'。');
    return;
  }
  const winner=group[0].ownerId;
  s.cleared=index+1;s.relics.push({name:relic,owner:winner,turn:s.turn,party:group[0].title});
  s.realms[winner].score+=3;
  for(const p of group)p.victories++;
  if(index===0) {
    s.realms[winner].progress.science+=8;
    log('「'+relic+'」を獲得。科学＋8、名声＋3。地下2層へ進める。');
  }else log('「'+relic+'」を獲得。名声＋3。機室へ進み、水門を操作できる。');
}
function occupy(s,key,log){
  const city=s.cities[key],side=troops(s,key)[0]?.ownerId;
  if(!side||contested(s,key)||city.ownerId===side)return;
  if(nations.includes(key)){
    const k=s.realms[key], n=troops(s,key).reduce((v,p)=>v+power(s,p,'siege'),0);
    k.wall=Math.max(0,k.wall-n);
    log(city.name+'が攻撃を受けた。耐久 −'+n+'。');return;
  }
  if(city.ownerId)s.realms[city.ownerId].cityIds=s.realms[city.ownerId].cityIds.filter(id=>id!==key);
  city.ownerId=side;s.realms[side].cityIds.push(key);
  log(s.realms[side].name+'が'+nameOf(key)+'を占領。');
}
function result(s){
  const down=nations.filter(side=>!s.realms[side].wall);
  if(down.length)return {winner:down.length===2?null:rival(down[0]),reason:down.length===2?'両首都陥落':'首都陥落'};
  if(s.turn===lastTurn) {
    const diff=s.realms.dawn.score-s.realms.dusk.score;
    return {winner:diff===0?null:diff>0?'dawn':'dusk',reason:'30ターンの名声'};
  }
  return null;
}
export function resolvePass(original,plan={}) {
  requireThat(!original.result,'決着した戦役です');
  requireThat(record(plan)&&Object.keys(plan).every(k=>['goals','policy','project','hire','orders','edict','shatter'].includes(k)),'不正な命令です');
  const s=structuredClone(original), ai=enemyPlan(s);
  s.reports=[];
  const log=logFor(s);
  prepare(s,'dawn',plan,log);prepare(s,'dusk',ai,log);
  const operator=commands(s,'dawn',plan);
  commands(s,'dusk',ai);
  if(plan.shatter!==undefined) {
    requireThat(plan.shatter===true && !operator && s.open && !s.broken &&
      s.relics.some(r=>r.name===depths[1][2]&&r.owner==='dawn'),'今は盃を砕けません');
    s.open=false;s.broken=true;
    log('潮読みの盃を砕いた。鉄嶺側の参道は永久に水没した。');
  }
  if(operator){
    s.open=!s.open;
    log(operator.title+(s.open?'が水を抜いた。両軍が2手で山脈を横断できる。':'が参道を水没させた。鉄嶺側の通路を封鎖。'));
  }
  const recovering=Object.values(s.parties).filter(p=>!p.location);
  const moved=march(s,operator,log);
  s.arrivals=Object.fromEntries([...moved].map(id=>[id,s.parties[id].location]));
  for(const key of Object.keys(sites)){
    const fight=contested(s,key)||living(s,key);
    if(contested(s,key))clash(s,key,moved,log);
    else if(living(s,key))adventure(s,key,log);
    if(s.cities[key])occupy(s,key,log);
    if(!fight)for(const p of troops(s,key)){
      if(moved.has(p.id)||p===operator)continue;
      const care=known(s,p.ownerId,'治癒術')?12:0;
      const rest=key===p.ownerId?32:controls(s,p.ownerId,key)?12:0;
      heal(s,p,rest+care);
    }
  }
  for(const p of recovering) if(--p.recover===0){
    p.location=s.units[p.id].location=p.ownerId;
    heal(s,p,100);log(p.title+'が'+nameOf(p.ownerId)+'で再編を完了。');
  }
  ship(s,log);
  // Check simultaneous capital losses before construction can repair a ruin.
  const destroyed=nations.some(side=>!s.realms[side].wall);
  if(!destroyed)for(const side of nations)collect(s,side,log);
  s.result=result(s);
  if(s.result)log(s.result.reason+'で'+(s.result.winner?s.realms[s.result.winner].name+'が勝利。':'引き分け。'));
  s.history.push({turn:s.turn,plan:structuredClone(plan),messages:s.reports,scores:nations.map(side=>s.realms[side].score)});
  if(!s.result)s.turn++;
  return s;
}

export function packPass(s){
  return JSON.stringify({version:1,level:s.level,seed:s.seed,rounds:s.history.map(h=>h.plan)});
}
export function restorePass(raw) {
  requireThat(typeof raw==='string'&&raw.length<=64000,'戦役の記録が不正です');
  const data=JSON.parse(raw);
  requireThat(data?.version===1 && Array.isArray(data.rounds)&&data.rounds.length<=lastTurn&&
    Number.isInteger(data.seed)&&typeof data.level==='string','未対応の戦役記録です');
  return data.rounds.reduce(resolvePass,createPass(data.level,data.seed));
}

// Playable mid-game built only from ordinary player commands.
export function opening() {
  const commandsByTurn={
    1:{policy:'culture',project:'company',orders:{b:'tower'}},
    4:{orders:{a:'altar'},policy:'balanced'},
    7:{orders:{a:'pool'}},10:{orders:{a:'sluice'}}
  };
  let s=createPass();
  while(s.turn<16 && !s.result)s=resolvePass(s,commandsByTurn[s.turn]??{});
  return s;
}
