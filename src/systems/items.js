import { developmentOf } from '../core/chronicle.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { isActiveUnit } from '../models/party.js';
import { vessels } from '../core/naval-data.js';
import { depths } from './expedition-data.js';

// Slots have no type. Permissions, activation and wear belong to the object.
// The city hall is the permanent facility of every city, including new ones.
export const hall='市庁舎';
export const unitSlots=3, facilitySlots=2;
export const vault='vault';
const arts=[hall,'monument','文化区','劇場','美術館','博物館','歌劇場'];
const holy=['宗教区','祭壇','神殿','大聖堂','聖廟','神域','博物館'];
const study=[hall,'library','図書館','学術区','大学','博物館','遺物研究所'];
const weapon=(name,stat,amount,price,life)=>({name,stat,amount,price,life,form:'gear'});
const exhibit=(name,form,output,venues,price)=>({name,form,output,venues,price});
const treasury=[hall,'商業区','市場','銀行','博物館'];
const treasure=(name,sale,stat,amount,output)=>({
  ...exhibit(name,'treasure',output,treasury),source:'盗賊を倒す',sale,stat,amount
});
export const banditLoot=['amber','jade','crown'];
export const category=d=>d.form==='gear'?(d.stat==='defense'?'防具':'武器'):
  ({treasure:'宝物',supply:'消耗品',art:'美術品',book:'書物',relic:'遺品・遺物'})[d.form];
const rare=(def,source)=>({...def,unique:true,source});
export const items={
  sword:weapon('青銅剣','melee',4,24),
  shield:weapon('丸盾','defense',3,26),
  shortbow:weapon('狩人の短弓','ranged',4,28),
  arrows:weapon('徹甲矢筒','ranged',7,16,4),
  pike:weapon('使い槍','melee',8,12,3),
  staff:weapon('魔導杖','magic',5,32),
  collar:weapon('猟犬の首輪','defense',6,18),
  salve:{name:'傷薬',form:'supply',price:18,restore:'hp',amount:30},
  horn:{name:'鼓舞の角笛',form:'supply',price:24,restore:'morale',amount:15},
  amber:treasure('琥珀の首飾り',60,'defense',4,{gold:2}),
  jade:treasure('翡翠の杯',80,'magic',6,{religion:2,culture:1}),
  crown:treasure('星銀の冠',100,'melee',6,{culture:2,gold:2}),
  tapestry:exhibit('豊穣の織物','art',{culture:1},arts,34),
  copy:exhibit('街道図の写本','book',{science:1},study,36),
  icon:exhibit('巡礼の聖像','relic',{religion:2},holy,30),
  dagger:rare(weapon('宵闇の短剣','melee',10),'盗賊を倒す'),
  bow:rare(weapon('遠雷の弓','ranged',11),'放逐者を倒す'),
  armor:rare(weapon('誓約の大盾','defense',9),'追放騎士を倒す'),
  blade:rare(weapon('一閃の太刀','melee',14),'武芸者を倒す'),
  wand:rare(weapon('流星の錫杖','magic',12),'放浪魔術師を倒す'),
  dawn:rare(exhibit('傑作「暁の建国」','art',{culture:3,gold:2},arts),'モニュメントを完成'),
  ballad:rare(exhibit('傑作「千年の歌」','art',{culture:5},arts),'劇場を完成'),
  testament:rare(exhibit('開祖の遺品','relic',{religion:5,mana:2},holy),'祭壇を完成'),
  codex:rare(exhibit('王国年代記の原本','book',{science:4,culture:1},study),'図書館を完成'),
};
const relicEffects=[
  ['magic',7,{culture:3,religion:2}],['defense',6,{food:3,gold:2}],
  ['ranged',8,{science:4}],['defense',8,{religion:5}],
  ['magic',10,{science:4,mana:2}],['melee',11,{production:4}],
  ['ranged',10,{production:3,gold:4}],['defense',10,{science:6}],
  ['magic',13,{mana:6,science:3}],['melee',16,{culture:6,religion:6}]
];
for(const [i,[stat,amount,output]] of relicEffects.entries()){
  const name=depths[i][2];
  items['relic'+(i+1)]=rare({...exhibit(name,'relic',output,[...holy,'文化区','遺物研究所']),stat,amount},'蛍石の迷宮 第'+(i+1)+'層から搬出');
}
export const supplyText=d=>(d.restore==='hp'?'本人のHP':'部隊の士気')+'を最大'+d.amount+'回復';
export const stats={melee:'近接',ranged:'遠隔',defense:'防御',magic:'攻撃魔法',science:'科学',religion:'信仰',mana:'魔力',gold:'金',production:'生産',culture:'文化',food:'食料'};
export const describe=values=>Object.entries(values).map(([k,v])=>stats[k]+'＋'+v).join('・');
export const unitSlot=(id,index)=>'unit/'+id+'/'+index;
export const facilitySlot=(cid,name,index)=>'facility/'+cid+'/'+name+'/'+index;
export const possessions=(s,id)=>Object.values(s.inventory?.pieces??{}).filter(x=>x.ownerId===id);

