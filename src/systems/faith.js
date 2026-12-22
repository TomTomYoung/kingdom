import { Hex } from '../world/hex.js';
import { SeededRng } from '../core/rng.js';
import { RULESET } from '../core/ruleset.js';

// City yields belong to the local plurality. Only a supported national
// patron grants military effects. Never write bonuses into permanent stats.
export const doctrines={
  coin:{name:'黄金律',symbol:'金',color:'#ffca57',income:{gold:3},support:-1,army:{ranged:2,defense:-1}},
  crown:{name:'王権信仰',symbol:'王',color:'#f58eaa',income:{gold:-1},support:2,army:{defense:3}},
  arcane:{name:'星霊教',symbol:'星',color:'#b69aff',income:{mana:3,gold:-1},army:{magic:4,melee:-1}},
  war:{name:'軍神教',symbol:'武',color:'#fb8568',income:{production:2,food:-1},army:{melee:3,defense:-1}},
  wisdom:{name:'叡智の道',symbol:'知',color:'#74d9ff',income:{science:2,gold:-1},army:{ranged:2}},
  grove:{name:'大樹信仰',symbol:'樹',color:'#98de79',income:{food:2,production:-1},army:{defense:2}},
  ancestor:{name:'祖霊祭祀',symbol:'祖',color:'#ede1bb',income:{culture:2,gold:-1},army:{defense:2,melee:1}},
  tide:{name:'潮汐信仰',symbol:'潮',color:'#4bd4c4',income:{gold:2,food:1,science:-1},army:{ranged:3,melee:-1}},
};
export const faithBuildings=['宗教区','祭壇','神殿','大聖堂','聖廟'];
const folk=['grove','ancestor','tide','arcane'];
const dist=(a,b)=>Hex.fromKey(a).distance(Hex.fromKey(b));
const clamp=n=>Math.max(0,Math.min(100,n));
export const ranked=shares=>Object.entries(shares).filter(([id])=>id!=='none').sort(([a,x],[b,y])=>y-x||(a<b?-1:1));
export const ofFaith=(s,fid)=>doctrines[s.faith?.religions[fid]?.kind];
export const churches=(s,id)=>Object.values(s.faith.religions).filter(r=>r.founder===id);
export const foundingCost=(s,id)=>10+2*churches(s,id).length;
export const support=(s,cid,fid)=>s.faith?.communities[cid]?.shares[fid]??0;
export const supported=(s,id,fid)=>!!fid&&s.kingdoms[id].cityIds.some(cid=>support(s,cid,fid)>=25);
export function militaryFaith(s,id) {
  if(!s.faith)return null;
  if(s.viewer&&id!==s.viewer)return s.faith.visibleArmies[id]??null;
  const fid=s.faith.nations[id]?.patron;
  return supported(s,id,fid)?fid:null;
}
export const faithBonus=(s,id,kind)=>ofFaith(s,militaryFaith(s,id))?.army[kind]??0;
export function leading(s,cid) {
  const shares=s.faith?.communities[cid]?.shares;
  if(!shares)return null;
  const [first,second]=ranked(shares);
  return first?.[1]>=35&&first[1]!==second?.[1]?first[0]:null;
}

// The underlying beliefs are a smooth, overlapping field independent of
// borders. Store just its anchors. No extra roll on exploration or reload.
export function regional(s,key) {
  const scores={};
  for(const {fid,center} of s.faith.anchors) {
    scores[fid]=Math.max(scores[fid]??2,24-dist(center,key)*2);
  }
  return scores;
}
export function settleCommunity(s,c) {
  if(!s.faith||s.faith.communities[c.id])return;
  const shares=regional(s,c.centerHex);
  shares.none=100-Object.values(shares).reduce((a,b)=>a+b,0);
  s.faith.communities[c.id]={shares,ferment:0,emerged:null};
}
export function enableFaith(s) {
  const rng=new SeededRng((s.seed^0xa8184723)||1);
  const f=s.faith={version:1,anchors:[],religions:{},communities:{},nations:{}};
  const tiles=Object.values(s.world.tiles).filter(t=>t.terrainId!=='void'&&!t.water);
  for(const kind of folk) {
    const fid='folk-'+kind;
    f.religions[fid]={id:fid,kind,origin:'folk',founder:null,birth:null,turn:0};
    const habitat=tiles.filter(t=>kind==='tide'?Array.from({length:6},(_,i)=>s.world.tiles[Hex.fromKey(t.key).neighbor(i).key]?.water).includes('sea'):
      t.terrainId===({grove:'forest',ancestor:'hills',arcane:'arcane'})[kind]);
    const field=habitat.length>=4?habitat:tiles;
    for(let i=0;i<4;i++){
      const far=field.filter(t=>f.anchors.every(a=>a.fid!==fid||dist(a.center,t.key)>=9));
      f.anchors.push({fid,center:rng.pick(far.length?far:field).key});
    }
  }
  for(const k of Object.values(s.kingdoms)) {
    f.nations[k.id]={patron:null,last:0};
    k.progress.religion=12;
  }
  for(const c of Object.values(s.cities))settleCommunity(s,c);
}

// Move whole percentage points, drawing proportionally from the others.
// Largest remainders keep small minorities and guarantee conservation.
function gain(shares,fid,n) {
  const rest=100-(shares[fid]??0);
  n=Math.min(rest,n);
  if(n<=0)return;
  const donors=Object.keys(shares).filter(key=>key!==fid&&shares[key]>0);
  donors.sort((a,b)=>(shares[b]*n%rest)-(shares[a]*n%rest));
  let left=n;
  for(const key of donors) {
    const used=Math.floor(shares[key]*n/rest);
    shares[key]-=used;left-=used;
  }
  for(let i=0;i<left;i++)shares[donors[i]]--;
  for(const key of donors)if(!shares[key]&&key!=='none')delete shares[key];
  shares[fid]=(shares[fid]??0)+n;
}

