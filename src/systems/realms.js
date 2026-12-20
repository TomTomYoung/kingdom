import { SeededRng } from '../core/rng.js';
import { RULESET } from '../core/ruleset.js';
import { initializeUnitAbilities } from '../core/abilities.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { createParty, occupiesMapTile } from '../models/party.js';
import { createUnit } from '../models/unit.js';
import { Hex } from '../world/hex.js';
import { distance, inWaste } from './frontier.js';

export const ports = {
  bastion: { name:'鉄門砦', units:['warrior','warrior','warrior'], income:{gold:2}, trade:{gold:28} },
  estuary: { name:'潮待ち港', units:['warrior','archer','archer'], income:{gold:1,mana:1}, trade:{gold:15,mana:6} },
  grove: { name:'弦森郷', units:['archer','archer','archer'], income:{culture:2}, trade:{culture:14,gold:8} },
  spire: { name:'灯晶院', units:['warrior','warrior','archer'], income:{mana:2}, trade:{mana:14} },
  foundry: { name:'轟輪市', units:['warrior','warrior','ballista'], income:{science:1}, trade:{science:7,gold:10} },
  ford: { name:'白鷺の渡し', units:['warrior','archer','ballista'], income:{culture:1,science:1}, trade:{science:4,culture:8} },
};
export const landmarks = {
  salt: { name:'鏡塩湖', find:{gold:40}, income:{gold:5} },
  flame: { name:'蒼炎の噴気孔', find:{mana:18}, income:{mana:4} },
  trees: { name:'逆さ樹海', find:{science:10}, income:{science:3} },
  bells: { name:'千鈴峡', find:{culture:16}, income:{culture:4} },
  dawn: { name:'夜明けの石環', find:{popularSupport:8}, income:{popularSupport:1} },
  stars: { name:'星砂の浜', find:{gold:18,mana:8}, income:{gold:3,mana:2} },
};
export const wonders = {
  forum: { name:'百旗の議場', tech:'writing', cost:32, income:{popularSupport:1} },
  archives: { name:'雲海の書庫', tech:'writing', cost:22, income:{science:3,culture:3} },
  harbor: { name:'双潮の船渠', tech:'agriculture', cost:30, income:{gold:9} },
  garden: { name:'月汲みの庭', tech:'agriculture', cost:34, income:{mana:6} },
  beacon: { name:'六道の烽火台', tech:'engineering', cost:36, bonus:'新たな徴兵の契約期間が2ターン延長' },
  lens: { name:'天球観測殿', tech:'engineering', cost:26, bonus:'自然遺産の駐留収入が2倍' },
};
export const prices = { envoy:6, trade:5, levy:12 };
export const goods = {gold:'金',mana:'魔力',science:'科学',culture:'文化',popularSupport:'人心'};
export const rewardText = bundle => Object.entries(bundle).map(([id,n])=>goods[id]+'+'+n).join('・');
export const siteName = site => (site.kind==='port' ? ports : landmarks)[site.id].name;
export const owns = (s,id,player) => s.cities[s.realms.built[id]]?.ownerId===player;
export const term = (s,player) => owns(s,'beacon',player) ? 8 : 6;

// One pair near each capital. The two spare pairs on four-player maps go
// between capitals. Site selection never advances the combat RNG.
export function enableRealms(s) {
  const rng=new SeededRng(Math.imul(s.seed,2654435761)^0x712598);
  const sites={}, starts=Object.values(s.cities).map(c=>Hex.fromKey(c.centerHex));
  const pool=Object.values(s.world.tiles).filter(t=>!t.ownerId && t.terrainId!=='void' &&
    !inWaste(s,t.key) && starts.every(h=>h.distance(Hex.fromKey(t.key))>=4));
  for (const [kind,catalog] of [['port',ports],['landmark',landmarks]]) {
    const ids=Object.keys(catalog);
    for (let i=0;ids.length;i++) {
      const origin=starts[i], radius=kind==='port'?5:4;
      const open=pool.filter(t=>Object.keys(sites).every(key=>distance(key,t.key)>=3));
      const ring=open.filter(t=>origin ? origin.distance(Hex.fromKey(t.key))===radius :
        starts.every(h=>h.distance(Hex.fromKey(t.key))>=7));
      const {key}=rng.pick(ring.length?ring:open);
      const [id]=ids.splice(rng.integer(ids.length),1);
      sites[key]=kind==='port' ?
        {kind,id,votes:{},envoys:{},trades:{},available:1} : {kind,id,seen:[]};
    }
  }
  s.realms={version:1,sites,built:{},projects:{}};
  return s;
}

