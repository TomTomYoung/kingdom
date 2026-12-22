import { command } from './commands.js';
import { neighbors } from './chronicle.js';
import { atSea, vesselOf, vessels, bridgePrice } from './naval-data.js';
import { bridgeError, launchSites, launchError, launchCost, researched } from '../systems/maritime.js';
import { validatePartyAttack } from '../systems/combat-system.js';
import { validateCityAttack } from '../systems/city-siege.js';
import { distance, frontierEntryError } from '../systems/frontier.js';
import { planMarch, validatePartyPath } from '../systems/movement-system.js';
import { cityEntryError } from '../models/city-defense.js';
import { occupiesMapTile } from '../models/party.js';

const ready=p=>p.activationState==='ready' && p.attacksRemaining && !p.restOrder;
const sailing=t=>t.water==='sea';
const bank=t=>t.land && !t.cityId;

// The sea graph has uniform edge costs. Search only that graph, respecting
// occupied cells. Return an ordinary move prefix, never a teleport.
function voyage(s,p,occupied,cities,enemies) {
  const ship=vesselOf(s,p), afloat=atSea(s,p);
  const queue=[{key:p.location,path:[]}], seen=new Set([p.location]);
  const dist=key=>Math.min(...cities.map(c=>distance(key,c.centerHex)));
  const priority=ship?enemies.filter(e=>atSea(s,e)).map(e=>e.location):[];
  const targets=priority.length?priority:cities.map(c=>c.centerHex);
  let best, score=Infinity;
  for (const point of queue) {
    const {key,path}=point;
    if (ship) {
      const value=Math.min(...targets.map(k=>distance(key,k)))+path.length*.15;
      if (value<score) {score=value;best=path;}
      if (value<=ship.range) break;
    }
    for (const t of neighbors(s,key)) {
      if (seen.has(t.key)||occupied.has(t.key)) continue;
      if (sailing(t)) {
        seen.add(t.key);queue.push({key:t.key,path:[...path,t.key]});
      } else if (!ship && bank(t) && (afloat || path.length>=2) &&
          !frontierEntryError(s,p,t.key,key) && !cityEntryError(s,p.ownerId,t.key)) {
        const value=dist(t.key)+path.length*.2;
        if (value<score) {score=value;best=[...path,t.key];}
      }
    }
  }
  if (!best?.length || !afloat && score>=dist(p.location)-1) return;
  const steps=ship?p.movementRemaining:!afloat?1:Math.min(p.movementRemaining,best.length-1||1);
  const route=best.slice(0,steps);
  if (validatePartyPath(s,p,route).ok) return route;
}

export function navalOrder(s,commandId) {
  const id=s.activePlayerId, k=s.kingdoms[id];
  if (!researched(s,id,'工学') || !k.cityIds.length) return;
  const issue=(type,payload)=>command(type,id,s.currentTurn,payload,commandId);
  const parties=Object.values(s.parties).filter(occupiesMapTile);
  const book=s.exploration?.charts[id];
  const own=parties.filter(p=>p.ownerId===id);
  const enemies=parties.filter(p=>p.ownerId!==id&&(!book||own.some(a=>distance(a.location,p.location)<=Math.max(2,vesselOf(s,a)?.range??0))));
  const cities=Object.values(s.cities).filter(c=>c.ownerId!==id&&(!book||book.cities[c.centerHex]));
  // Before finding a foreign capital, chart the coast towards the next
  // sector of the continent. No hidden city is needed to launch a fleet.
  if(book&&!cities.length) {
    const {q,r}=s.world.tiles[s.cities[k.cityIds[0]].centerHex];
    cities.push({centerHex:[-r,q+r,-q].join(',')});
  }
  const army=own.filter(p=>!atSea(s,p)&&!p.levy&&!p.unitIds.some(u=>s.units[u].typeId==='settler'));
  const free=army.filter(p=>ready(p)&&p.movementRemaining&&!enemies.some(e=>distance(p.location,e.location)===1));
  const issued=type=>s.commandLog.some(c=>c.turn===s.currentTurn && c.playerId===id && c.type===type);
  // Avoid parallel bridges at a ford and keep a reserve for reinforcements.
  if (k.stockpiles.gold>=bridgePrice+14 && !issued('BuildBridge')) {
    for (const p of free) for (const t of neighbors(s,p.location)) {
      if (t.water!=='river'||neighbors(s,t.key).some(n=>['bridge','ford','sea'].includes(n.water))) continue;
      const payload={partyId:p.id,tileKey:t.key};
      if (!bridgeError(s,id,payload)) return issue('BuildBridge',payload);
    }
  }
  if (!researched(s,id,'測量と造船')||!cities.length) return;
  const navy=own.filter(p=>vesselOf(s,p)), transports=own.filter(p=>atSea(s,p)&&!vesselOf(s,p));
  const occupied=new Set(parties.map(p=>p.location));
  enemies.sort((a,b)=>Number(atSea(s,b))-Number(atSea(s,a)));
  for (const p of navy.filter(ready)) {
    const enemy=enemies.find(e=>validatePartyAttack(s,p,e,'ranged').ok);
    if (enemy) return issue('AttackParty',{attackerPartyId:p.id,defenderPartyId:enemy.id,attackType:'ranged'});
    const city=cities.find(c=>c.id&&validateCityAttack(s,id,p.id,c.id,'ranged').ok);
    if (city) return issue('AttackCity',{partyId:p.id,cityId:city.id,attackType:'ranged'});
  }
  for (const p of [...transports,...navy]) {
    if (!ready(p)||!p.movementRemaining||p.hasMoved) continue;
    const path=voyage(s,p,occupied,cities,enemies);
    if (path) return issue('MoveParty',{partyId:p.id,path});
  }
  if (navy.length<2 && !issued('LaunchShip')) {
    const sites=launchSites(s,id);
    for (const ship of Object.keys(vessels).reverse()) {
      if (!researched(s,id,vessels[ship].tech)) continue;
      const options=sites.map(data=>({...data,ship})).filter(data=>!launchError(s,id,data)&&
        k.stockpiles.gold>=launchCost(s,s.world.tiles[data.bankKey],ship)+(navy.length?60:5));
      if (options.length) return issue('LaunchShip',options[0]);
    }
  }
  if (army.length<2 || transports.length) return;
  // Send one available field force to an open coast. Prefer the coast
  // already in reach and leave the last home army on land.
  const coastal=free.find(p=>!p.hasMoved&&neighbors(s,p.location).some(sailing));
  if (coastal) {
    const path=voyage(s,coastal,occupied,cities,enemies);
    if (path) return issue('MoveParty',{partyId:coastal.id,path});
    return;
  }
  if (!free.length || issued('LaunchShip')) return;
  const coast=Object.values(s.world.tiles).filter(t=>bank(t)&&(!t.ownerId||t.ownerId===id)
    && !occupied.has(t.key)&&neighbors(s,t.key).some(sailing));
  let best=Infinity, force, target;
  for (const p of free) for (const t of coast) {
    const d=distance(p.location,t.key);
    if (d<best) {best=d;force=p;target=t;}
  }
  if (!force||force.hasMoved) return;
  const path=planMarch(s,force,target.key)?.prefix;
  if (path?.length) return issue('MoveParty',{partyId:force.id,path});
}