function establish(s,c,kind,founder,events) {
  const id=founder?'church-'+founder+'-'+kind:'local-'+c.id;
  const r=s.faith.religions[id]={id,kind,origin:founder?'founded':'local',founder,birth:c.id,turn:s.currentTurn};
  gain(s.faith.communities[c.id].shares,id,founder?55:38);
  events.push({type:'FaithBorn',cityId:c.id,kingdomId:c.ownerId,faithId:id,origin:r.origin,kind});
  return id;
}

export function faithError(s,id,type,p) {
  if(!s.faith)return 'この記録には宗教がありません';
  const k=s.kingdoms[id], n=s.faith.nations[id];
  if(n.last===s.currentTurn)return '宗教の指示は各国毎ターン1回です';
  if(!k.cityIds.length)return '自国の都市が必要です';
  if(type==='FoundFaith'){
    if(!k.cityIds.includes(p.cityId)||!Object.hasOwn(doctrines,p.kind))return '自国の都市と教義を選択してください';
    if(churches(s,id).some(r=>r.kind===p.kind))return 'この教義ではすでに創始しています';
    if(k.progress.religion<foundingCost(s,id))return '創始に必要な信仰が足りません';
  } else if(type==='PatronFaith'){
    if((n.patron??'none')===p.faithId)return '現在の国教です';
    if(p.faithId!=='none'&&!supported(s,id,p.faithId))return '自国の都市で25%以上の支持が必要です';
    if(k.progress.religion<3)return '国教の変更には信仰3が必要です';
  } else {
    const c=s.cities[p.targetId];
    if(!c||(!k.cityIds.includes(p.targetId)&&s.exploration.charts[id].cities[c.centerHex]!==p.targetId))
      return '自国または発見済みの都市を指定してください';
    if(p.faithId==='none'||!Object.hasOwn(s.faith.religions,p.faithId)||!k.cityIds.some(cid=>support(s,cid,p.faithId)>=10))
      return '自国の都市で10%以上の支持が必要です';
    if(support(s,p.targetId,p.faithId)>=100)return 'すでに全員が信じています';
    if(k.progress.religion<4)return '布教には信仰4が必要です';
  }
}
export function actOnFaith(s,{playerId:id,type,payload:p},events) {
  const error=faithError(s,id,type,p);
  if(error)return error;
  const k=s.kingdoms[id], n=s.faith.nations[id];
  n.last=s.currentTurn;
  if(type==='FoundFaith'){
    k.progress.religion-=foundingCost(s,id);
    establish(s,s.cities[p.cityId],p.kind,id,events);
  } else if(type==='PatronFaith'){
    k.progress.religion-=3;
    n.patron=p.faithId==='none'?null:p.faithId;
    events.push({type:'FaithPatron',kingdomId:id,faithId:n.patron});
  } else {
    k.progress.religion-=4;
    const c=s.cities[p.targetId],shares=s.faith.communities[c.id].shares;
    gain(shares,p.faithId,c.ownerId===id?24:16);
    events.push({type:'FaithSpread',kingdomId:id,cityId:c.id,faithId:p.faithId,share:shares[p.faithId]});
  }
}

export function faithIncome(s,c) {
  if(!s.faith)return {};
  return {religion:1,
    ...ofFaith(s,leading(s,c.id))?.income};
}

function localKind(s,c) {
  const y=c.yieldSummary;
  const values={coin:y.gold,crown:y.culture*2,arcane:y.mana*2,war:y.production,wisdom:y.science*2,grove:y.food};
  if(c.buildings.includes('港湾区'))return 'tide';
  if(c.buildings.includes('宗教区'))return 'ancestor';
  return Object.keys(values).sort((a,b)=>values[b]-values[a])[0];
}

// All cities see the same start-of-step populations, including across borders.
export function advanceFaith(s,events) {
  if(!s.faith)return;
  const f=s.faith,cities=Object.values(s.cities), next=[];
  for(const c of cities) {
    const k=s.kingdoms[c.ownerId], local=f.communities[c.id], lead=leading(s,c.id);
    const change=ofFaith(s,lead)?.support??0;
    if(change)k.stockpiles.popularSupport=Math.min(RULESET.popularSupportCap,clamp(k.stockpiles.popularSupport+change));
    const pressure=regional(s,c.centerHex);
    for(const other of cities) {
      if(other===c)continue;
      const range=dist(c.centerHex,other.centerHex);
      if(range>24)continue;
      for(const [fid,v] of ranked(f.communities[other.id].shares)){
        if(v>=10)pressure[fid]=(pressure[fid]??0)+Math.ceil(v*(25-range)/25);
      }
    }
    const patron=f.nations[k.id].patron;
    if(patron&&supported(s,k.id,patron))pressure[patron]=(pressure[patron]??0)+30;
    const [influx]=ranked(pressure).map(([id,v])=>[id,v-(local.shares[id]??0)])
      .sort((a,b)=>b[1]-a[1]);
    next.push({c,lead,influx});
  }
  for(const {c,lead,influx:[fid,diff]} of next){
    const local=f.communities[c.id];
    if(diff>0)gain(local.shares,fid,diff>=12?2:1);
    if(!local.emerged){
      local.ferment+=Math.max(1,c.population)+c.yieldSummary.religion;
      if(local.ferment>=18+(s.seed+Number(c.id.split('-').at(-1)))%9)
        local.emerged=establish(s,c,localKind(s,c),null,events);
    }
    const now=leading(s,c.id);
    if(lead!==now)events.push({type:'FaithChanged',cityId:c.id,kingdomId:c.ownerId,faithId:now});
  }
}
