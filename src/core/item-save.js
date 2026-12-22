import { affinity, holder, items, vault } from '../systems/items.js';
const record=o=>o&&typeof o==='object'&&!Array.isArray(o);
function check(ok) {
  if(!ok)throw Error('セーブデータが不正です: inventory');
}
export function validateItems(s) {
  if(!Object.hasOwn(s,'inventory')){
    check(!s.commandLog.some(c=>['BuyItem','PlaceItem','SellItem','UseItem'].includes(c.type)));
    return;
  }
  const inv=s.inventory;
  check(s.unified&&inv?.version===1&&record(inv.pieces)&&record(inv.last));
  check(Number.isSafeInteger(inv.next)&&inv.next>0&&inv.next<Number.MAX_SAFE_INTEGER);
  for(const [id,n] of Object.entries(inv.last))
    check(s.turnOrder.includes(id)&&Number.isSafeInteger(n)&&n>=1&&n<=s.currentTurn);
  const occupied=new Set(),unique=new Set();
  for(const [id,o] of Object.entries(inv.pieces)){
    check(record(o)&&/^piece-[1-9]\d*$/.test(id)&&o.id===id&&Number(id.slice(6))<inv.next);
    check(s.turnOrder.includes(o.ownerId)&&typeof o.kind==='string'&&Object.hasOwn(items,o.kind));
    const d=items[o.kind],h=holder(s,o.slot);
    check(h&&(h.vault||h.ownerId===o.ownerId)&&affinity(o.kind,h).allowed);
    if(o.slot!==vault){
      check(!occupied.has(o.slot));occupied.add(o.slot);
    }
    if(d.unique){check(!unique.has(o.kind));unique.add(o.kind);}
    if(d.life)check(Number.isSafeInteger(o.remaining)&&o.remaining>0&&o.remaining<=d.life);
    else check(!Object.hasOwn(o,'remaining'));
    check(Object.keys(o).every(k=>['id','ownerId','kind','slot','remaining'].includes(k)));
  }
}