// A derived index, scoped to this command draft only. No object has two
// locations and no equipment modifier is written into permanent base stats.
const indices=new WeakMap();
export function atSlot(s,key) {
  const inv=s.inventory;
  if(!inv||key===vault)return;
  if(!indices.has(inv))indices.set(inv,new Map(Object.values(inv.pieces).filter(o=>o.slot!==vault).map(o=>[o.slot,o])));
  return indices.get(inv).get(key);
}
export function grant(s,id,kind,events,source) {
  const inv=s.inventory;
  if(!inv||!Object.hasOwn(items,kind))return;
  const def=items[kind];
  if(def.unique&&Object.values(inv.pieces).some(x=>x.kind===kind))return;
  const key='piece-'+inv.next++;
  const piece=inv.pieces[key]={id:key,kind,ownerId:id,slot:vault};
  if(def.life)piece.remaining=def.life;
  events?.push({type:'ItemReceived',kingdomId:id,pieceId:key,kind,source});
  return piece;
}
export function enableItems(s) {
  s.inventory={version:1,next:1,pieces:{},last:{}};
  for(const id of s.turnOrder) {
    for(const kind of ['sword','shield','arrows','staff','tapestry','icon'])grant(s,id,kind);
  }
}
export const buildingRewards=Object.freeze({monument:'dawn',library:'codex','図書館':'codex','劇場':'ballad','祭壇':'testament'});
export function buildingReward(s,c,buildingId,events) {
  const kind=buildingRewards[buildingId];
  if(kind)grant(s,c.ownerId,kind,events,'建設');
}
export function bounty(s,id,role,events) {
  const kind=({盗賊:'dagger',放逐者:'bow',追放騎士:'armor',武芸者:'blade',放浪魔術師:'wand'})[role];
  if(kind)return grant(s,id,kind,events,role)??grant(s,id,role==='盗賊'?'arrows':'pike',events,role);
}