export function patron(s,site) {
  let best=0, leader=null;
  for (const [id,n] of Object.entries(site.votes)) {
    if (!s.kingdoms[id].cityIds.length) continue;
    if (n>best) { best=n; leader=id; }
    else if (n===best) leader=null;
  }
  return leader;
}

function grant(k,bundle,multiplier=1) {
  for (const [id,n] of Object.entries(bundle)) {
    const dest=Object.hasOwn(k.stockpiles,id)?k.stockpiles:k.progress;
    dest[id]+=n*multiplier;
  }
  k.stockpiles.popularSupport=Math.min(RULESET.popularSupportCap,k.stockpiles.popularSupport);
}

export function discover(s,player,path,events) {
  if (!s.realms) return;
  for (const tileKey of path) {
    const site=s.realms.sites[tileKey];
    if (site?.kind!=='landmark' || site.seen.includes(player)) continue;
    site.seen.push(player);
    grant(s.kingdoms[player],landmarks[site.id].find);
    updateDerivedCapabilities(s.kingdoms[player],s);
    events.push({type:'LandmarkFound',kingdomId:player,tileKey,siteId:site.id});
  }
}

export function diplomacyError(s,player,{tileKey,action}) {
  const site=s.realms?.sites[tileKey];
  if (site?.kind!=='port' || !Object.hasOwn(prices,action)) return '自由都市と交渉内容を指定してください';
  if (action==='envoy' && site.envoys[player]===s.currentTurn) return '今ターンは派遣済みです';
  if (action!=='envoy' && patron(s,site)!==player) return '支持が単独首位の国だけが利用できます';
  if (action==='trade' && site.trades[player]>s.currentTurn) return '再交易はT'+site.trades[player]+'から';
  if (action==='levy') {
    if (site.available>s.currentTurn) return '再徴兵はT'+site.available+'から';
    if (Object.values(s.parties).some(p=>occupiesMapTile(p)&&p.location===tileKey)) return '都市のマスを空けてください';
  }
  if (s.kingdoms[player].stockpiles.popularSupport<prices[action]) return '人心が不足しています';
  return null;
}

function muster(s,k,tileKey,site) {
  const id='party-'+s.nextIds.party++;
  const units=ports[site.id].units.map(type=>{
    const uid='unit-'+s.nextIds.unit++;
    const unit=s.units[uid]=createUnit(uid,k.id,type,tileKey);
    unit.partyId=id;
    k.unitIds.push(uid);
    initializeUnitAbilities(s,unit);
    return uid;
  });
  const p=s.parties[id]=createParty(id,k.id,units,tileKey);
  p.formation={'front-center':units[0],'middle-left':units[1],'rear-right':units[2]};
  const until=s.currentTurn+term(s,k.id);
  p.levy={tileKey,start:s.currentTurn,until};
  site.available=until+2;
  return {partyId:id,until};
}

export function negotiate(s,player,order,events) {
  const error=diplomacyError(s,player,order);
  if (error) return error;
  const {tileKey,action}=order, site=s.realms.sites[tileKey], k=s.kingdoms[player];
  k.stockpiles.popularSupport-=prices[action];
  const event={type:'FreeCityOrder',kingdomId:player,tileKey,siteId:site.id,action};
  if (action==='envoy') {
    site.envoys[player]=s.currentTurn;
    site.votes[player]=(site.votes[player]??0)+1;
  } else if (action==='trade') {
    site.trades[player]=s.currentTurn+5;
    grant(k,ports[site.id].trade);
  } else Object.assign(event,muster(s,k,tileKey,site));
  events.push(event);
  updateDerivedCapabilities(k,s);
}

