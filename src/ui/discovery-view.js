import { militaryFaith } from '../systems/faith.js';
import { vision, gifts, lodges, rewardOptions, sightRadius } from '../systems/exploration.js';
import { encounter } from '../systems/travelers.js';
import { occupiesMapTile } from '../models/party.js';
import { resistance } from '../systems/frontier.js';

const subset=(dict,predicate)=>Object.fromEntries(Object.entries(dict??{}).filter(([k,v])=>predicate(v,k)));

// Keep the authoritative state for commands, AI, replay and save. The map,
// inspection, route previews and lists all read this same player's chart.
export function playerView(s,id=s.turnOrder[0]) {
  if(!s.exploration)return s;
  const x=s.exploration,book=x.charts[id],seen=new Set(book.land),visible=vision(s,id);
  const tiles={};
  for(const [key,t] of Object.entries(s.world.tiles)) {
    if(visible.has(key))tiles[key]=t;
    else if(seen.has(key))tiles[key]={...t,cityId:null,territoryCityId:null,ownerId:null,dim:true};
    else tiles[key]={key,q:t.q,r:t.r,s:t.s,terrainId:'void',ownerId:null,cityId:null,territoryCityId:null,hidden:true};
  }
  const cities=subset(s.cities,c=>c.ownerId===id||visible.has(c.centerHex));
  const parties=subset(s.parties,p=>p.ownerId===id||occupiesMapTile(p)&&visible.has(p.location));
  const units=subset(s.units,u=>u.ownerId===id||visible.has(u.location)&&(!u.partyId||parties[u.partyId]));
  const kingdoms={...s.kingdoms};
  for(const [kid,k] of Object.entries(kingdoms)) if(kid!==id) {
    kingdoms[kid]={...k,name:book.contacts.includes(kid)?k.name:'未遭遇の国',
      cityIds:k.cityIds.filter(cid=>cities[cid]),unitIds:k.unitIds.filter(uid=>units[uid])};
  }
  const r=s.realms,sites=subset(r.sites,(_,key)=>seen.has(key));
  const realms={...r,sites,zones:subset(r.zones,(center,key)=>sites[center]&&seen.has(key)),
    built:subset(r.built,cid=>cities[cid]),projects:subset(r.projects,(_,cid)=>cities[cid])};
  const inSight=a=>visible.has(a.key);
  const exploration={...x,huts:book.huts,roamers:x.roamers.filter(inSight),camps:x.camps.filter(inSight)};
  const frontier={...s.frontier,foes:s.frontier.foes.filter(inSight),strength:resistance(s,id)};
  const view={...s,world:{...s.world,tiles},kingdoms,units,cities,parties,realms,frontier,exploration,book,visible,viewer:id};
  if(s.inventory){
    const pieces=subset(s.inventory.pieces,p=>p.ownerId===id||
      p.slot.startsWith('unit/')&&units[p.slot.split('/')[1]]||
      p.slot.startsWith('facility/')&&cities[p.slot.split('/')[1]]);
    view.inventory={version:1,pieces,last:{[id]:s.inventory.last[id]}};
  }
  if(s.faith) {
    const f=s.faith,n=f.nations[id];
    const communities=subset(f.communities,(_,cid)=>cities[cid]);
    const visibleArmies=Object.fromEntries([...new Set(Object.values(parties).map(p=>p.ownerId))].map(k=>[k,militaryFaith(s,k)]));
    const known=new Set([n.patron,...Object.values(visibleArmies),...Object.values(communities).flatMap(c=>Object.keys(c.shares))]);
    const religions=subset(f.religions,r=>known.has(r.id)||r.origin==='folk'||r.founder===id);
    view.faith={...f,nations:{[id]:n},communities,religions,visibleArmies};
  }
  view.eventLog=s.eventLog.filter(e=>personalEvent(view,e));
  return view;
}
export function personalEvent(s,e) {
  if(!s.viewer)return true;
  const id=s.viewer;
  return e.kingdomId===id || e.playerId===id || e.ownerId===id || e.previousOwnerId===id || e.type==='ScenarioFinished' ||
    s.cities[e.cityId]?.ownerId===id || s.parties[e.partyId]?.ownerId===id ||
    s.parties[e.defenderPartyId]?.ownerId===id || s.parties[e.attackerPartyId]?.ownerId===id ||
    s.units[e.targetUnitId]?.ownerId===id || e.type==='TurnEnded'||e.type==='GameEnded';
}
export function newsText(e) {
  if(e.type==='PartyStanceEnded' && e.reason==='healed')return '第'+e.partyId.slice(6)+'隊が全快し、防御を解除しました';
  if(e.type==='HutReward')return e.kind+'　'+e.detail;
  if(e.type==='RatRaid')return e.guard?'狩猟犬がネズミを追い払った':'ネズミの食害　食料 −'+e.loss;
  if(e.type==='TravelerAttack')return e.enemy+'の襲撃　第'+e.partyId.slice(6)+'隊に計'+e.damage+'の損害';
  if(e.treasureId)return '盗賊の宝「'+e.treasure+'」'+(e.lootName?'と'+e.lootName:'')+'を倉庫に入れました';
  if(e.treasure)return '盗賊の宝「'+e.treasure+'」を換金　金＋'+e.gold+(e.lootName?'　入手 '+e.lootName:'');
}
function node(tag,text='',cls='') {
  const el=document.createElement(tag);
  el.textContent=text;el.className=cls;return el;
}
function button(label,click) {
  const b=node('button',label);b.type='button';b.onclick=click;return b;
}
const position=key=>'（'+key.split(',').slice(0,2).join(', ')+'）';
export function renderDiscovery(root,s,party,{choose,focus,hunt}) {
  root.replaceChildren();
  if(!s.exploration)return;
  const {pending,huts,roamers,camps}=s.exploration;
  if(pending) {
    const box=node('section','','discovery-offer');
    box.append(node('small','旅の出会い　／　一つ選択'),node('h2',pending.kind+position(pending.tileKey)),node('p',lodges[pending.kind].story));
    for(const gift of rewardOptions(s,pending)) {
      const b=button(gifts[gift],()=>choose(pending.tileKey,gift));
      b.dataset.gift=gift;box.append(b);
    }
    root.append(box);
  }
  const book=s.book,seen=book.land.length, total=Object.keys(s.world.tiles).length;
  const head=node('section','','discovery-head');
  head.append(node('small','踏査記録　／　T'+s.currentTurn),node('h2',seen+' / '+total.toLocaleString('ja-JP')+' マス'),
    node('p','自国以外の遭遇国 '+(book.contacts.length-1)+'　自由都市 '+Object.values(s.realms.sites).filter(t=>t.kind==='port').length+
    (party?.ownerId===s.viewer?'　選択隊の視界 '+sightRadius(s,party)+'マス':'')));
  const progress=node('progress');progress.max=total;progress.value=seen;
  head.append(progress,node('p','暗い土地は未探索です。薄暗い場所は以前に通った土地で、他国の部隊や放浪者の現在地は見えません。'));
  root.append(head,node('h3','見つけた小屋　'+Object.keys(huts).length),node('p','小屋のマスを通ると報酬を得ます。◆のある小屋では一つ選べます。早く着いた国が受け取ります。'));
  for(const [key,h] of Object.entries(huts)) {
    root.append(button((h.choice?'◆ ':'')+h.kind+position(key)+(s.visible.has(key)?'　地図へ':'　前回の記録'),()=>focus(key)));
  }
  root.append(node('h3','視界内の放浪者と前哨地'));
  const enemies=[...roamers,...camps];
  if(!enemies.length)root.append(node('p','付近に姿は見えません。'));
  for(const a of enemies) {
    const b=button(encounter(a).enemy+position(a.key)+'　討伐へ',()=>hunt(a.key));
    b.append(node('small',encounter(a).info));root.append(b);
  }
  root.append(node('h3','旅の記録'));
  const log=s.eventLog.filter(newsText).slice(-20).reverse();
  for(const e of log)root.append(node('p','T'+e.turn+'　'+newsText(e),'discovery-note'));
  if(!log.length)root.append(node('p','まだ記録はありません。'));
  root.append(node('h3','狩猟犬'),node('p','都市で生産・購入し、部隊に編入できます。視界が2マスから4マスに伸び、放浪者への攻撃が1.5倍になります。2マス以内のネズミから都市の食料を守ります。'),
    node('p','修験者の稽古では生存者全員が1レベル上がり、防御と習得済みの攻撃能力が各2上がります。'));
}
