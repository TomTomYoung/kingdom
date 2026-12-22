import { bestStrike, itemBonus, wear } from '../systems/items.js';
import { isChronicle, knowledge, entranceOf, allItems } from '../core/chronicle.js';
import { SeededRng } from '../core/rng.js';
import { isActiveUnit, FORMATION_SLOTS } from '../models/party.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { floorRooms, passages, roles, services, expeditionOrders } from './expedition-data.js';

export const expeditionSeed = seed => ((seed ^ 0xd1b54a35) >>> 0) || 1;
export const eraLimit = c => Math.max(1,...c.completed.map(key=>knowledge.get(key).era));
export const floorLimit = c => Math.min(eraLimit(c), (c.dungeon?.cleared ?? 0)+1);
export const currentRoom = run => floorRooms(run.floor)[run.room];
export const rescueFee = (run,b) => b.rescue ? 0 : 8 + run.floor * 4;
export const entryCost = (floor,b) => b.lift ? 0 : Math.floor((floor-1)/3);

export function members(state,party) {
  return FORMATION_SLOTS.map(slot=>state.units[party.formation[slot]]).filter(isActiveUnit);
}
const fighters = (state,party) => members(state,party).filter(u=>u.typeId!=='settler' && u.currentHp>1);
export function benefits(state,party) {
  const names = new Set(members(state,party).map(u=>allItems[u.typeId].name));
  const buildings = new Set(state.kingdoms[party.ownerId].cityIds.flatMap(id=>state.cities[id].buildings));
  const b = { food:6, slots:2+members(state,party).length, sight:0, strike:0, disarm:45,
    science:0, trade:0, healing:0, relic:0, freight:0, recovery:0, culture:0, biology:0,
    mana:0, contract:0, ward:0, exhibit:0, sources:[] };
  for (const [list,owned] of [[roles,names],[services,buildings]]) {
    for (const [key,bonuses] of list) if (owned.has(key)) {
      b.sources.push(key);
      for (const [stat,n] of Object.entries(bonuses)) b[stat]=(b[stat]??0)+n;
    }
  }
  b.disarm=Math.min(100,b.disarm);
  b.sight=Math.min(2,b.sight);
  return b;
}
export function frontier(run) {
  const next = new Set();
  for (const [a,b] of passages) {
    if (run.visited.includes(a)) next.add(b);
    if (run.visited.includes(b)) next.add(a);
  }
  return [...next].filter(i=>!run.visited.includes(i));
}
export function entryError(state,party) {
  if (!state.chronicle.completed.includes('狩猟団')) return '文化の「狩猟団」を習得してください';
  if (party.levy) return '徴兵隊は契約期間があるため遠征できません';
  if (party.deployment) return 'すでに遠征中か復帰待ちです';
  if (party.location!==entranceOf(state)) return '地上の入口まで進んでください';
  if (party.activationState!=='ready' || !party.attacksRemaining || party.restOrder) return '次のターンに行動できます';
  if (!fighters(state,party).length) return 'HPが2以上の戦闘員が必要です。休養か補充を行ってください';
}
function nextFloor(run,floor) {
  Object.assign(run,{floor, room:0, visited:[0], encounter:null, pending:null});
}
function enter(state,party,floor,events) {
  const c=state.chronicle, b=benefits(state,party);
  if (!c.dungeon || floor<1 || floor>floorLimit(c)) return 'まだ到達できない階です';
  const run={ partyId:party.id, food:b.food-entryCost(floor,b), cargo:[], secured:[], camped:false };
  nextFloor(run,floor);
  c.dungeon.run=run;
  events.push({type:'ExpeditionStarted',partyId:party.id,floor,food:run.food,
    hp:party.unitIds.map(id=>state.units[id].currentHp),rng:state.rng.expedition.state,cleared:c.dungeon.cleared});
  // The party reserves the entrance and uses its entire ground activation.
  Object.assign(party,{activationState:'ended',movementRemaining:0,attacksRemaining:0,reactionCharges:0});
}
function random(state,max) {
  const rng=SeededRng.fromJSON(state.rng.expedition), n=rng.integer(max);
  state.rng.expedition=rng.toJSON();
  return n;
}
function setHp(u,hp) { u.hp=u.currentHp=Math.max(1,Math.min(hp,u.maxHp)); }
export function recover(state,party,amount) {
  for (const u of members(state,party)) setHp(u,u.currentHp+amount);
}
function wound(state,party,run,hit,events) {
  const victim=fighters(state,party)[0];
  const before=victim.currentHp;
  setHp(victim,before-hit);
  events.push({type:'ExpeditionHit',unitId:victim.id,loss:before-victim.currentHp});
  if (fighters(state,party).length) return false;
  run.encounter={kind:'stranded'};
  events.push({type:'ExpeditionStranded',partyId:party.id});
  return true;
}
export function collect(run,b,events) {
  const kind=currentRoom(run), loot={kind,floor:run.floor};
  if (run.cargo.length<b.slots) run.cargo.push(loot);
  else run.pending=loot;
  events.push({type:'ExpeditionLoot',...loot,full:!!run.pending});
}
function explore(state,party,run,b,target,events) {
  if (run.food<1 || !frontier(run).includes(target)) return '食料があり、調査済みの道に接する部屋だけを選べます';
  run.food--;
  run.room=target;
  run.visited.push(target);
  const kind=currentRoom(run), floor=run.floor;
  events.push({type:'RoomExplored',floor,room:target,kind});
  if (kind==='beast'||kind==='keeper') {
    const hp=(kind==='keeper'?42:16)+floor*(kind==='keeper'?14:8)+random(state,6);
    run.encounter={kind,hp,maxHp:hp,heavy:false};
  } else if (kind==='trap') run.encounter={kind};
  else if (kind==='well') recover(state,party,25+b.healing);
  else collect(run,b,events);
}
export function duel(state,party,run,b,guard) {
  const team=fighters(state,party), foe=run.encounter, boss=foe.kind==='keeper';
  const strength=team.reduce((sum,u)=>sum+bestStrike(state,u).value,0);
  const damage=Math.max(1,Math.floor((6+strength*.7+b.strike)*(guard ? .52 : 1)));
  const hit=(boss?15:10)+run.floor*3-(boss?b.ward:0)-Math.floor((team[0].defenseStrength+itemBonus(state,team[0],'defense'))/3);
  const loss=Math.max(1,Math.ceil(hit*(foe.heavy?2:1)*(guard ? .3 : 1)));
  return {damage,loss};
}
export function fight(state,party,run,b,guard,events,draw=max=>random(state,max),assist=0,helper=null) {
  const foe=run.encounter, {damage,loss}=assist ? {damage:assist} : duel(state,party,run,b,guard);
  for(const u of fighters(state,helper??party))wear(state,[u],bestStrike(state,u).stat,events);
  foe.hp=Math.max(0,foe.hp-damage);
  events.push({type:'ExpeditionAttack',kind:foe.kind,damage,remaining:foe.hp,guard});
  if (foe.hp>0) {
    if (!assist && !wound(state,party,run,loss+draw(4),events)) foe.heavy=!foe.heavy;
    return;
  }
  if (foe.kind==='keeper') {
    const d=state.chronicle.dungeon;
    d.cleared=Math.max(d.cleared,run.floor);
    events.push({type:'FloorCleared',floor:run.floor});
  }
  run.encounter=null;
  collect(run,b,events);
}
export function trap(state,party,run,b,avoid,events,draw=max=>random(state,max)) {
  if (avoid && !run.food) return '迂回には食料1が必要です';
  run.encounter=null;
  if (avoid) { run.food--; events.push({type:'TrapBypassed'}); return; }
  const success=draw(100)<b.disarm;
  events.push({type:'TrapDisarmed',success});
  if (success) collect(run,b,events);
  else wound(state,party,run,15+run.floor*4,events);
}