export function projectError(s,player,{cityId,wonderId}) {
  if (!s.realms || s.cities[cityId]?.ownerId!==player) return '自国の大陸都市を指定してください';
  const {built,projects}=s.realms;
  if (wonderId==='cancel') return projects[cityId]?null:'建設中の世界遺産がありません';
  if (!Object.hasOwn(wonders,wonderId)) return '世界遺産を選んでください';
  if (built[wonderId]) return 'すでに完成しています';
  if (projects[cityId]) return 'この都市は建設中です';
  if (Object.entries(projects).some(([id,p])=>p.id===wonderId && s.cities[id].ownerId===player))
    return '別の自国都市で建設中です';
  const {tech}=wonders[wonderId];
  if (!s.kingdoms[player].research.completedTechnologyIds.includes(tech)) return RULESET.technologies[tech].name+'の研究が必要です';
  return null;
}

export function commission(s,player,order,events) {
  const error=projectError(s,player,order);
  if (error) return error;
  const {cityId,wonderId}=order, projects=s.realms.projects;
  if (wonderId==='cancel') {
    events.push({type:'WonderCancelled',kingdomId:player,cityId,wonderId:projects[cityId].id});
    delete projects[cityId];
  } else {
    projects[cityId]={id:wonderId,work:0,start:s.currentTurn};
    events.push({type:'WonderStarted',kingdomId:player,cityId,wonderId});
  }
}

export function wonderShare(s,cityId,output) {
  const project=s?.realms?.projects[cityId];
  return project ? Math.min(Math.ceil(output/2),wonders[project.id].cost-project.work) : 0;
}

export function invest(s,cityId,output) {
  const work=wonderShare(s,cityId,output);
  if (work) s.realms.projects[cityId].work+=work;
  return output-work;
}

// Settle races together. Prefer the earliest start, then break identical
// finishes using a separate seed and a stable order independent of turns.
export function finishProjects(s,events) {
  if (!s.realms) return;
  const {built,projects}=s.realms;
  for (const [wonderId,w] of Object.entries(wonders)) {
    const entries=Object.keys(projects).filter(id=>projects[id].id===wonderId).sort();
    const complete=entries.filter(id=>projects[id].work>=w.cost);
    if (!complete.length) continue;
    const first=Math.min(...complete.map(id=>projects[id].start));
    const rng=new SeededRng(Math.imul(s.seed,2654435761)^s.currentTurn^w.cost);
    const winner=built[wonderId]=rng.pick(complete.filter(id=>projects[id].start===first));
    for (const cityId of entries) {
      const kingdomId=s.cities[cityId].ownerId, refund=cityId===winner?0:projects[cityId].work;
      if (refund) s.kingdoms[kingdomId].stockpiles.gold+=refund;
      events.push({type:cityId===winner?'WonderBuilt':'WonderLost',kingdomId,cityId,wonderId,refund});
      delete projects[cityId];
    }
  }
}

// Income belongs to whoever holds the site when the round closes. Expire
// contracts afterwards so the last paid turn can still earn occupation income.
export function realmIncome(s,events) {
  if (!s.realms) return;
  const {sites,built}=s.realms;
  const armies=Object.values(s.parties), presence=new Map(armies.filter(occupiesMapTile).map(p=>[p.location,p.ownerId]));
  for (const [key,site] of Object.entries(sites)) {
    const port=site.kind==='port', player=port?patron(s,site):presence.get(key);
    if (player) grant(s.kingdoms[player],(port?ports:landmarks)[site.id].income,!port && owns(s,'lens',player)?2:1);
  }
  for (const [id,cityId] of Object.entries(built)) {
    if (wonders[id].income) grant(s.kingdoms[s.cities[cityId].ownerId],wonders[id].income);
  }
  for (const p of armies) if (p.levy && p.levy.until<=s.currentTurn) {
    const k=s.kingdoms[p.ownerId];
    k.unitIds=k.unitIds.filter(id=>!p.unitIds.includes(id));
    for (const id of p.unitIds) delete s.units[id];
    delete s.parties[p.id];
    events.push({type:'LevyReturned',kingdomId:k.id,partyId:p.id,siteId:sites[p.levy.tileKey].id});
  }
}