export function holder(s,key) {
  if(key===vault)return {vault:true};
  if(typeof key!=='string')return;
  const [place,id,name,index]=key.split('/');
  if(place==='unit'&&/^unit-\d+$/.test(id)&&Number.isInteger(+name)&&+name>=0&&+name<unitSlots&&key===unitSlot(id,+name)){
    const u=s.units[id];
    if(isActiveUnit(u))return {unit:u,ownerId:u.ownerId};
  }
  if(place==='facility'&&/^city-\d+$/.test(id)&&Number.isInteger(+index)&&+index>=0&&+index<facilitySlots&&key===facilitySlot(id,name,+index)){
    const c=s.cities[id];
    if(c&&(name===hall||c.buildings.includes(name)))return {city:c,name,ownerId:c.ownerId};
  }
}
const denied=reason=>({allowed:false,active:false,reason});
const dormant=reason=>({allowed:true,active:false,reason});
export function affinity(kind,h) {
  if(!h||!Object.hasOwn(items,kind))return denied('配置先がありません');
  if(h.vault)return dormant('倉庫で保管');
  const d=items[kind],u=h.unit;
  if(u){
    if(d.form==='supply'){
      if(d.restore==='hp'&&u.scaleClass==='construct')return dormant('兵器や艦船は傷薬を使えません');
      if(d.restore==='morale'&&!u.partyId)return dormant('部隊への編入後に使えます');
      return {allowed:true,active:true,text:'使用時に'+supplyText(d)};
    }
    if(d.form==='art')return denied('大型作品は施設専用です');
    if(kind==='collar'&&u.typeId!=='狩猟犬')return denied('狩猟犬だけが装着できます');
    if(d.form==='gear'&&kind!=='collar'&&(u.typeId==='狩猟犬'||u.typeId==='settler'))return denied('このユニットは武具を扱えません');
    if(d.form==='gear'&&u.scaleClass==='construct'&&!['arrows','shield'].includes(kind))
      return denied('兵器や艦船にこの武具は置けません');
    if(!d.stat)return dormant('携行のみ。対応する施設で展示してください');
    if(d.stat==='magic'&&!(u.magicStrength>0))return dormant('魔力を持つユニットが必要です');
    if(d.stat==='ranged'&&!(u.rangedStrength>0))return dormant('遠隔攻撃ができないため効果なし');
    if(d.stat==='melee'&&Object.hasOwn(vessels,u.typeId))return dormant('艦船は近接攻撃できません');
    return {allowed:true,active:true,text:stats[d.stat]+'＋'+d.amount};
  }
  if(!d.output)return denied('武具や消耗品は施設に配置できません');
  if(h.name==='walls'||h.name==='城壁')return denied('城壁には展示できません');
  if(!d.venues.includes(h.name))return dormant('保管のみ。展示先は'+d.venues.map(x=>({monument:'モニュメント',library:'図書館'})[x]??x).filter((x,i,a)=>a.indexOf(x)===i).join('・'));
  return {allowed:true,active:true,text:describe(d.output)};
}
export const outside=(s,u)=>!!u&&(!!s.parties[u.partyId]?.deployment||s.world.tiles[u.location]?.ownerId!==u.ownerId);
export function placement(s,id,pieceId,destination) {
  const inv=s.inventory;
  if(!inv||!Object.hasOwn(inv.pieces,pieceId))return denied('所持品を選んでください');
  const piece=inv.pieces[pieceId],from=holder(s,piece.slot),to=holder(s,destination);
  if(piece.ownerId!==id||!from||!to||(!from.vault&&from.ownerId!==id)||(!to.vault&&to.ownerId!==id))
    return denied('自国のアイテムと配置先を選んでください');
  if(piece.slot===destination)return denied('現在の配置先です');
  if(outside(s,from.unit)||outside(s,to.unit)){
    if(!from.unit?.partyId||from.unit.partyId!==to.unit?.partyId)
      return denied('領土外・遠征中は同じ部隊のユニット間でのみ変更できます');
  }
  const verdict=affinity(piece.kind,to);
  if(!verdict.allowed)return verdict;
  const other=atSlot(s,destination);
  if(other){
    const back=affinity(other.kind,from);
    if(!back.allowed)return denied('交換相手を移せません。'+back.reason);
    return {...verdict,other,back};
  }
  return verdict;
}
// Sale and use act on a single existing piece. The UI and the command
// resolve the same price, target and actual recovery from current state.
export function salePrice(piece) {
  const d=items[piece.kind];
  if(d.unique)return 0;
  if(d.sale)return d.sale;
  const fraction=d.life?piece.remaining/d.life:1;
  return Math.floor(d.price*fraction/2);
}
export function previewUse(s,id,piece) {
  if(!piece||piece.ownerId!==id||items[piece.kind].form!=='supply')return denied('自国の消耗品を選んでください');
  const h=holder(s,piece.slot),u=h?.unit;
  if(u?.ownerId!==id)return denied('生存中の自軍ユニットに持たせてください');
  const fit=affinity(piece.kind,h);
  if(!fit.active)return denied(fit.reason);
  const party=s.parties[u.partyId];
  if(party?.restOrder)return denied('休養が終わると使えます');
  if(party?.deployment==='returning')return denied('地上に復帰すると使えます');
  if(party?.deployment==='dungeon'){
    const run=developmentOf(s,id)?.dungeon?.runs?.[party.id];
    if(!run||run.encounter?.kind==='stranded')return denied('遭難中は使えません');
  }
  const d=items[piece.kind],hp=d.restore==='hp';
  if(!hp&&party?.ownerId!==id)return denied('所属部隊がありません');
  const before=hp?u.currentHp:party.morale;
  const after=Math.min(hp?u.maxHp:100,before+d.amount);
  const label=hp?'HP':'部隊の士気';
  if(after<=before)return denied(label+'はすでに最大です');
  return {allowed:true,unitId:u.id,partyId:u.partyId,after,recovered:after-before,text:label+' '+before+' → '+after};
}
function removePiece(inv,piece) {
  delete inv.pieces[piece.id];
  indices.delete(inv);
}
export function manageItem(s,{type,playerId:id,payload:p},events) {
  const inv=s.inventory;
  if(!inv)return 'この記録にはアイテムがありません';
  if(type==='BuyItem'){
    const d=Object.hasOwn(items,p.kind)&&items[p.kind],k=s.kingdoms[id];
    if(!d?.price||d.unique||!k.cityIds.length)return '購入できない品です';
    if(k.stockpiles.gold<d.price)return '金が足りません';
    k.stockpiles.gold-=d.price;
    grant(s,id,p.kind,events,'購入');
    updateDerivedCapabilities(k,s);
    return;
  }
  if(type==='SellItem'||type==='UseItem'){
    const piece=Object.hasOwn(inv.pieces,p.pieceId)&&inv.pieces[p.pieceId];
    if(!piece||piece.ownerId!==id)return '自国の所持品を選んでください';
    const event={kingdomId:id,pieceId:piece.id,kind:piece.kind};
    if(type==='SellItem'){
      if(piece.slot!==vault)return '先に倉庫に戻してください';
      const gold=salePrice(piece);
      if(!gold)return 'ユニーク品は売却できません';
      const k=s.kingdoms[id];
      k.stockpiles.gold+=gold;
      updateDerivedCapabilities(k,s);
      events.push({...event,type:'ItemSold',gold});
    }else{
      const use=previewUse(s,id,piece);
      if(!use.allowed)return use.reason;
      const u=s.units[use.unitId],stat=items[piece.kind].restore;
      if(stat==='hp')u.hp=u.currentHp=use.after;
      else s.parties[use.partyId].morale=use.after;
      events.push({...event,type:'ItemUsed',unitId:u.id,partyId:u.partyId,stat,recovered:use.recovered});
    }
    removePiece(inv,piece);
    inv.last[id]=s.currentTurn;
    return;
  }
  const v=placement(s,id,p.pieceId,p.destination);
  if(!v.allowed)return v.reason;
  const piece=inv.pieces[p.pieceId];
  if(v.other)v.other.slot=piece.slot;
  piece.slot=p.destination;
  indices.delete(inv);
  inv.last[id]=s.currentTurn;
  events.push({type:'ItemPlaced',kingdomId:id,pieceId:piece.id,kind:piece.kind,slot:piece.slot,active:v.active});
}

