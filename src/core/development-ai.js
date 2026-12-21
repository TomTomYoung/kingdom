import { atSea } from '../core/naval-data.js';
import { allItems, allUnits, chronicleLock, developmentOf, districtAt, districtCap,
  knowledge, nationView, plans, siteError, unmet } from './chronicle.js';
import { command } from './commands.js';
import { distance, soldiers } from '../systems/frontier.js';
import { planMarch } from '../systems/movement-system.js';
import { floorLimit, entryError } from '../systems/expedition.js';
import { deploymentTiles, expeditionPayload, floorOf, runs, stranded } from '../systems/sorties.js';
import { occupiesMapTile } from '../models/party.js';
import { getCityTerritoryTiles } from '../systems/city-territory.js';

const priorities={
  T:['文字','工学','製鉄','農業','車輪','精密加工'],
  M:['魔力感知','祖霊信仰','治癒術','獣との交感'],
  C:['狩猟団','定住の掟','常備軍制','市場と広場']
};
const choices=Object.fromEntries(Object.entries(priorities).map(([t,first])=>
  [t,[...new Set([...first,...[...knowledge.values()].filter(n=>n.track===t).map(n=>n.name)])]]));

// The controller chooses ordinary commands and never grants technology,
// units, dungeon rewards or production directly.
export function developmentOrder(s,id) {
  const k=s.kingdoms[s.activePlayerId],c=developmentOf(s,k.id);
  const issue=(type,payload)=>command(type,k.id,s.currentTurn,payload,id);
  if (c.reserve!==12) return issue('Study',{track:'reserve',goal:12});
  for (const [track,options] of Object.entries(choices)) {
    if (c.goals[track]) continue;
    const goal=track==='T' && s.world.geographyVersion && !c.completed.includes('測量と造船')
      ? '測量と造船' : options.find(n=>!c.completed.includes(n));
    if (goal) return issue('Study',{track,goal});
  }
  const view=nationView(s,k.id);
  const explore=expeditionOrder(view,c,issue);
  if (explore) return explore;
  for(const [i,cityId] of k.cityIds.entries()){
    const city=s.cities[cityId];
    if(city.production.currentItemId || city.production.queue.length) continue;
    const sites=c.sites[cityId]??{};
    if(Object.keys(sites).length>=districtCap(city))continue;
    const first=['冒険者街','農業区','牧畜区'][(i+s.turnOrder.indexOf(k.id)-1)%3];
    for(const itemId of [first,'学術区','兵営区','商業区','魔法区','農業区','冒険者街']) {
      if(!plans.has(itemId)||sites[itemId]||city.buildings.includes(itemId)||unmet(c,city,itemId).length) continue;
      const candidates=getCityTerritoryTiles(s,city).filter(t=>!districtAt(s,t.key)&&!siteError(s,city,itemId,t.key));
      const tile=candidates.find(t=>!city.workedTiles.includes(t.key))??candidates[0];
      if(tile)return issue('StartDistrict',{cityId,itemId,tileKey:tile.key});
    }
  }
}

// An expedition uses the closest available regular detachment. Leave a field
// army at home, recover loot before pushing deeper, and release the party
// after the sortie rather than cycling it straight back into the dungeon.
function expeditionOrder(s,c,issue) {
  if(!c.completed.includes('狩猟団'))return;
  const d=c.dungeon;
  const send=(p,action,target)=>issue('Expedition',expeditionPayload(s,p.id,action,target));
  for(const entry of d?.queue??[]) {
    const key=deploymentTiles(s,entry)[0];
    if(key)return send(s.parties[entry.partyId],'deploy',key);
  }
  for(const r of runs(s)) {
    const p=s.parties[r.partyId];
    if(stranded(r))return send(p,'evacuate');
    if(r.pending)return send(p,'leave');
    if(p.activationState!=='ready'||!p.attacksRemaining)continue;
    if (r.encounter) {
      if (r.encounter.kind==='trap') return send(p,p.movementRemaining?'disarm':'flee');
      if (soldiers(s,p).every(u=>u.currentHp<25))return send(p,'flee');
      return send(p,r.encounter.heavy?'guard':'attack');
    }
    if(!p.movementRemaining) continue;
    if(!r.food || floorOf(s,r).cleared || (r.room===6 && soldiers(s,p).length<2))return send(p,'return');
    const next={0:1,1:3,3:6,6:7}[r.room];
    return next ? send(p,'explore',next) : send(p,'return');
  }
  if(runs(s).length || d?.queue.length || (d && d.cleared>=floorLimit(c)))return;
  if (d && s.currentTurn%10>2) return;
  const armies=Object.values(s.parties).filter(p=>p.ownerId===c.ownerId && !atSea(s,p) && occupiesMapTile(p) && !p.levy &&
    soldiers(s,p).length && !p.unitIds.some(id=>s.units[id].typeId==='settler'));
  if(armies.length<2)return;
  const dist=p=>distance(c.entrance,p.location);
  const p=armies.filter(p=>p.activationState==='ready' && p.attacksRemaining && !p.restOrder && dist(p)<=3)
    .sort((a,b)=>dist(a)-dist(b))[0];
  if(!p)return;
  if(p.location===c.entrance){
    if(!entryError(s,p))return d?send(p,'enter',floorLimit(c)):send(p,'survey');
  }else if(p.movementRemaining){
    const path=planMarch(s,p,c.entrance)?.prefix;
    if(path?.length)return issue('MoveParty',{partyId:p.id,path});
  }
}

const recruits=[...plans.values()].filter(p=>p.kind==='unit' && allUnits[p.name])
  .sort((a,b)=>b.era-a.era || allUnits[b.name].meleeStrength-allUnits[a.name].meleeStrength);
export function trainable(s,city,types) {
  if(!s.unified)return types;
  const available=types.filter(id=>!chronicleLock(s,city,id));
  const fresh=recruits.find(p=>!chronicleLock(s,city,p.name));
  if(fresh && (s.currentTurn+Number(city.id.split('-')[1]))%3!==0) {
    const cost=allItems[fresh.name].productionCost;
    if(cost<=Math.max(25,city.yieldSummary.production*8))available.unshift(fresh.name);
  }
  return available;
}
