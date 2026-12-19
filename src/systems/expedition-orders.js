import { duel, members } from './expedition.js';
import { floorRooms } from './expedition-data.js';
import { battling, expeditionPayload, floorOf, neighbors, occupant, resolveSortie, runs, stranded, supportAction, visible } from './sorties.js';

export const delegated=(s,r)=>!r.held&&r.orders.mode!=='manual'&&r.paused!==s.currentTurn&&!r.notice&&!stranded(r);
export function needsOrders(s,r){
  if(r.held)return false;
  if(stranded(r)||r.pending||r.notice)return true;
  const p=s.parties[r.partyId];
  return !delegated(s,r)&&p.activationState==='ready'&&
    (p.movementRemaining>0||!!r.encounter||runs(s).some(other=>supportAction(s,r,other)));
}
export function skipEffect(s,r) {
  return battling(r)&&r.contact<s.currentTurn&&s.parties[r.partyId].activationState==='ready'?'防御反撃':'待機';
}
export function stopReason(s){
  for(const r of runs(s)){
    if(s.turnTasks.skipped.includes('expedition:'+r.partyId)&&!battling(r))continue;
    if(needsOrders(s,r))return '第'+r.partyId.split('-').at(-1)+'隊　'+(r.notice||'指示または保留を選んでください');
  }
  return '';
}
const knownKind=(state,r,i)=>visible(state,r,i)?floorRooms(r.floor)[i]:null;
// A short path over public information. Previously resolved encounters are
// safe, even though their permanent room symbol still denotes a monster.
export function pathTo(state,r,goal,hunt=false){
  const f=floorOf(state,r),seen=new Set(),queue=[{path:[],i:r.room,danger:0,cost:0}];
  while(queue.length){
    queue.sort((a,b)=>a.path.length-b.path.length||a.danger-b.danger||a.cost-b.cost||a.i-b.i);
    const {path,i,danger,cost}=queue.shift();
    if(seen.has(i))continue;
    seen.add(i);
    if(goal(i))return path;
    for(const j of neighbors(i)){
      if(seen.has(j)||occupant(state,r,j))continue;
      const fresh=!f.visited.includes(j),kind=fresh?knownKind(state,r,j):f.enemies[j]?.kind;
      const unsafe=['trap','keeper','beast'].includes(kind);
      if(unsafe&&!hunt)continue;
      queue.push({path:[...path,j],i:j,danger:danger+Number(unsafe),cost:cost+Number(fresh)});
    }
  }
  return null;
}
export function proposedAction(state,r){
  const o=r.orders,p=state.parties[r.partyId],f=floorOf(state,r);
  if(stranded(r))return '遭難中です。救出を選んでください';
  const item=o.ship&&r.cargo.findIndex(x=>x.kind===o.ship);
  if(o.ship&&item>=0&&!r.encounter&&r.secured.length<r.kit.freight)return ['ship',item];
  if(r.pending)return '荷物を整理してください';
  if(p.activationState!=='ready')return null;
  const low=r.food<=o.food||members(state,p).some(u=>u.typeId!=='settler'&&100*u.currentHp<=o.hp*u.maxHp);
  if(r.encounter){
    if(low)return '撤退基準に達しました。続行か緊急撤退を選んでください';
    if(r.encounter.kind==='trap')return '仕掛けを解除するか迂回してください';
    if(o.mode!=='hunt')return '敵と遭遇しました。戦闘か撤退を選んでください';
    const lethal=duel(state,p,r,r.kit,false).damage>=r.encounter.hp;
    return [r.encounter.heavy&&!lethal?'guard':'attack'];
  }
  const canMove=p.movementRemaining>=1;
  if(low||r.cargo.length>=r.kit.slots||(o.mode==='relic'&&[...r.cargo,...r.secured].some(x=>x.kind==='relic')))
    return canMove?['return']:null;
  if(o.mode==='support'){
    const other=runs(state).find(a=>a.id===o.partner);
    if(!other||other.floor!==r.floor)return '援護先が別の階か地上にいます';
    const help=supportAction(state,r,other);
    if(stranded(other)&&!o.rescue)return '救出には食料2の使用許可が必要です';
    if(help)return [help,other.id];
    if(neighbors(r.room).includes(other.room))return stranded(other)?'救出用の食料が不足しています':null;
    if(!canMove)return null;
    const path=pathTo(state,r,i=>neighbors(i).includes(other.room));
    return path?['explore',path[0]]:'安全な援護経路がありません';
  }
  if(!canMove)return null;
  if(o.mode==='route')return ['explore',o.route[0]];
  if(o.mode==='hunt'&&f.cleared)return '守護者を撃破しました。帰還か次の探索を選んでください';
  const kind=o.mode==='hunt'?'keeper':o.mode==='relic'?'relic':'';
  if(kind==='relic'&&f.visited.some(i=>knownKind(state,r,i)==='relic'))return 'この階の遺物は既に取得済みです';
  const target=kind&&Array.from({length:9},(_,i)=>i).find(i=>knownKind(state,r,i)===kind);
  if(target&&occupant(state,r,target))return '他隊が交戦中です。援護できます';
  const path=pathTo(state,r,i=>target?i===target:!f.visited.includes(i),o.mode==='hunt');
  return path?.length?['explore',path[0]]:'安全な探索先がありません。帰還か経路を指定してください';
}
function sequence(state){
  const pending=runs(state).sort((a,b)=>a.orders.priority-b.orders.priority||a.id-b.id);
  const sorted=[];
  while(pending.length){
    const i=pending.findIndex(r=>!pending.some(other=>other.id===r.orders.partner));
    sorted.push(...pending.splice(Math.max(0,i),1));
  }
  return sorted;
}
export function resolveDelegates(state,events){
  const notices=new Map(runs(state).map(r=>[r.id,r.notice]));
  for(const r of sequence(state)){
    const p=state.parties[r.partyId],live=()=>state.chronicle.dungeon.runs[p.id]===r;
    if(!live()||r.held)continue;
    const act=([action,target])=>{
      const payload=expeditionPayload(state,p.id,action,target);
      const err=resolveSortie(state,p.ownerId,payload,events,true);
      if(!err)events.push({type:'ExpeditionAuto',...payload});
      return err;
    };
    if(delegated(state,r)&&!state.turnTasks.skipped.includes('expedition:'+p.id)){
      // Every successful order spends movement, an attack, or a freight slot.
      const budget=p.movementRemaining+r.kit.freight+3;
      for(let i=0;i<budget&&live()&&delegated(state,r);i++){
        const next=proposedAction(state,r);
        if(!next)break;
        const reason=typeof next==='string'?next:act(next);
        if(reason){r.notice=reason;break}
      }
    }
    if(!live())continue;
    if(skipEffect(state,r)==='防御反撃')act(['guard']);
  }
  // A later helper can kill a foe or extract the casualty in the same step.
  // Only report decisions that still exist after all teams have acted.
  for(const r of runs(state)){
    if(r.held)continue;
    if(stranded(r))r.notice='遭難しました。救出が必要です';
    else if(r.pending)r.notice='荷物を整理してください';
    else if(r.encounter?.heavy)r.notice='強打予告。攻撃か防御反撃を選んでください';
    else if(battling(r)&&!delegated(state,r))r.notice='交戦中です。次の一手を選んでください';
    else if(r.orders.mode==='hunt'&&floorOf(state,r).cleared)r.notice='守護者を撃破しました。帰還か次の探索を選んでください';
    if(r.notice&&r.notice!==notices.get(r.id))events.push({type:'ExpeditionDecision',partyId:r.partyId,runId:r.id,message:r.notice});
  }
}
export const reportEvent=e=>['DiscoveryCompleted','ItemCompleted','ExpeditionDecision','ExpeditionCredited',
  'FloorCleared','ExpeditionStranded','ExpeditionDeployed'].includes(e.type)||
  (e.type==='RoomExplored'&&['keeper','trap'].includes(e.kind));
