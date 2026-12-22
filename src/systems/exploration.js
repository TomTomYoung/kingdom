import { vesselOf } from '../core/naval-data.js';
import { Hex } from '../world/hex.js';
import { SeededRng } from '../core/rng.js';
import { isEntrance, neighbors } from '../core/chronicle.js';
import { isActiveUnit, occupiesMapTile } from '../models/party.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { automaticDeployment } from './deployment.js';
import { completeItem } from './production-system.js';
import { distance, reserved } from './frontier.js';
import { spawnTravelers } from './travelers.js';

export const lodges={
  集落:{story:'山道の分かれ道で、村長が三つの申し出をしました。',choices:['people','dog','gold'],gifts:['food','people','gold','dog']},
  賢者:{story:'湖畔の賢者が、一晩だけ講義を開きます。何を学びますか。',choices:['science','mana','culture'],gifts:['science','mana','culture']},
  修験者:{story:'山を下りてきた修験者が一行の力になりたいと申し出ました。',choices:['level','heal','guard'],gifts:['heal','level','guard']}
};
export const gifts={
  food:'保存食を運ぶ　食料＋12',people:'移住者を迎える　人口＋1',gold:'埋蔵金を受け取る　金＋45',
  dog:'猟師の相棒を預かる　狩猟犬＋1',guard:'護衛を雇う　戦士＋1',
  science:'古文書を解読する　科学＋24',mana:'霊脈を読む　魔力＋20',culture:'口伝を残す　文化＋24',
  level:'稽古をつける　同行する生存者全員のレベル＋1',heal:'湯治をする　同行する生存者全員のHP全回復'
};
export const hasDog=(s,p)=>p.unitIds.some(id=>s.units[id]?.typeId==='狩猟犬'&&isActiveUnit(s.units[id]));
export const sightRadius=(s,p)=>hasDog(s,p)?4:Math.max(2,vesselOf(s,p)?.range??0);
function light(s,keys,center,r) {
  for (const h of Hex.range(Hex.fromKey(center),r)) if (s.world.tiles[h.key]) keys.add(h.key);
}
export function vision(s,id) {
  const keys=new Set(), k=s.kingdoms[id];
  for (const cid of k.cityIds) light(s,keys,s.cities[cid].centerHex,3);
  for (const p of Object.values(s.parties)) if (p.ownerId===id&&occupiesMapTile(p)) light(s,keys,p.location,sightRadius(s,p));
  for (const uid of k.unitIds) {
    const u=s.units[uid];
    if (!u.partyId&&isActiveUnit(u)) light(s,keys,u.location,1);
  }
  for (const key of s.exploration.charts[id].claims) keys.add(key);
  return keys;
}
export function chart(s,id,party=null,path=[]) {
  const book=s.exploration.charts[id], keys=vision(s,id);
  for (const key of path) light(s,keys,key,sightRadius(s,party));
  const known=new Set(book.land);
  for (const key of keys) {
    if (!known.has(key)) book.land.push(key);
    const tile=s.world.tiles[key];
    if(tile.ownerId && !book.contacts.includes(tile.ownerId)) book.contacts.push(tile.ownerId);
    if(tile.cityId) book.cities[key]=tile.cityId;
    else delete book.cities[key];
    const hut=s.exploration.huts[key];
    if(hut) book.huts[key]={kind:hut.kind,choice:hut.choice};
    else delete book.huts[key];
  }
  for (const p of Object.values(s.parties)) if (occupiesMapTile(p)&&keys.has(p.location)&&!book.contacts.includes(p.ownerId))
    book.contacts.push(p.ownerId);
}
export function survey(s) {
  const books=s.exploration.charts;
  for (const id of s.turnOrder) books[id].claims=[];
  for (const t of Object.values(s.world.tiles)) if (t.ownerId) books[t.ownerId].claims.push(t.key);
  for (const id of s.turnOrder) chart(s,id);
}