// A captured exhibition goes with its building. Retired units and facilities
// that vanish through secession return their contents to their owner's vault.
export function reconcileItems(s,events) {
  if(!s.inventory)return;
  for(const piece of Object.values(s.inventory.pieces)){
    if(piece.slot===vault)continue;
    const h=holder(s,piece.slot);
    if(h?.ownerId===piece.ownerId)continue;
    const previousOwnerId=piece.ownerId;
    if(!h)piece.slot=vault;
    else piece.ownerId=h.ownerId;
    indices.delete(s.inventory);
    events.push({type:'ItemRecovered',kingdomId:piece.ownerId,previousOwnerId,kind:piece.kind,slot:piece.slot});
  }
}
export function equipped(s,u) {
  if(!s.inventory||!isActiveUnit(u))return [];
  const result=[];
  for(let i=0;i<unitSlots;i++){
    const piece=atSlot(s,unitSlot(u.id,i));
    if(piece&&affinity(piece.kind,{unit:u}).active)result.push(piece);
  }
  return result;
}
export function itemBonus(s,u,stat) {
  let bonus=0;
  for(const piece of equipped(s,u))if(items[piece.kind].stat===stat)bonus+=items[piece.kind].amount;
  return bonus;
}
export function displayIncome(s,c,name) {
  const delta={};
  if(s.inventory)for(let i=0;i<facilitySlots;i++){
    const piece=atSlot(s,facilitySlot(c.id,name,i));
    if(piece&&affinity(piece.kind,{city:c,name}).active)
      for(const [k,v] of Object.entries(items[piece.kind].output))delta[k]=(delta[k]??0)+v;
  }
  return delta;
}
export function wear(s,units,stat,events) {
  if(!s.inventory)return;
  for(const u of units)for(const piece of equipped(s,u)){
    if(!piece.remaining||items[piece.kind].stat!==stat)continue;
    if(--piece.remaining===0){
      removePiece(s.inventory,piece);
      events.push({type:'ItemBroken',kingdomId:u.ownerId,kind:piece.kind,unitId:u.id});
    }
  }
}
// A monster or dungeon strike uses each participant's strongest channel.
export function bestStrike(s,u,adjust={}) {
  let best=null;
  for(const stat of ['melee','ranged','magic']){
    const base=u[stat+'Strength']??0;
    if(!base&&stat!=='melee')continue;
    const value=base+itemBonus(s,u,stat)+(adjust[stat]??0);
    if(!best||best.value<value)best={stat,value};
  }
  return best;
}