// Quoted on the loading screen and credited only when the party emerges.
// Gold/mana and science/culture go to the same accounts as turn settlement.
export function liquidation(items,b,analyze=false) {
  const value={gold:0,science:0,mana:0,culture:0};
  for (const {kind,floor:n} of items) {
    switch (kind) {
      case 'cache': value.gold+=12+6*n+b.trade; break;
      case 'trap': value.science+=3*n; value.gold+=5; break;
      case 'tablet': value.science+=5*n+b.science; value.culture+=2*n; break;
      case 'beast': value.mana+=4*n+b.mana; value.gold+=4*n+b.contract; value.science+=b.biology; break;
      case 'crystal': value.mana+=7*n; break;
      case 'relic':
        value.gold+=b.relic;
        value.science+=n+b.science;
        if (analyze) value.science+=12*n;
        else value.culture+=8*n+b.exhibit;
        break;
      case 'keeper': value.gold+=10*n; value.culture+=5*n+b.culture; break;
    }
  }
  return value;
}
export function delivery(run,b,action) {
  const cargo=action==='evacuate'?[]:action==='flee'||(action==='rescue'&&!b.rescue)
    ?run.cargo.slice(0,Math.floor(run.cargo.length/2)):run.cargo;
  const items=[...run.secured,...cargo];
  return {items, ...liquidation(items,b,action==='analyze'), fee:action==='rescue'?rescueFee(run,b):0};
}
function finish(state,party,run,b,action,events) {
  const d=state.chronicle.dungeon, k=state.kingdoms[party.ownerId], report=delivery(run,b,action);
  if (report.fee>k.stockpiles.gold) return '救助費用が不足しています';
  if (action==='rescue'||action==='evacuate') recover(state,party,action==='rescue'?30+b.recovery:5);
  k.stockpiles.gold+=report.gold-report.fee;
  k.stockpiles.mana+=report.mana;
  k.progress.science+=report.science;
  k.progress.culture+=report.culture;
  for (const item of report.items) if (item.kind==='relic' && !d.relics.includes(item.floor)) d.relics.push(item.floor);
  d.run=null;
  events.push({type:'ExpeditionReturned',partyId:party.id,floor:run.floor,action,...report});
  updateDerivedCapabilities(k,state);
}
const targeted=['enter','explore','replace','ship'];
export function validOrder(p) {
  return typeof p.partyId==='string' && expeditionOrders.has(p.action) &&
    (targeted.includes(p.action) ? Object.keys(p).length===3 && Object.hasOwn(p,'target') && Number.isSafeInteger(p.target)
      : Object.keys(p).length===2);
}
// Only for replaying and validating saves from the original single-sortie game.
export function resolveLegacyExpedition(state,playerId,p,events) {
  if (!isChronicle(state) || !validOrder(p)) return '年代記の遠征指示が不正です';
  const {partyId,action,target}=p, c=state.chronicle, run=c.dungeon?.run;
  const party=Object.hasOwn(state.parties,partyId) && state.parties[partyId];
  if (!party || party.ownerId!==playerId || party.status!=='active') return '自国の活動部隊を選んでください';
  if (!run) {
    const reason=entryError(state,party);
    if (reason) return reason;
    if (action==='survey' && !c.dungeon) {
      c.dungeon={version:1,cleared:0,relics:[],run:null};
      state.rng.expedition=new SeededRng(expeditionSeed(state.seed)).toJSON();
      events.push({type:'DungeonDiscovered',partyId,tileKey:entranceOf(state)});
      return;
    }
    if (action==='enter') return enter(state,party,target,events);
    return '迷宮の調査か入場を選んでください';
  }
  if (party.id!==run.partyId) return '遠征中の部隊を指定してください';
  const b=benefits(state,party), encounter=run.encounter?.kind;
  if (encounter==='stranded') {
    if (!['rescue','evacuate'].includes(action)) return '救助を要請してください';
    return finish(state,party,run,b,action,events);
  }
  if (encounter) {
    if (action==='flee') return finish(state,party,run,b,action,events);
    if (encounter==='trap') {
      if (['avoid','disarm'].includes(action)) return trap(state,party,run,b,action==='avoid',events);
    } else if (['attack','guard'].includes(action)) return fight(state,party,run,b,action==='guard',events);
    return '遭遇中の問題を解決するか緊急撤退してください';
  }
  if (action==='ship' && run.secured.length<b.freight && run.cargo[target]) {
    const [item]=run.cargo.splice(target,1);
    run.secured.push(item);
    events.push({type:'LootSecured',...item});
    if (run.pending) { run.cargo.push(run.pending); run.pending=null; }
    return;
  }
  if (run.pending) {
    if (action==='replace' && run.cargo[target]) run.cargo[target]=run.pending;
    else if (action!=='leave') return '荷物を入れ替えるか置いてください';
    run.pending=null;
    events.push({type:'LootSorted',action});
    return;
  }
  if (action==='return') return finish(state,party,run,b,action,events);
  if (action==='analyze' && c.completed.includes('遺物解析') &&
      [...run.cargo,...run.secured].some(x=>x.kind==='relic')) return finish(state,party,run,b,action,events);
  if (action==='explore') return explore(state,party,run,b,target,events);
  if (action==='camp' && b.camp && !run.camped) {
    recover(state,party,35+b.healing);
    run.camped=true;
    events.push({type:'ExpeditionCamped'});
    return;
  }
  if (action==='descend' && run.visited.includes(7) && run.floor<floorLimit(c) && run.food>=2) {
    run.food--;
    nextFloor(run,run.floor+1);
    events.push({type:'FloorEntered',floor:run.floor});
    return;
  }
  return '現在は実行できない遠征指示です';
}
