import { lodges, rewardOptions } from '../systems/exploration.js';
import { travelers } from '../systems/travelers.js';

const dict=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const integer=(n,min=1,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function requireValid(ok) {
  if(!ok)throw Error('セーブデータが不正です: exploration');
}
export function validateExploration(s) {
  const x=s.exploration,check=requireValid;
  if(!Object.hasOwn(s,'exploration')) {
    check(!s.commandLog.some(c=>c.type==='ChooseGift'));
    return;
  }
  check(s.unified&&x?.version===1&&dict(x.charts)&&dict(x.huts)&&integer(x.serial,0)&&integer(x.era,1,10));
  const cell=key=>typeof key==='string'&&Object.hasOwn(s.world.tiles,key);
  const list=(keys,test)=>Array.isArray(keys)&&new Set(keys).size===keys.length&&keys.every(test);
  const hut=h=>dict(h)&&Object.hasOwn(lodges,h.kind)&&typeof h.choice==='boolean';
  for(const id of s.turnOrder) {
    const b=x.charts[id];
    check(dict(b)&&list(b.land,cell)&&list(b.claims,cell)&&list(b.contacts,k=>s.turnOrder.includes(k))&&b.contacts.includes(id));
    const known=new Set(b.land);
    check(dict(b.cities)&&Object.entries(b.cities).every(([key,cid])=>known.has(key)&&/^city-\d+$/.test(cid)));
    check(dict(b.huts)&&Object.entries(b.huts).every(([key,h])=>known.has(key)&&hut(h)));
  }
  const occupied=new Set(s.frontier.foes.map(a=>a.key)),used=new Set();
  for(const [key,h] of Object.entries(x.huts)) {
    check(cell(key)&&hut(h)&&lodges[h.kind].gifts.includes(h.gift)&&!occupied.has(key)&&!s.world.tiles[key].water);
    occupied.add(key);
  }
  const chosen=s.commandLog.filter(c=>c.type==='ChooseGift');
  const offers=s.eventLog.filter(e=>e.type==='HutChoice');
  const payments=new Map();
  for(const e of s.eventLog)if(e.type==='HutReward') {
    check(cell(e.tileKey)&&!x.huts[e.tileKey]&&!payments.has(e.tileKey)&&Object.hasOwn(lodges,e.kind));
    check([...lodges[e.kind].gifts,...lodges[e.kind].choices].includes(e.gift));
    payments.set(e.tileKey,e);
  }
  const pending=x.pending===null?[]:[x.pending,...(x.pending.later??[])];
  check(offers.length===chosen.length+pending.length);
  for(const [i,e] of offers.entries()) {
    const cmd=chosen[i],visit=pending[i-chosen.length];
    if(cmd) {
      const paid=payments.get(e.tileKey);
      check(cmd.playerId===e.kingdomId&&cmd.payload.tileKey===e.tileKey&&paid?.gift===cmd.payload.gift&&
        paid.kind===e.kind&&paid.partyId===e.partyId&&lodges[e.kind].choices.includes(paid.gift));
    } else {
      check(cell(e.tileKey)&&visit?.tileKey===e.tileKey&&visit.partyId===e.partyId&&visit.kind===e.kind&&
        s.parties[visit.partyId]?.ownerId===s.activePlayerId&&e.kingdomId===s.activePlayerId&&
        !payments.has(e.tileKey)&&!x.huts[e.tileKey]&&Object.hasOwn(lodges,visit.kind)&&rewardOptions(s,visit).length);
    }
  }
  check(Array.isArray(x.roamers)&&Array.isArray(x.camps));
  const founders=new Map();
  for(const a of [...x.roamers,...x.camps]) {
    check(cell(a?.key)&&!occupied.has(a.key)&&integer(a.id,1,x.serial)&&!used.has(a.id)&&Object.hasOwn(travelers,a.role));
    const spec=travelers[a.role],camp=a.role==='前哨地',t=s.world.tiles[a.key];
    check(a.kind===(camp?'camp':'roamer')&&integer(a.hp,1,spec.hp)&&integer(a.era,spec.era,10)&&
      integer(a.next,s.currentTurn,s.currentTurn+5)&&!t.water&&!t.cityId&&t.terrainId!=='void');
    if(camp) {
      check(x.camps.includes(a)&&integer(a.founder,1,a.id-1));
      founders.set(a.founder,(founders.get(a.founder)??0)+1);
      check(founders.get(a.founder)<=3);
    } else check(x.roamers.includes(a));
    if(a.role==='放逐者')check(integer(a.built,0,3)&&integer(a.buildAt));
    if(a.role==='追放騎士') {
      check(Array.isArray(a.members)&&a.members.length===3&&a.members.every((m,i)=>integer(m.hp,0,i===2?145:85))&&
        a.members.reduce((n,m)=>n+m.hp,0)===a.hp);
    } else check(!a.members);
    occupied.add(a.key);used.add(a.id);
  }
  for(const u of Object.values(s.units))if(u.level!==undefined)check(integer(u.level,2,1+payments.size));
}
