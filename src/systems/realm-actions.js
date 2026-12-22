import { atSea } from '../core/naval-data.js';
import { siteAt, knownSite, hasWonder, wonders, landmarks } from './realm-catalog.js';
import { patron, discover, muster } from './realms.js';
import { distance, frontierEntryError } from './frontier.js';
import { occupiesMapTile } from '../models/party.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { healArmy } from './realm-effects.js';
import { annex } from './realm-independence.js';

export const actionNames={engineers:'技術者招聘',guard:'防衛協定',expedition:'共同遠征',ban:'禁輸',alliance:'軍事同盟',protect:'保護国化',
  annex:'再編入',loan:'借入',extend:'契約延長',ship:'海上輸送',sabotage:'破壊工作',strike:'魔導砲撃',gate:'転移',tunnel:'地下通路',calm:'鎮静',lure:'誘導'};
const support={engineers:15,guard:20,expedition:25,ban:25,alliance:35,protect:60,annex:20,ship:5,sabotage:10};
const money={extend:20};
const magic={strike:24,gate:8,calm:10,lure:15};
const currency={gold:'金',mana:'魔力',popularSupport:'人心'};
const field=p=>occupiesMapTile(p) && p.activationState==='ready' && !p.restOrder && !p.hasMoved && !p.hasAttacked;
const label=p=>'第'+p.id.slice(6)+'隊';

// Both the panel and the command resolver construct choices from current
// state. No client-supplied positions, prices, owners or amounts are trusted.
export function specialOrders(s,id,source) {
  const r=s.realms;
  if (r?.version!==2) return [];
  if (s.exploration&&r.sites[source]&&!s.exploration.charts[id].land.includes(source))return [];
  const k=s.kingdoms[id], site=r.sites[source], fx=r.effects[id], now=s.currentTurn;
  const options=[], armies=Object.values(s.parties), own=armies.filter(p=>p.ownerId===id && !atSea(s,p) && field(p));
  const free=key=>!armies.some(p=>occupiesMapTile(p)&&p.location===key);
  const add=(action,target='-',detail='',reason='',extra={})=>{
    const resource=action in money?'gold':action in magic?'mana':'popularSupport';
    const cost=action==='gate' && knownSite(s,id,'sky')?0:money[action]??magic[action]??support[action]??0;
    const error=reason || (k.stockpiles[resource]<cost?currency[resource]+'不足':'');
    options.push({payload:{source,action,target},text:[actionNames[action],detail,cost?currency[resource]+cost:''].filter(Boolean).join('　'),error,resource,cost,...extra});
  };
  if (site?.kind==='port') {
    if (patron(s,site)!==id) return options;
    const lease=armies.find(p=>p.levy?.tileKey===source);
    const blocked=now<site.available?'再徴兵 T'+site.available:!free(source)?'都市に部隊がいます':'';
    const cooling=site.nextDeal>now?'次の協定 T'+site.nextDeal:'';
    const cities=k.cityIds.map(cid=>s.cities[cid]);
    const rivals=Object.values(s.kingdoms).filter(a=>a.id!==id && a.cityIds.length && (!s.exploration||s.exploration.charts[id].contacts.includes(a.id)));
    const threatened=cities.find(c=>armies.some(p=>p.ownerId!==id && occupiesMapTile(p) && distance(p.location,c.centerHex)<=3 && free(c.centerHex)));
    if (site.id==='lion' && lease?.ownerId===id && occupiesMapTile(lease) && !lease.levy.extended) add('extend','-','＋2ターン');
    if (site.id==='merida') add('loan','-','金60',fx.debt?'残債 金'+fx.debt:'');
    if (site.id==='republic') for (const p of own) if (cities.some(c=>p.location===c.centerHex))
      add('ship',p.id,label(p),free(source)?'':'港が使用中です',{party:p,to:source});
    if (site.id==='narca') for (const [cid,job] of Object.entries(r.projects)) {
      if (s.cities[cid].ownerId!==id && job.work>0) add('sabotage',cid,s.cities[cid].name,cooling);
    }
    if (site.origin) add('annex','-','支持3以上',lease?'契約中です':site.votes[id]<3?'支持が不足しています':
      armies.some(p=>p.ownerId!==id && occupiesMapTile(p) && p.location===source)?'敵が駐留中です':'');
    add('engineers','-','科学12・工事＋6',cooling);
    add('guard','-',threatened?.name??'防衛援軍',blocked||(!threatened?'敵が接近し、中心が空いた都市が必要です':''),{to:threatened?.centerHex});
    add('expedition','-','抜け道の案内と魔境通行',blocked);
    for (const a of rivals) {
      add('ban',a.id,a.name+'・6ターン',cooling);
      add('alliance',a.id,a.name+'への攻撃強化',blocked);
    }
    if (!site.protector || !s.kingdoms[site.protector].cityIds.length) add('protect','-','他国の使節を拒否',cooling);
  } else if (site?.id==='titan' && site.seen.includes(id)) {
    const beast=s.frontier.foes.find(f=>f.special==='大地の巨獣');
    if (site.heat || beast) add('calm');
    if (beast && fx.lure!==now) for (const c of Object.values(s.cities))
      if (c.ownerId!==id && beast.lure!==c.id) add('lure',c.id,c.name);
  } else if (site?.id==='pit') {
    for (const p of own.filter(a=>siteAt(s,a.location)===site))
      for (const [key,t] of Object.entries(r.sites)) if (t!==site && t.seen?.includes(id) && free(key) && !frontierEntryError(s,p,key))
        add('tunnel',p.id+'/'+key,label(p)+' → '+landmarks[t.id].name,'',{party:p,to:key});
  } else if (source==='gates' && hasWonder(s,id,source) && fx.gate!==now) {
    for (const p of own.filter(a=>s.world.tiles[a.location].cityId && s.world.tiles[a.location].ownerId===id))
      for (const cid of k.cityIds) {
        const c=s.cities[cid];
        if (free(c.centerHex)) add('gate',p.id+'/'+cid,label(p)+' → '+c.name,'',{party:p,to:c.centerHex});
      }
  } else if (source==='tower' && hasWonder(s,id,source) && !(fx.strike>now)) {
    const from=s.cities[r.built.tower].centerHex;
    for (const p of armies) if (p.ownerId!==id && occupiesMapTile(p) && distance(from,p.location)<=8)
      add('strike',p.id,s.kingdoms[p.ownerId].name+' '+label(p));
  }
  return options;
}

