import { grant } from '../systems/items.js';
// A floor belongs to the realm. A run owns its orders and pack, never a copy
// of a unit, HP, movement, or attacks. An occupied encounter lives on its run
// until released to the floor (retreat or rescue).
import { isChronicle, entranceOf } from '../core/chronicle.js';
import { SeededRng } from '../core/rng.js';
import { occupiesMapTile } from '../models/party.js';
import { Hex } from '../world/hex.js';
import { validatePartyPath } from './movement-system.js';
import { passages, floorRooms, cargoNames } from './expedition-data.js';
import { benefits, collect, delivery, duel, entryCost, entryError, expeditionSeed, fight, floorLimit, recover, trap } from './expedition.js';

export const runs = state => Object.values(state.chronicle?.dungeon?.runs ?? {});
export const neighbors = room => passages.flatMap(([a,b])=>a===room?[b]:b===room?[a]:[]);
export const stranded = r => r.encounter?.kind==='stranded';
export const battling = r => ['keeper','beast'].includes(r.encounter?.kind);
export const modes = { manual:'手動', route:'経路指定', scout:'偵察', relic:'遺物回収', hunt:'守護者討伐', support:'援護・救出' };
export const defaultOrders = () => ({mode:'manual',route:[],partner:0,priority:2,hp:30,food:1,rescue:false,ship:''});
export const floorOf = (state,r) => state.chronicle.dungeon.floors[r.floor];
export const occupant = (state,r,i) => runs(state).find(x=>x.floor===r.floor&&x.room===i&&x.encounter);
export function capacity(state) {
  const facilities=Object.values(state.cities).filter(c=>!state.unified||c.ownerId===state.chronicle.ownerId).flatMap(c=>c.buildings);
  return 2+Number(facilities.includes('入口管理所'))+Number(facilities.includes('地下輸送路'));
}
export function supplies(state,r) {
  const b=benefits(state,state.parties[r.partyId]);
  // Exploration equipment stays fixed. Rescue services and appraisal are live.
  const result={...r.kit};
  for(const k of ['rescue','recovery','trade','biology','science','mana','contract','relic','culture','exhibit'])
    result[k]=b[k]??0;
  return result;
}
export function visible(state,r,i) {
  return floorOf(state,r).visited.includes(i) || runs(state).some(a=>a.floor===r.floor &&
    (a.kit.sight===2 || (a.kit.sight===1 && neighbors(a.room).includes(i))));
}
function end(p) {
  Object.assign(p,{movementRemaining:0,attacksRemaining:0,activationState:'ended',reactionCharges:0});
}
function arrive(d,r,floor) {
  if(!d.floors[floor]){
    const visit=d.visits[floor]=(d.visits[floor]??0)+1;
    d.floors[floor]={visit,visited:[0],enemies:{},assisted:{},rng:{},cleared:false};
  }
  Object.assign(r,{floor,visit:d.floors[floor].visit,room:0,encounter:null,pending:null,contact:0});
}
function start(state,party,floor) {
  const d=state.chronicle.dungeon,kit=benefits(state,party);
  const r={id:d.next++,partyId:party.id,start:state.currentTurn,kit,
    food:kit.food-entryCost(floor,kit),cargo:[],secured:[],camped:false,
    orders:defaultOrders(),held:false,paused:0,notice:'',lastAttack:0};
  d.runs[party.id]=r;
  arrive(d,r,floor);
  party.deployment='dungeon';
  end(party);
  return r;
}
// The replay boundary is captured once, before survey or after v1 validation.
// Keep history out of it. Logs remain at their original public locations.
export function initializeDungeon(state) {
  const c=state.chronicle,old=c.dungeon;
  const checkpoint=state.unified?'':JSON.stringify({...state,commandLog:[],eventLog:[]});
  const d=c.dungeon={version:2,checkpoint,commandOffset:state.commandLog.length,eventOffset:state.unified?0:state.eventLog.length,
    next:1,runs:{},lastOrders:{},visits:{},floors:{},queue:[],receipts:[],cleared:old?.cleared??0,relics:old?.relics??[]};
  if(old?.run){
    const o=old.run, r=start(state,state.parties[o.partyId],o.floor),f=d.floors[o.floor];
    for(const k of ['food','cargo','secured','pending','encounter','camped','room']) r[k]=o[k];
    f.visited=o.visited;
    f.cleared=f.visited.includes(7)&&!(o.room===7&&o.encounter);
    if(o.encounter){
      r.contact=state.currentTurn;
      r.legacyRng=state.rng.expedition;
      if(stranded(r)&&['keeper','beast'].includes(floorRooms(r.floor)[r.room])){
        const entry=state.eventLog.findLastIndex(e=>e.type==='RoomExplored');
        const hits=state.eventLog.slice(entry+1).filter(e=>e.type==='ExpeditionAttack');
        if(hits.length)r.abandoned={kind:hits[0].kind,hp:hits.at(-1).remaining,
          maxHp:hits[0].remaining+hits[0].damage,heavy:hits.length%2===1};
      }
    }
  }
  delete state.rng.expedition;
}
function draw(state,r,purpose,max){
  const f=floorOf(state,r), key=r.room+'-'+purpose;
  let seed=expeditionSeed(state.seed);
  for(const n of [r.floor,r.visit,r.room,purpose]) seed=Math.imul(seed^n,0x01000193)>>>0;
  const rng=SeededRng.fromJSON(r.legacyRng??f.rng[key]??new SeededRng(seed||1));
  const result=rng.integer(max);
  if(r.legacyRng) r.legacyRng=rng.toJSON();
  else f.rng[key]=rng.toJSON();
  return result;
}
function step(state,r,i,events) {
  const p=state.parties[r.partyId],f=floorOf(state,r),fresh=!f.visited.includes(i);
  if(!neighbors(r.room).includes(i)||p.movementRemaining<1) return '隣接する部屋へ移動力1が必要です';
  if(occupant(state,r,i))return '他隊が対処中です。隣の部屋から援護・救出できます';
  if(fresh&&!r.food)return '未調査の部屋には食料1が必要です';
  r.room=i; p.movementRemaining--; p.hasMoved=true;
  const kind=floorRooms(r.floor)[i];
  events.push({type:fresh?'RoomExplored':'RoomCrossed',kind,room:i});
  if(fresh){
    r.food--; f.visited.push(i);
    if(kind==='trap')r.encounter={kind};
    else if(kind==='beast'||kind==='keeper'){
      const hp=(kind==='keeper'?42:16)+r.floor*(kind==='keeper'?14:8)+draw(state,r,1,6);
      r.encounter={kind,hp,maxHp:hp,heavy:false};
    }else if(kind==='well') recover(state,p,25+r.kit.healing);
    else collect(r,r.kit,events);
  }else if(f.enemies[i]){
    r.encounter=f.enemies[i];delete f.enemies[i];
  }
  if(r.encounter)r.contact=state.currentTurn;
}
function strike(state,r,guard,events,helper=null){
  const f=floorOf(state,r), enemy=r.encounter;
  const attacker=helper??r, p=state.parties[attacker.partyId];
  const bonus=helper?assistDamage(state,helper,r):0;
  p.hasAttacked=true;end(p);
  if(helper){
    f.assisted[r.room]=state.currentTurn;
    events.push({type:'ExpeditionAssisted',leader:r.partyId,damage:bonus});
  }else r.lastAttack=state.currentTurn;
  const start=events.length;
  fight(state,state.parties[r.partyId],r,r.kit,guard,events,n=>draw(state,r,2,n),bonus,helper&&state.parties[helper.partyId]);
  if(helper){
    for(let i=start;i<events.length;i++)
      Object.assign(events[i],{partyId:r.partyId,runId:r.id,supportPartyId:helper.partyId});
    if(!r.encounter)r.notice='';
  }
  if(stranded(r)) r.abandoned={...enemy,heavy:!enemy.heavy};
  if(!r.encounter){
    delete r.legacyRng;
    if(enemy.kind==='keeper')f.cleared=true;
  }
}
export const assistDamage=(s,helper,r)=>Math.max(1,Math.floor(duel(s,s.parties[helper.partyId],r,helper.kit,false).damage/2));
export function supportAction(state,r,other) {
  if(!other||r.floor!==other.floor||!neighbors(r.room).includes(other.room)||r.encounter||r.pending)return null;
  if(stranded(other))return r.food>=2?'extract':null;
  if(battling(other)&&other.lastAttack===state.currentTurn&&floorOf(state,other).assisted[other.room]!==state.currentTurn)return 'assist';
  return null;
}
function withdraw(state,r,action,events){
  const d=state.chronicle.dungeon,p=state.parties[r.partyId],b=supplies(state,r);
  const report=delivery(r,b,action);
  const k=state.kingdoms[p.ownerId];
  if(report.fee>k.stockpiles.gold)return '救助費用が不足しています';
  k.stockpiles.gold-=report.fee;
  if(action==='rescue'||action==='evacuate'||action==='extract')recover(state,p,action==='rescue'?30+b.recovery:5);
  const left=r.abandoned??(!stranded(r)&&r.encounter);
  if(left)floorOf(state,r).enemies[r.room]=left;
  end(p); p.deployment='returning';
  d.queue.push({runId:r.id,partyId:p.id,turn:state.currentTurn});
  const receipt={runId:r.id,partyId:p.id,floor:r.floor,action,...report};
  d.receipts.push(receipt);
  events.push({type:'ExpeditionReturned',...receipt});
  if(!['manual','route','support'].includes(r.orders.mode))d.lastOrders[p.id]=r.orders;
  delete d.runs[p.id];
}
function place(state,entry,key,events){
  const d=state.chronicle.dungeon,p=state.parties[entry.partyId];
  delete p.deployment;p.location=key;
  for(const id of p.unitIds)state.units[id].location=key;
  d.queue.splice(d.queue.indexOf(entry),1);
  events.push({type:'ExpeditionDeployed',...entry,turn:state.currentTurn,tileKey:key});
}
export function deploymentTiles(state,entry) {
  if(entry.turn>=state.currentTurn)return [];
  const p={...state.parties[entry.partyId],deployment:null,activationState:'ready'};
  p.movementRemaining=p.movementMaximum;
  const hex=Hex.fromKey(entranceOf(state)),tiles=Array.from({length:6},(_,i)=>hex.neighbor(i).key)
    .filter(key=>validatePartyPath(state,p,[key]).ok);
  if(!Object.values(state.parties).some(o=>occupiesMapTile(o)&&o.location===entranceOf(state))) tiles.unshift(entranceOf(state));
  return tiles;
}
export function creditExpeditions(state,events){
  const d=state.chronicle?.dungeon;
  if(d?.version!==2)return;
  for(const report of d.receipts){
    const k=state.kingdoms[state.parties[report.partyId].ownerId];
    k.stockpiles.gold+=report.gold;k.stockpiles.mana+=report.mana;
    k.progress.science+=report.science;k.progress.culture+=report.culture;
    for(const x of report.items)if(x.kind==='relic'&&!d.relics.includes(x.floor)){
      d.relics.push(x.floor);
      grant(state,k.id,'relic'+x.floor,events,'迷宮から搬出');
    }
    events.push({type:'ExpeditionCredited',...report});
  }
  d.receipts=[];
}
export function closeFloors(state,events){
  const d=state.chronicle?.dungeon;
  if(d?.version!==2)return;
  for(const key of Object.keys(d.floors))if(!runs(state).some(r=>r.floor===Number(key)))delete d.floors[key];
  if(d.queue.length&&!Object.values(state.parties).some(p=>occupiesMapTile(p)&&p.location===entranceOf(state)))
    place(state,d.queue[0],entranceOf(state),events);
}
const integer=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function validOrders(state,r,o){
  if(!exact(o,Object.keys(defaultOrders()))||typeof o.mode!=='string'||!Object.hasOwn(modes,o.mode)||!integer(o.priority,1,4)||
    !integer(o.hp,0,100)||!integer(o.food,0,20)||typeof o.rescue!=='boolean'||typeof o.ship!=='string'||(o.ship&&!Object.hasOwn(cargoNames,o.ship)))return false;
  if(!integer(o.partner,0,Number.MAX_SAFE_INTEGER))return false;
  if(!Array.isArray(o.route)||o.route.length>32||(o.mode==='route')!==!!o.route.length)return false;
  if(!o.route.every((n,i)=>neighbors(i?o.route[i-1]:r.room).includes(n)))return false;
  if(o.mode!=='support')return o.partner===0;
  let next=o.partner;
  const seen=new Set([r.id]);
  while(next){
    const a=runs(state).find(x=>x.id===next);
    if(!a||seen.has(a.id))return false;
    seen.add(a.id);next=a.orders.partner;
  }
  return seen.size>1;
}
const aimed=['explore','replace','ship','assist','extract','orders','deploy','enter'];
export function expeditionPayload(state,partyId,action,target){
  const p={partyId,action},d=state.chronicle?.dungeon,r=d?.runs?.[partyId];
  if(aimed.includes(action))p.target=target;
  if(action==='deploy')p.runId=d?.queue.find(x=>x.partyId===partyId)?.runId;
  else if(r)Object.assign(p,{runId:r.id,floor:r.floor,visit:r.visit});
  return p;
}
function execute(state,party,p,events,auto){
  const {partyId,action,target}=p,c=state.chronicle,d=c.dungeon,r=d?.runs?.[partyId];
  const order=expeditionPayload(state,partyId,action,target);
  if(!exact(p,Object.keys(order))||p.runId!==order.runId||p.floor!==order.floor||p.visit!==order.visit)
    return '現在の遠征と階を指定してください';
  if(!r){
    if(action==='deploy'){
      const entry=d?.queue.find(x=>x.partyId===partyId);
      if(!entry||!deploymentTiles(state,entry).includes(target))return '復帰できる空きマスを選んでください';
      return place(state,entry,target,events);
    }
    const err=entryError(state,party);
    if(err)return err;
    if(action==='survey'&&!d){
      initializeDungeon(state);
      events.push({type:'DungeonDiscovered',partyId,tileKey:entranceOf(state)});return;
    }
    if(action!=='enter'||!d||!integer(target,1,floorLimit(c)))return '調査済みの入口から開通した階を選んでください';
    if(runs(state).length>=capacity(state))return '遠征枠が満員です';
    const a=start(state,party,target);
    events.push({type:'ExpeditionStarted',partyId,runId:a.id,floor:target,food:a.food});return;
  }
  if(action==='hold'&&(stranded(r)||r.pending||r.encounter?.kind==='trap')){
    r.held=!r.held;
    events.push({type:'ExpeditionHeld',held:r.held});
    return;
  }
  r.held=false;
  if(stranded(r)){
    if(!['rescue','evacuate'].includes(action))return '救出方法を選んでください';
    return withdraw(state,r,action,events);
  }
  r.notice='';
  if(action==='orders'){
    if(!validOrders(state,r,target))return '作戦と経路、援護先を確認してください';
    r.orders=structuredClone(target);r.paused=0;
    events.push({type:'ExpeditionOrders',mode:target.mode});return;
  }
  if(action==='resume'&&r.orders.mode!=='manual'){r.paused=0;return}
  if(!auto)r.paused=state.currentTurn;
  if(!r.encounter){
    if(action==='ship'&&r.secured.length<r.kit.freight&&integer(target,0,r.cargo.length-1)){
      const [item]=r.cargo.splice(target,1);r.secured.push(item);
      if(r.pending){r.cargo.push(r.pending);r.pending=null}
      events.push({type:'LootSecured',...item});return;
    }
    if(r.pending){
      if(action==='replace'&&integer(target,0,r.cargo.length-1))r.cargo[target]=r.pending;
      else if(action!=='leave')return '積荷を整理してください';
      r.pending=null;events.push({type:'LootSorted',action});return;
    }
  }
  if(party.activationState!=='ready'||party.attacksRemaining<1)return '行動済みです。次の手番に進んでください';
  if(action==='wait'&&!battling(r)){end(party);return}
  if(r.encounter){
    if(action==='flee')return withdraw(state,r,action,events);
    if(battling(r)&&['attack','guard'].includes(action))return strike(state,r,action==='guard',events);
    if(r.encounter.kind==='trap'&&['disarm','avoid'].includes(action)&&party.movementRemaining>=1){
      const err=trap(state,party,r,r.kit,action==='avoid',events,n=>draw(state,r,3,n));
      if(err)return err;
      delete r.legacyRng;
      party.movementRemaining--;return;
    }
    return '遭遇を解決するか次の手番へ進んでください';
  }
  if(action==='assist'||action==='extract'){
    const other=runs(state).find(a=>a.id===target);
    if(supportAction(state,r,other)!==action)return '援護・救出の条件を満たしていません';
    if(action==='assist')return strike(state,other,false,events,r);
    r.food-=2;end(party);
    return withdraw(state,other,'extract',events);
  }
  if(party.movementRemaining<1)return '次の手番に移動力が回復します';
  if(action==='explore'){
    const err=step(state,r,target,events);
    if(!err&&r.orders.mode==='route'){
      if(r.orders.route[0]===target)r.orders.route.shift();
      else r.orders.route=[];
      if(!r.orders.route.length){r.orders.mode='manual';r.notice='指定経路の終点です。次の指示を選んでください'}
    }
    return err;
  }
  if(action==='return'||(action==='analyze'&&c.completed.includes('遺物解析')&&[...r.cargo,...r.secured].some(x=>x.kind==='relic')))
    return withdraw(state,r,action,events);
  if(action==='camp'&&r.kit.camp&&!r.camped){
    recover(state,party,35+r.kit.healing);r.camped=true;end(party);
    events.push({type:'ExpeditionCamped'});return;
  }
  if(action==='descend'&&r.room===7&&floorOf(state,r).cleared&&r.floor<floorLimit(c)&&r.food>=2){
    r.food--;arrive(d,r,r.floor+1);end(party);
    if(r.orders.mode==='route')r.orders=defaultOrders();
    events.push({type:'FloorEntered',floor:r.floor});return;
  }
  return '現在は実行できない遠征指示です';
}
export function resolveSortie(state,playerId,p,events,auto=false){
  const party=Object.hasOwn(state.parties,p.partyId)&&state.parties[p.partyId];
  if(!isChronicle(state)||!state.turnFlowVersion||!party||party.ownerId!==playerId||party.status!=='active')return '年代記で自国の活動部隊を選んでください';
  const i=events.length,r=state.chronicle.dungeon?.runs?.[party.id];
  const error=execute(state,party,p,events,auto);
  if(error)return error;
  if(r){
    if(stranded(r))end(party);
    for(let j=i;j<events.length;j++)events[j]={partyId:party.id,runId:r.id,floor:r.floor,visit:r.visit,...events[j]};
  }
}
