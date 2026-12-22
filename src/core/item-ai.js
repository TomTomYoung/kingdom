import { command } from './commands.js';
import { atSlot, items, hall, placement, possessions, unitSlot, facilitySlot, unitSlots, facilitySlots, vault } from '../systems/items.js';
import { isActiveUnit } from '../models/party.js';

// Try at most one useful order per turn. No free equipment or AI-only
// transfer rule. Reserve occupied slots and don't ship to armies in the field.
export function itemOrder(s,commandId) {
  const id=s.activePlayerId,k=s.kingdoms[id];
  if(!s.inventory||s.inventory.last[id]===s.currentTurn)return;
  const available=possessions(s,id).filter(o=>o.slot===vault);
  if(!available.length)return;
  // Fund a cash-poor treasury first. Otherwise keep a useful display or gear.
  const treasure=available.find(o=>items[o.kind].form==='treasure');
  const sell=()=>command('SellItem',id,s.currentTurn,{pieceId:treasure.id},commandId);
  if(treasure&&k.stockpiles.gold<25)return sell();
  const slots=[];
  for(const uid of k.unitIds){
    const u=s.units[uid];
    if(!isActiveUnit(u)||!u.partyId)continue;
    for(let i=0;i<unitSlots;i++){
      const key=unitSlot(uid,i);
      if(!atSlot(s,key)){slots.push(key);break;}
    }
  }
  for(const cid of k.cityIds)for(const building of [hall,...s.cities[cid].buildings]){
    for(let i=0;i<facilitySlots;i++){
      const key=facilitySlot(cid,building,i);
      if(!atSlot(s,key)){slots.push(key);break;}
    }
  }
  available.sort((a,b)=>Number(!!items[b.kind].unique)-Number(!!items[a.kind].unique));
  for(const o of available)for(const destination of slots){
    if(placement(s,id,o.id,destination).active)
      return command('PlaceItem',id,s.currentTurn,{pieceId:o.id,destination},commandId);
  }
  if(treasure)return sell();
}