export function enableExploration(s) {
  const x=s.exploration={version:1,charts:{},huts:{},pending:null,roamers:[],camps:[],serial:0,era:1};
  const rng=new SeededRng(s.seed^0x937431cf);
  const starts=Object.values(s.cities).map(c=>c.centerHex);
  const open=t=>t.terrainId!=='void'&&!t.water&&!reserved(s,t.key)&&!isEntrance(s,t.key);
  const clear=t=>!t.ownerId&&open(t)&&!x.huts[t.key]&&neighbors(s,t.key).every(n=>!x.huts[n.key]);
  function place(t,kind,choice) {
    if(t)x.huts[t.key]={kind,choice,gift:rng.pick(lodges[kind].gifts)};
  }
  // Walk out from each capital so the first gifts need no ships or bridges.
  for (const id of s.turnOrder) {
    x.charts[id]={land:[],claims:[],contacts:[id],cities:{},huts:{}};
    const center=s.cities[s.kingdoms[id].cityIds[0]].centerHex;
    const vanguard=Object.values(s.parties).find(p=>p.ownerId===id);
    const visited=new Set([center]);
    let layer=[s.world.tiles[center]];
    for (let n=1;n<=5;n++) {
      layer=layer.flatMap(t=>neighbors(s,t.key)).filter(t=>{
        if(visited.has(t.key)||t.terrainId==='void'||t.water)return false;
        visited.add(t.key);return true;
      });
      if(n===3)place(rng.pick(layer.filter(t=>clear(t)&&distance(vanguard.location,t.key)<=2))??rng.pick(layer.filter(clear)),'集落',false);
      if(n===4)place(rng.pick(layer.filter(clear)),'賢者',true);
      if(n===5)place(rng.pick(layer.filter(clear)),'修験者',!!rng.integer(2));
    }
  }
  const field=Object.values(s.world.tiles).filter(t=>clear(t)&&starts.every(key=>distance(key,t.key)>4));
  for (let i=0;i<s.world.radius;i++) {
    const t=rng.pick(field.filter(clear));
    if(!t)break;
    place(t,Object.keys(lodges)[i%3],i%2===0);
  }
  spawnTravelers(s,rng,true);
  survey(s);
}

export function rewardOptions(s,visit) {
  const wounded=s.parties[visit.partyId].unitIds.some(uid=>{
    const u=s.units[uid];return isActiveUnit(u)&&u.currentHp<u.maxHp;
  });
  return lodges[visit.kind].choices.filter(g=>g!=='heal'||wounded);
}
function grant(s,visit,gift,events) {
  const {partyId,kind,tileKey}=visit, party=s.parties[partyId], k=s.kingdoms[party.ownerId];
  const city=k.cityIds.map(cid=>s.cities[cid]).sort((a,b)=>distance(tileKey,a.centerHex)-distance(tileKey,b.centerHex))[0];
  const troops=party.unitIds.map(uid=>s.units[uid]).filter(isActiveUnit);
  if (gift==='heal' && troops.every(u=>u.currentHp===u.maxHp)) gift='level';
  let detail=gifts[gift].split('　')[1];
  if (gift==='heal') for (const u of troops) u.hp=u.currentHp=u.maxHp;
  if (gift==='level') for (const u of troops) {
    u.level=(u.level??1)+1;
    for (const stat of ['meleeStrength','rangedStrength','magicStrength']) if (u[stat]>0) u[stat]+=2;
    u.defenseStrength+=2;
  }
  if (gift==='gold') k.stockpiles.gold+=45;
  if (gift==='food') city.foodStorage+=12;
  if (gift==='people') {city.population++;k.humanResources.native++;}
  if (gift==='science'||gift==='culture') k.progress[gift]+=24;
  if (gift==='mana') k.stockpiles.mana+=20;
  if (gift==='dog'||gift==='guard') {
    completeItem(s,city,gift==='dog'?'狩猟犬':'warrior','exploration',events);
    detail+=automaticDeployment(s)?(events.at(-1)?.type==='DeploymentQueued'?'（空きマス待ち）':'（単独出撃）'):'（待機中）';
  }
  if (['dog','guard','food','people'].includes(gift)) detail=city.name+'　'+detail;
  updateDerivedCapabilities(k,s);
  events.push({type:'HutReward',kingdomId:k.id,partyId,tileKey,kind,gift,detail});
}
export function visitHuts(s,party,path,events) {
  if (!s.exploration) return;
  for (const tileKey of path) {
    const h=s.exploration.huts[tileKey];
    if(!h)continue;
    const visit={partyId:party.id,kind:h.kind,tileKey};
    delete s.exploration.huts[tileKey];
    if(h.choice) {
      if (s.exploration.pending) (s.exploration.pending.later??=[]).push(visit);
      else s.exploration.pending=visit;
      events.push({type:'HutChoice',kingdomId:party.ownerId,...visit});
    } else grant(s,visit,h.gift,events);
  }
  chart(s,party.ownerId,party,path);
}
export function chooseGift(s,{tileKey,gift},events) {
  const v=s.exploration?.pending;
  if(!v||tileKey!==v.tileKey||s.parties[v.partyId].ownerId!==s.activePlayerId||!rewardOptions(s,v).includes(gift))
    return 'その小屋の選択肢はありません';
  grant(s,v,gift,events);
  const [next,...later]=v.later??[];
  s.exploration.pending=next?{...next,later}:null;
}
