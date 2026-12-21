import { vesselOf, atSea } from '../core/naval-data.js';
import { Hex } from '../world/hex.js';
import { RULESET } from '../core/ruleset.js';
import { ABILITIES } from '../core/abilities.js';
import { isActiveUnit, occupiesMapTile } from '../models/party.js';
import { distance, inWaste, reserved } from './frontier.js';
import { ports, wonders, siteAt, hasWonder, knownSite } from './realm-catalog.js';

const advance=(u,n)=>{
  if (u.rangedStrength>u.meleeStrength) u.rangedStrength+=n;
  else u.meleeStrength+=n;
};
export function adjustCorps(s,p,id) {
  const t=ports[id].traits;
  if (!t) return;
  if (t.speed) p.movementRemaining=p.movementMaximum=t.speed;
  for (const uid of p.unitIds) {
    const u=s.units[uid];
    u.armor+=t.armor??0;
    u.meleeStrength+=t.melee??0;
    u.rangedStrength+=t.ranged??0;
    u.magicStrength+=t.magic??0;
  }
}

export function extraCondition(s,id,c,w) {
  const condition=wonders[w].condition;
  if (!condition) return null;
  const known=Object.values(s.realms.sites).filter(t=>t.seen?.includes(id)).length;
  const cities=s.kingdoms[id].cityIds.length;
  const requirements={temple:'monument',silo:'granary',rampart:'walls',tower:'library',forge:'workshop'};
  const ok=requirements[w]?c.buildings.includes(requirements[w]):
    w==='tomb'?Hex.range(Hex.fromKey(c.centerHex),2).some(h=>s.world.tiles[h.key]?.terrainId==='hills'):
    w==='base'?known>=2:w==='shrine'?known>=3:w==='round'?c.population>=3:cities>=(w==='roads'?3:2);
  return ok?null:'着工条件　'+condition;
}

export function healArmy(s,p,n) {
  for (const uid of p.unitIds) {
    const u=s.units[uid];
    if (isActiveUnit(u)) u.hp=u.currentHp=Math.min(u.maxHp,Math.max(1,u.currentHp+n));
  }
}

export function applyTrade(s,k,site,events) {
  const id=site.id, fx=s.realms.effects[k.id];
  if (knownSite(s,k.id,'coral')) k.stockpiles.gold+=12;
  if (id==='khara') fx.horses=s.currentTurn+3;
  if (id==='abyss') fx.guide=s.currentTurn+4;
  if (id==='narca') fx.intel=s.currentTurn+4;
  for (const cid of k.cityIds) {
    if (id==='milea') s.cities[cid].foodStorage+=8;
    const job=s.realms.projects[cid];
    if (job && id==='bazar') job.work=Math.min(job.work+8,wonders[job.id].cost);
  }
  for (const p of Object.values(s.parties)) {
    if (p.ownerId!==k.id || !occupiesMapTile(p)) continue;
    if (id==='hospice') healArmy(s,p,25);
    for (const uid of p.unitIds) {
      const u=s.units[uid];
      if (!isActiveUnit(u) || u.typeId==='settler') continue;
      if (!p.levy && ['veterans','blackiron'].includes(id) && (u[id]??0)<6) {
        if (id==='veterans') advance(u,2);
        else u.defenseStrength+=2;
        u[id]=(u[id]??0)+2;
      }
      for (const spell of Object.keys(u.charges))
        if (id==='hospice' && spell==='heal' || id==='magi' && spell.startsWith('arcane-'))
          u.charges[spell]=ABILITIES[spell].initialCharges;
    }
  }
  events.push({type:'TradeService',kingdomId:k.id,siteId:id});
}

// A site may create a named monster. Regular encounter caps, combat,
// occupancy checks, monster AI and victory rules still apply.
function awaken(s,key,name,events) {
  const f=s.frontier;
  if (f.foes.length>=4+Math.ceil(f.era/2) || f.foes.some(x=>x.special===name)) return false;
  const cell=Hex.range(Hex.fromKey(key),3).find(h=>{
    const t=s.world.tiles[h.key];
    return t && t.terrainId!=='void' && !t.cityId && !reserved(s,t.key) &&
      !Object.values(s.units).some(u=>isActiveUnit(u) && u.location===t.key);
  });
  if (!cell) return false;
  const x={kind:'beast',special:name,era:f.era,id:++f.serial,key:cell.key,
    hp:name==='大地の巨獣'?360:40+(f.era-1)*25,next:s.currentTurn+2};
  f.foes.push(x);
  events.push({type:'FrontierSpawned',...x,enemy:name});
  return true;
}

// Called only after authoritative damage, never in combat previews.
export function recordDeaths(s,before,events) {
  if (s.realms?.version!==2) return;
  for (const e of events.filter(e=>e.type==='CombatDamage' && !e.remainingHp)) {
    const u=s.units[e.targetUnitId], p=s.parties[u?.partyId];
    if (!p || !isActiveUnit(before.units[u.id]) || u.fellOn===s.currentTurn) continue;
    const k=s.kingdoms[p.ownerId];
    u.fellOn=s.currentTurn;
    if (knownSite(s,k.id,'dead')) k.stockpiles.mana+=2;
    if (Object.entries(s.realms.sites).some(([key,t])=>t.id==='dead' && distance(key,p.location)<=3))
      awaken(s,p.location,'亡者',events);
    if (p.levy) continue;
    if (hasWonder(s,k.id,'tomb')) {
      k.stockpiles.popularSupport=Math.min(100,k.stockpiles.popularSupport+2);
      k.progress.culture+=4;
    }
    if (hasWonder(s,k.id,'shrine') && before.parties[p.id]?.leaderUnitId===u.id) u.revive=s.currentTurn+3;
  }
}