export function performRealmAction(s,id,{source,action,target},events) {
  const order=specialOrders(s,id,source).find(o=>o.payload.action===action && o.payload.target===target);
  if (!order || order.error) return order?.error || '対象または特別行動が無効です';
  const {resource,cost,party,to}=order;
  const k=s.kingdoms[id], r=s.realms, fx=r.effects[id], site=r.sites[source], now=s.currentTurn;
  k.stockpiles[resource]-=cost;
  const ev={type:'RealmAction',kingdomId:id,source,action,target,cost,resource};
  if (['engineers','sabotage','protect','ban'].includes(action)) site.nextDeal=now+5;
  switch (action) {
    case 'engineers':
      k.progress.science+=12;
      for (const cid of k.cityIds) if (r.projects[cid]) {
        const job=r.projects[cid];
        job.work=Math.min(job.work+6,wonders[job.id].cost);
      }
      break;
    case 'protect': site.protector=id; break;
    case 'ban': (site.ban??={})[target]=now+6; break;
    case 'loan': k.stockpiles.gold+=60; fx.debt=72; break;
    case 'sabotage': r.projects[target].work=Math.max(0,r.projects[target].work-8); break;
    case 'annex': annex(s,k,site); break;
    case 'extend': {
      const lease=Object.values(s.parties).find(p=>p.levy?.tileKey===source).levy;
      lease.extended=true; lease.until+=2; site.available+=2; break;
    }
    case 'guard': case 'alliance': case 'expedition': {
      Object.assign(ev,muster(s,k,source,site));
      const p=s.parties[ev.partyId];
      if (action==='guard') {
        p.location=to;
        for (const uid of p.unitIds) s.units[uid].location=to;
      }
      if (action==='alliance') p.levy.rival=target;
      if (action==='expedition') p.levy.guide=true;
      break;
    }
    case 'strike': healArmy(s,s.parties[target],-30); fx.strike=now+3; break;
    case 'lure': s.frontier.foes.find(f=>f.special==='大地の巨獣').lure=target; fx.lure=now; break;
    case 'calm': site.heat=0; s.frontier.foes=s.frontier.foes.filter(f=>f.special!=='大地の巨獣'); break;
    case 'ship': case 'gate': case 'tunnel':
      if (action==='gate') fx.gate=now;
      party.location=to;
      for (const uid of party.unitIds) s.units[uid].location=to;
      party.movementRemaining=party.attacksRemaining=0;
      party.hasMoved=true; party.activationState='ended';
      ev.partyId=party.id; ev.to=to;
      discover(s,id,[to],events);
      break;
    default: return '未対応の行動です';
  }
  events.push(ev);
  updateDerivedCapabilities(k,s);
}
