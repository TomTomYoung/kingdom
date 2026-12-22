import { fortification } from '../systems/party-stance.js';
import { banditLoot, items, grant } from './items.js';
import { SeededRng } from '../core/rng.js';
import { neighbors } from '../core/chronicle.js';
import { atSea } from '../core/naval-data.js';
import { occupiesMapTile } from '../models/party.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { applyPartyDamage } from './combat-system.js';
import { available, distance, soldiers, spawn } from './frontier.js';
import { hasDog } from './exploration.js';

export const travelers={
  ネズミ:{era:1,hp:18,force:2,info:'都市の隣で備蓄食料を最大4奪う。近くの狩猟犬が防ぐ。'},
  盗賊:{era:1,hp:70,force:9,info:'倒すと必ず宝を1点入手。'},
  放逐者:{era:1,hp:86,force:11,info:'荒野に蛮族の前哨地を最大3か所築く。'},
  武芸者:{era:2,hp:195,force:28,range:1,info:'部隊を追い、隣から一騎打ちを挑む。'},
  追放騎士:{era:4,hp:315,force:30,range:1,info:'騎士と従士2人で襲撃。従士を失うと反撃も弱まる。'},
  放浪魔術師:{era:5,hp:170,force:24,range:2,info:'2マス先から隊員全員を攻撃。'},
  夜牙獣:{era:6,hp:350,force:36,range:1,info:'獲物を追い、隣接した部隊に飛びかかる。'},
  前哨地:{era:1,hp:110,force:13,info:'5ターンごとに周囲へ蛮族を送り出す。'}
};
export function travelerAt(s,key) {
  return s.exploration?.roamers.find(x=>x.key===key)??s.exploration?.camps.find(x=>x.key===key);
}
export function encounter(x) {
  const spec=travelers[x.role],count=x.members?.filter(m=>m.hp>0).length;
  const enemy=x.role==='前哨地'?'蛮族の前哨地':x.role;
  return {...x,enemy,name:count?'騎士隊':x.kind==='camp'?'蛮族':'放浪者',
    max:spec.hp,force:count?spec.force-7*(3-count):spec.force,
    info:spec.info+(x.members?'　'+x.members.map(m=>m.name+' HP'+m.hp).join('・'):'')+
      (x.role==='放逐者'?'　築城 '+x.built+'/3':'')};
}
function create(s,key,role) {
  const x=s.exploration, camp=role==='前哨地';
  const unit={id:++x.serial,role,key,kind:camp?'camp':'roamer',hp:travelers[role].hp,
    era:s.frontier.era,next:s.currentTurn+(camp?5:1)};
  if(role==='放逐者') Object.assign(unit,{built:0,buildAt:s.currentTurn+3});
  if(role==='追放騎士')unit.members=[{name:'従士',hp:85},{name:'従士',hp:85},{name:'騎士',hp:145}];
  (camp?x.camps:x.roamers).push(unit);
  return unit;
}
export function spawnTravelers(s,rng,initial=false) {
  const x=s.exploration,era=s.frontier.era;
  const born=Object.keys(travelers).filter(role=>role!=='前哨地' && travelers[role].era<=era &&
    (initial||travelers[role].era>x.era));
  if (initial) born.push('ネズミ','盗賊');
  if (!born.length && x.roamers.length<5+era) {
    const pool=Object.keys(travelers).filter(r=>r!=='前哨地' && travelers[r].era<=era &&
      x.roamers.filter(m=>m.role===r).length<(r==='放逐者'?1:2));
    if(pool.length)born.push(rng.pick(pool));
  }
  x.era=era;
  if (!born.length)return;
  const cities=Object.values(s.cities);
  const sites=Object.values(s.world.tiles).filter(t=>!t.ownerId&&!t.water&&available(s,t.key)&&
    cities.every(c=>distance(t.key,c.centerHex)>=4));
  for(const [index,role] of born.entries()) {
    const options=sites.filter(t=>x.roamers.every(a=>distance(a.key,t.key)>2));
    const home=cities[index%cities.length];
    const t=rng.pick(options.filter(t=>distance(t.key,home.centerHex)<=6))??rng.pick(options);
    if(t)create(s,t.key,role);
  }
}
export function settleEncounter(s,target,hp,k,event,events) {
  const x=s.exploration, actor=travelerAt(s,target.key);
  actor.hp=hp;
  if(actor.members) {
    let damage=target.hp-hp;
    for(const m of actor.members) {
      const take=Math.min(damage,m.hp);
      damage-=take;m.hp-=take;
    }
  }
  if(hp)return;
  const group=actor.kind==='camp'?'camps':'roamers';
  x[group]=x[group].filter(m=>m.id!==target.id);
  if(actor.role==='盗賊') {
    // Preserve the old seeded roll, including games saved before inventory.
    const kind=new SeededRng(s.seed^Math.imul(actor.id,0x57af217b)).pick(banditLoot);
    event.treasure=items[kind].name;
    if(s.inventory)event.treasureId=grant(s,k.id,kind,events,actor.role).id;
    else event.gold=items[kind].sale;
  } else if (['夜牙獣','放浪魔術師'].includes(actor.role)) event.mana=28;
  else if (actor.role!=='ネズミ') event.gold=20+actor.era*4;
  k.stockpiles.gold+=event.gold;k.stockpiles.mana+=event.mana;
}
function raidFood(s,a,city,events) {
  const guard=Object.values(s.parties).some(p=>occupiesMapTile(p)&&p.ownerId===city.ownerId&&
    hasDog(s,p)&&distance(a.key,p.location)<=2);
  const loss=guard?0:Math.min(4,Math.max(0,city.foodStorage));
  city.foodStorage-=loss;
  events.push({type:'RatRaid',kingdomId:city.ownerId,key:a.key,cityId:city.id,loss,guard});
  a.next=s.currentTurn+2;
}
function attack(s,a,p,events) {
  const army=soldiers(s,p);
  const victims=a.role==='放浪魔術師'?army:army.slice(0,a.members?.filter(m=>m.hp).length??1);
  const amount=Math.max(1,encounter(a).force - fortification(s,p));
  const hits=new Map(victims.map(unit=>[unit.id,{unit,amount,roles:new Set(['area'])}]));
  const {damage}=applyPartyDamage(s,p,victims[0],hits,amount*hits.size,events,
    {defenderPartyId:p.id,attackType:'frontier',attackName:a.role,sourceKey:a.key});
  events.push({type:'TravelerAttack',kingdomId:p.ownerId,partyId:p.id,key:a.key,enemy:a.role,damage});
  updateDerivedCapabilities(s.kingdoms[p.ownerId],s);
  a.next=s.currentTurn+2;
}
function buildable(s,key,cities,camps=s.exploration.camps) {
  return !s.world.tiles[key].ownerId && cities.every(c=>distance(c.centerHex,key)>=4) &&
    camps.every(m=>distance(m.key,key)>=3);
}
// A wandering exile can get stuck circling the same settlement. When ready
// to found a camp, walk one step towards the closest suitable patch of land.
function seekCamp(s,a,cities,camps) {
  const seen=new Set([a.key]),queue=[{key:a.key}];
  for (const step of queue) {
    if (step.first&&buildable(s,step.key,cities,camps))return step.first;
    for (const n of neighbors(s,step.key)) {
      if (seen.has(n.key)||n.water)continue;
      seen.add(n.key);
      if(available(s,n.key))queue.push({key:n.key,first:step.first??n});
    }
  }
}
export function advanceTravelers(s,events) {
  const x=s.exploration;
  if(!x||s.currentTurn<=1)return;
  const rng=new SeededRng(s.seed^Math.imul(s.currentTurn,0x5620a341));
  const cities=Object.values(s.cities);
  for (const camp of x.camps) if(camp.next<=s.currentTurn) {
    spawn(s,'band',events,{...camp,era:s.frontier.era});
    camp.next=s.currentTurn+5;
  }
  for (const a of x.roamers) {
    if(a.next>s.currentTurn)continue;
    a.next=s.currentTurn+1;
    const {range}=travelers[a.role], d=key=>distance(a.key,key);
    const prey=range&&Object.values(s.parties).filter(p=>occupiesMapTile(p)&&!atSea(s,p)&&
      d(p.location)<=5&&soldiers(s,p).length).sort((p,q)=>d(p.location)-d(q.location))[0];
    if(prey&&d(prey.location)<=range) {attack(s,a,prey,events);continue;}
    const city=a.role==='ネズミ'&&cities.slice().sort((c,b)=>d(c.centerHex)-d(b.centerHex))[0];
    if(city&&d(city.centerHex)===1&&a.lastRaid!==s.currentTurn-2) {
      raidFood(s,a,city,events);a.lastRaid=s.currentTurn;continue;
    }
    const options=neighbors(s,a.key).filter(t=>!t.water&&available(s,t.key));
    if(!options.length)continue;
    const goal=prey?.location||city?.centerHex;
    const forward=goal&&options.filter(t=>distance(t.key,goal)<d(goal));
    const away=options.filter(t=>t.key!==a.previous);
    const due=a.role==='放逐者'&&a.built<3&&s.currentTurn>=a.buildAt;
    const build=due&&buildable(s,a.key,cities);
    let step=(due&&!build?seekCamp(s,a,cities):null)??rng.pick(forward?.length?forward:away.length?away:options);
    if (build&&a.built<2) {
      // Do not seal the founder into a coastal dead end behind its own camp.
      const future=[...x.camps,{key:a.key}];
      const escape=t=>seekCamp(s,t,cities,future);
      if(!escape(step))step=options.find(escape)??step;
    }
    a.previous=a.key;
    a.key=step.key;
    if(build) {
      const camp=create(s,a.previous,'前哨地');
      camp.founder=a.id;
      a.built++;a.buildAt=s.currentTurn+4;
      events.push({type:'OutpostBuilt',key:camp.key,founder:a.id});
    }
  }
  if(s.frontier.era>x.era||s.currentTurn%9===0)spawnTravelers(s,rng);
}