function revive(s,k,events) {
  const c=s.cities[s.realms.built.shrine];
  if (c?.ownerId!==k.id) return;
  for (const uid of k.unitIds) {
    const u=s.units[uid],p=s.parties[u.partyId];
    if (!p || !(u.revive<=s.currentTurn) || u.currentHp || p.levy) continue;
    if (!occupiesMapTile(p)) {
      if (Object.values(s.parties).some(a=>occupiesMapTile(a) && a.location===c.centerHex)) continue;
      p.location=c.centerHex;
      p.status='active';
      for (const id of p.unitIds) s.units[id].location=p.location;
    }
    u.status='active';
    u.hp=u.currentHp=Math.ceil(u.maxHp/2);
    delete u.revive;
    events.push({type:'HeroRevived',kingdomId:k.id,unitId:uid,partyId:p.id});
    break;
  }
}

export function resetAtlasParty(s,p) {
  if (atSea(s,p)) {
    p.movementMaximum=vesselOf(s,p)?.speed??2;
    return;
  }
  if (s.realms?.version!==2) return;
  const k=p.ownerId, site=s.realms.sites[p.levy?.tileKey];
  const speed=site && ports[site.id].traits?.speed;
  const domestic=s.world.tiles[p.location].ownerId===k && hasWonder(s,k,'roads');
  p.movementMaximum=(speed||2)+Number(s.realms.effects[k].horses>=s.currentTurn)+(domestic?2:0);
  if (!p.levy && hasWonder(s,k,'round') && occupiesMapTile(p)) {
    const u=s.units[p.leaderUnitId];
    if (!u.hero && isActiveUnit(u) && u.typeId!=='settler') {
      u.hero=true; advance(u,6);
      u.maxHp+=20;
      u.currentHp+=20; u.hp=u.currentHp;
    }
  }
}

// The turn engine increments currentTurn before settling the previous turn.
export function settleAtlas(s,events) {
  const r=s.realms, turn=Math.max(1,s.currentTurn-1);
  const armies=Object.values(s.parties).filter(occupiesMapTile);
  for (const k of Object.values(s.kingdoms)) {
    if (!k.cityIds.length) continue;
    const fx=r.effects[k.id];
    if (fx.debt) {
      const pay=Math.min(12,fx.debt,k.stockpiles.gold);
      fx.debt-=pay; k.stockpiles.gold-=pay;
    }
    const cities=k.cityIds.map(cid=>s.cities[cid]);
    if (hasWonder(s,k.id,'temple')) k.stockpiles.popularSupport=Math.min(100,k.stockpiles.popularSupport+2);
    if (hasWonder(s,k.id,'silo')) {
      cities.sort((a,b)=>a.population-b.population);
      for (const c of cities) c.foodStorage+=2;
      const first=cities[0], last=cities.at(-1);
      if (first.population<last.population) {last.foodStorage-=2;first.foodStorage+=2;}
    }
    if (hasWonder(s,k.id,'rampart')) for (const c of cities)
      if (c.buildings.includes('walls') && c.defense.hp>0) c.defense.wallHp=Math.min(RULESET.cityDefense.wallHp,c.defense.wallHp+10);
    if (hasWonder(s,k.id,'base')) for (const p of armies) if (p.ownerId===k.id && inWaste(s,p.location)) healArmy(s,p,10);
    revive(s,k,events);
  }
  for (const [key,t] of Object.entries(r.sites)) {
    if (t.kind!=='landmark') continue;
    if (t.id==='tree' || t.id==='falls') for (const c of Object.values(s.cities)) {
      if (distance(c.centerHex,key)>4) continue;
      c.foodStorage+=t.id==='tree'?2:3;
      if (t.id==='tree') s.kingdoms[c.ownerId].stockpiles.mana+=2;
    }
    if (t.id==='tree' || t.id==='volcano' && turn%6===0) {
      for (const p of armies) if (t.area.some(cell=>distance(p.location,cell)<=1)) healArmy(s,p,t.id==='tree'?12:-20);
      if (t.id==='volcano') events.push({type:'Eruption',tileKey:key});
    }
    if (!armies.some(p=>siteAt(s,p.location)===t)) continue;
    if (t.id==='dragon' && turn%3===0) awaken(s,key,'骨竜',events);
    if (t.id==='titan' && !s.frontier.foes.some(f=>f.special==='大地の巨獣')) {
      t.heat=Math.min(3,t.heat+1);
      if (t.heat===3 && awaken(s,key,'大地の巨獣',events)) t.heat=0;
    }
  }
}

export function fallsProduction(s,c) {
  if (s.realms?.version!==2 || !c.buildings.includes('workshop')) return 0;
  return Object.entries(s.realms.sites).some(([key,t])=>t.id==='falls' && distance(c.centerHex,key)<=4)?2:0;
}
