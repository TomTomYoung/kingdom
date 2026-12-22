import { cargoNames } from '../systems/expedition-data.js';
import { ruin, isChronicle } from './chronicle.js';
import { expeditionSeed, floorLimit, eraLimit, resolveLegacyExpedition, validOrder } from '../systems/expedition.js';

// During a sortie the ground simulation is suspended. Replaying just its
// bounded command suffix validates HP, paths, room loot, food and random draws
// without trusting a serialized list of rewards or replaying the whole reign.
export function validateExpedition(state) {
  const check = ok => { if (!ok) throw new Error('セーブデータが不正です: chronicle.dungeon'); };
  if (state.unified) {
    const first=state.commandLog.findIndex(c=>c.type==='Expedition');
    const origin=state.unified.origin;
    check(!state.rng.expedition && (first===-1 ? !origin : origin?.commandOffset===first && typeof origin.checkpoint==='string'));
    if (origin?.ordersOffset!==undefined) check(state.unified.orders===1 && Number.isSafeInteger(origin.ordersOffset) &&
      origin.ordersOffset>first && origin.ordersOffset<=state.commandLog.length);
    if (origin?.deploymentOffset!==undefined) check(Number.isSafeInteger(origin.deploymentOffset) &&
      origin.deploymentOffset>=first && origin.deploymentOffset<state.commandLog.length);
    const deployed=new Set();
    for (const c of [state.chronicle,...Object.values(state.unified.others)]) {
      if (!c.dungeon) continue;
      const d=c.dungeon;
      check(origin && d.version===2 && c.completed.includes('狩猟団') && d.runs && d.floors && Array.isArray(d.queue));
      for (const e of [...Object.values(d.runs),...d.queue]) {
        const p=state.parties[e.partyId];
        check(p?.ownerId===c.ownerId && !deployed.has(p.id) && p.location===c.entrance &&
          p.deployment===(d.runs[p.id]?'dungeon':'returning'));
        deployed.add(p.id);
      }
    }
    for (const p of Object.values(state.parties)) check(!!p.deployment===deployed.has(p.id));
    return;
  }
  const d=state.chronicle?.dungeon, rng=state.rng.expedition;
  if(d?.version===2){
    check(isChronicle(state)&&state.turnFlowVersion===1&&state.chronicle.completed.includes('狩猟団'));
    check(!rng && typeof d.checkpoint==='string' && d.runs && d.floors && Array.isArray(d.queue));
    return; // Full interleaved replay after the enclosing save passes structural validation.
  }
  check(!Object.values(state.parties).some(p=>Object.hasOwn(p,'deployment')));
  const log=state.commandLog;
  const orders=log.filter(e=>e.type==='Expedition');
  if (!Object.hasOwn(state.chronicle??{},'dungeon')) {
    check(!Object.hasOwn(state.rng,'expedition') && !orders.length);
    if (isChronicle(state)) check(!state.eventLog.some(e=>e.type==='ExpeditionReturned'||e.type==='DungeonDiscovered'));
    return;
  }
  check(isChronicle(state) && d?.version===1 && state.chronicle.completed.includes('狩猟団'));
  check(rng?.seed===expeditionSeed(state.seed) && Number.isSafeInteger(rng.state) && rng.state>0 && rng.state<=0xffffffff);
  check(Number.isInteger(d.cleared) && d.cleared>=0 && d.cleared<=eraLimit(state.chronicle));
  check(Array.isArray(d.relics) && new Set(d.relics).size===d.relics.length &&
    d.relics.every(n=>Number.isInteger(n)&&n>0&&n<=floorLimit(state.chronicle)));
  check(orders[0]?.payload.action==='survey' && orders.every(e=>validOrder(e.payload)));
  let cleared=0;
  const relics=new Set();
  for (const event of state.eventLog) {
    if (event.type==='FloorCleared') {
      check(Number.isInteger(event.floor) && event.floor>=1 && event.floor<=cleared+1);
      cleared=Math.max(cleared,event.floor);
    }
    if (event.type==='ExpeditionReturned') {
      check(Array.isArray(event.items) && Number.isInteger(event.floor) && event.floor>0 && event.floor<=floorLimit(state.chronicle));
      check(['return','analyze','flee','rescue','evacuate'].includes(event.action));
      for (const key of ['fee','gold','science','culture','mana']) check(Number.isSafeInteger(event[key]) && event[key]>=0);
      for (const item of event.items) {
        check(item && Object.hasOwn(cargoNames,item.kind) && Number.isInteger(item.floor) && item.floor>0 && item.floor<=event.floor);
        if (item.kind==='relic') relics.add(item.floor);
      }
    }
  }
  check(cleared===d.cleared && relics.size===d.relics.length && d.relics.every(n=>relics.has(n)));
  const last=orders.at(-1).payload.action;
  const finalEvent=state.eventLog.at(-1);
  if (d.run && finalEvent?.type==='ExpeditionHit') {
    check(state.parties[d.run.partyId]?.unitIds.includes(finalEvent.unitId) && Number.isFinite(finalEvent.loss));
  }
  if (d.run && finalEvent?.type==='ExpeditionLoot') {
    check(Object.hasOwn(cargoNames,finalEvent.kind) && Number.isInteger(finalEvent.floor) && finalEvent.floor===d.run.floor);
  }
  if (d.run===null) {
    check(['survey','return','analyze','flee','rescue','evacuate'].includes(last));
    return;
  }
  const party=state.parties[d.run?.partyId];
  check(party?.location===ruin && party.activationState==='ended' && !party.restOrder &&
    !party.movementRemaining && !party.attacksRemaining && !party.reactionCharges);
  const start=state.eventLog.findLast(e=>e.type==='ExpeditionStarted');
  const index=log.findLastIndex(e=>e.type==='Expedition'&&e.payload.action==='enter');
  check(index>=0 && log.length-index<=512 && start?.partyId===party.id && start.turn===state.currentTurn &&
    Array.isArray(start.hp) && start.hp.length===party.unitIds.length && start.floor===log[index].payload.target);
  check(Number.isInteger(start.cleared)&&start.cleared>=0&&start.cleared<=d.cleared &&
    Number.isInteger(start.rng)&&start.rng>0&&start.rng<=0xffffffff);
  const copy=structuredClone({...state,eventLog:[],commandLog:[]});
  Object.assign(copy.chronicle.dungeon,{cleared:start.cleared,run:null});
  Object.assign(copy.parties[party.id],{activationState:'ready',attacksRemaining:1});
  copy.rng.expedition.state=start.rng;
  party.unitIds.forEach((id,i)=>{
    const unit=copy.units[id];
    check(Number.isFinite(start.hp[i]) && start.hp[i]>=0 && start.hp[i]<=unit.maxHp);
    unit.hp=unit.currentHp=start.hp[i];
  });
  for (const cmd of log.slice(index)) {
    check(cmd.type==='Expedition' && cmd.turn===state.currentTurn && cmd.playerId===party.ownerId &&
      cmd.payload.partyId===party.id && !resolveLegacyExpedition(copy,cmd.playerId,cmd.payload,[]) && copy.chronicle.dungeon.run);
  }
  check(JSON.stringify(copy.chronicle.dungeon)===JSON.stringify(d) && copy.rng.expedition.state===rng.state &&
    party.unitIds.every(id=>copy.units[id].currentHp===state.units[id].currentHp));
}
