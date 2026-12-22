import { atSea } from '../core/naval-data.js';
import { specialOrders } from '../systems/realm-actions.js';
import { buildingPool } from '../systems/realm-catalog.js';
import { command } from './commands.js';
import { isExpansionParty } from './ai-expansion.js';
import { occupiesMapTile } from '../models/party.js';
import { isCityDefended } from '../models/city-defense.js';
import { validatePartyAttack } from '../systems/combat-system.js';
import { previewPartyRest } from '../systems/party-care.js';
import { planMarch } from '../systems/movement-system.js';
import { distance, passage, soldiers, stages } from '../systems/frontier.js';
import { forecastAssault, wardCost } from '../systems/frontier-combat.js';
import { diplomacyError, patron, projectError } from '../systems/realms.js';

function policy(s,k,issue,armies,threatened) {
  const cities=k.cityIds.map(id=>s.cities[id]);
  const near=key=>Math.min(...cities.map(c=>distance(c.centerHex,key)));
  const ports=Object.entries(s.realms.sites).filter(([key,t])=>t.kind==='port' && (!s.exploration||s.exploration.charts[k.id].land.includes(key)))
    .sort(([a],[b])=>near(a)-near(b));
  const transact=(tileKey,action)=>diplomacyError(s,k.id,{tileKey,action}) ? null :
    issue('FreeCity',{tileKey,action});
  const support=k.stockpiles.popularSupport;
  const underArms=armies.some(p=>p.levy);
  const expanded=s.realms.version===2;
  if (expanded && s.cities[s.realms.built.tower]?.ownerId===k.id) {
    const shot=specialOrders(s,k.id,'tower').find(o=>!o.error);
    if (shot) return issue('RealmAction',shot.payload);
  }
  for (const [key,site] of ports.slice(0,2)) {
    if (patron(s,site)!==k.id && support>=18) {
      const order=transact(key,'envoy');
      if (order) return order;
    }
    if (expanded && patron(s,site)===k.id && (support>=15 || site.id==='lion')) {
      const choice=specialOrders(s,k.id,key).find(o=>{
        if (o.error) return false;
        switch(o.payload.action) {
          case 'annex': return true;
          case 'guard': return threatened && !underArms;
          case 'extend': return k.stockpiles.gold>=40;
          case 'expedition': return !underArms && s.currentTurn>=36;
          case 'alliance': return !underArms && support>=42 && !threatened;
          case 'engineers': return support>=24 && k.cityIds.some(cid=>s.realms.projects[cid]);
          case 'sabotage': return support>=20;
          default: return false;
        }
      });
      if (choice) return issue('RealmAction',choice.payload);
    }
    if (!underArms && (threatened || s.currentTurn>=9 || armies.length<2 && s.currentTurn>=5)) {
      const order=transact(key,'levy');
      if (order) return order;
    }
    if (support>=(expanded && underArms?12:22) && s.currentTurn>=3) {
      const order=transact(key,'trade');
      if (order) return order;
    }
  }
  if (threatened || s.currentTurn<9 || s.currentTurn>85) return;
  if (k.cityIds.some(id=>s.realms.projects[id])) return;
  const ids=buildingPool(s), index=(s.seed+s.turnOrder.indexOf(k.id))%ids.length;
  for (const wonderId of [...ids.slice(index),...ids.slice(0,index)]) {
    const cityId=cities.find(c=>c.yieldSummary.production>=2 && !projectError(s,k.id,{cityId:c.id,wonderId}))?.id;
    if (cityId) return issue('Wonder',{cityId,wonderId});
  }
}

// If the countries keep fighting each other for three whole rounds without
// damaging the throne, resume the siege. The command log survives worker hops.
function stalled(s,target) {
  for (let i=s.commandLog.length-1;i>=0;i--) {
    const c=s.commandLog[i];
    if (c.turn<s.currentTurn-3) return true;
    if (c.type==='AssaultFrontier' && c.payload.tileKey===target) return false;
  }
  return false;
}

function assault(s,p,target,issue,onlyFinish,enemies) {
  const ward=s.kingdoms[p.ownerId].stockpiles.mana>=wardCost;
  const shortcut=target===s.frontier.vault && ward;
  const r=forecastAssault(s,p,target,ward,shortcut);
  if (r.reason) return;
  const lethal=r.target.stage===stages.length-1 && r.damage===r.target.hp;
  if (onlyFinish && !lethal) return;
  if (!lethal) {
    if ((r.fallen || soldiers(s,p).some(u=>u.currentHp<=u.maxHp/2)) && previewPartyRest(s,p.ownerId,p.id).ok)
      return issue('RestParty',{partyId:p.id});
    // A nearby rival can finish a weakened boss on its own turn. Contest
    // the approach with normal attacks, with no special claim on the kill.
    if (r.target.stage===stages.length-1 && r.target.hp-r.damage<=150 && !stalled(s,target)) {
      for (const enemy of enemies) if (distance(enemy.location,target)<=2 && passage(s,enemy)) {
        for (const attackType of ['ranged','melee']) if (validatePartyAttack(s,p,enemy,attackType).ok)
          return issue('AttackParty',{attackerPartyId:p.id,defenderPartyId:enemy.id,attackType});
      }
    }
  }
  if (!r.repelled) return issue('AssaultFrontier',{partyId:p.id,tileKey:target,ward,shortcut});
}

function march(s,p,key,adjacent,issue) {
  const path=planMarch(s,p,key,{adjacent})?.prefix;
  if (path?.length) return issue('MoveParty',{partyId:p.id,path});
}

export function continentPlan(s,id,reserved) {
  const k=s.kingdoms[s.activePlayerId], f=s.frontier;
  const issue=(type,payload)=>command(type,k.id,s.currentTurn,payload,id);
  const parties=Object.values(s.parties).filter(occupiesMapTile);
  const own=parties.filter(p=>p.ownerId===k.id && !atSea(s,p) && !isExpansionParty(s,p) && soldiers(s,p).length);
  const enemies=parties.filter(p=>p.ownerId!==k.id);
  const ready=p=>p.activationState==='ready' && p.attacksRemaining && !p.restOrder;
  const stage=f.siege?.stage??0, target=stage>=3 ? f.castle : f.vault;
  const d=p=>distance(p.location,target);
  const strength=p=>soldiers(s,p).reduce((hp,u)=>hp+u.currentHp,0);
  const travel=p=>d(p)+(p.levy && p.levy.until-s.currentTurn<=d(p)/2 ? 20 : 0);
  const hunters=own.filter(p=>passage(s,p)).sort((a,b)=>
    travel(a)-travel(b)+(strength(b)-strength(a))/32 || a.id.localeCompare(b.id));
  if (stage===stages.length-1) for (const p of hunters.filter(ready)) {
    if (d(p)>3) continue;
    if (d(p)===1) {
      const order=assault(s,p,target,issue,true,enemies);
      if (order) return order;
    } else {
      const path=planMarch(s,p,target,{adjacent:true})?.prefix;
      if (path?.length && assault(s,{...p,location:path.at(-1)},target,issue,true,enemies))
        return issue('MoveParty',{partyId:p.id,path});
    }
  }
  if (stage===stages.length-1) {
    // A volley by two or more friendly armies can secure the kill this turn.
    let mana=k.stockpiles.mana, damage=0, first;
    for (const p of hunters.filter(ready)) {
      if (d(p)!==1) continue;
      const ward=mana>=wardCost, r=forecastAssault(s,p,target,ward);
      if (r.reason || r.repelled) continue;
      if (ward) mana-=wardCost;
      first??=issue('AssaultFrontier',{partyId:p.id,tileKey:target,ward});
      damage+=r.damage;
      if (damage>=r.target.hp) return first;
    }
  }
  const threatened=k.cityIds.some(cid=>enemies.some(p=>distance(p.location,s.cities[cid].centerHex)<=3));
  const order=policy(s,k,issue,own,threatened);
  if (order) return order;
  // Look only at the short command history. Worker games omit past events.
  let captured=false;
  for (let i=s.commandLog.length-1;i>=0;i--) {
    const c=s.commandLog[i];
    if (c.turn<=s.currentTurn-10) break;
    if (c.type!=='CaptureCity' || c.playerId!==k.id) continue;
    captured=true;
    const city=s.cities[c.payload.cityId];
    if (city?.ownerId!==k.id || c.turn<s.currentTurn-3) continue;
    const guard=own.find(p=>p.location===city.centerHex);
    if (guard && !enemies.some(p=>distance(p.location,guard.location)<=2)) reserved.add(guard.id);
  }
  // Stagger the first expedition. Once another army opens the castle,
  // even a nation on the defensive can send a second line to the throne.
  const large=s.world.radius===24 || s.scenarioObjective.participantIds.length===6;
  const dispatch=(large?36:48)+((s.seed+7*s.turnOrder.indexOf(k.id))%16);
  const late=s.currentTurn>=(large?60:74);
  if (stage>=3 || late || (s.currentTurn>=dispatch && (!threatened && !captured || own.length>=4))) {
    const count=stage>=3 || late ? 2 : 1;
    for (const p of hunters.filter(p=>!reserved.has(p.id)).slice(0,count)) {
      if (!ready(p)) continue;
      if (d(p)===1) {
        const attack=assault(s,p,target,issue,false,enemies);
        if (attack) return attack;
        if (!enemies.some(e=>distance(e.location,p.location)<=2)) reserved.add(p.id);
      } else if (p.hasMoved) {
        reserved.add(p.id);
      } else if (p.movementRemaining) {
        const move=march(s,p,target,true,issue);
        if (move) return move;
      }
    }
  }
  // Commit nearby reinforcements to an exposed last city. Never abandon
  // the throne to do so. Regular tactical fire handles the final approach.
  for (const p of own.filter(ready)) {
    if (reserved.has(p.id) || p.hasMoved || !p.movementRemaining || enemies.some(e=>distance(e.location,p.location)<=2)) continue;
    const city=Object.values(s.cities).find(c=>c.ownerId!==k.id && (!s.exploration||s.exploration.charts[k.id].cities[c.centerHex]) && s.kingdoms[c.ownerId].cityIds.length===1 &&
      distance(c.centerHex,p.location)<=6 && !enemies.some(e=>e.ownerId===c.ownerId && distance(e.location,c.centerHex)<=2));
    if (city && (!isCityDefended(s,city) || distance(p.location,city.centerHex)>3)) {
      const move=march(s,p,city.centerHex,isCityDefended(s,city),issue);
      if (move) return move;
    }
    if (threatened || stage>=3) continue;
    const hut=Object.keys(s.exploration?.huts??{}).find(key=>distance(key,p.location)<=2);
    if (hut) {
      const move=march(s,p,hut,false,issue);
      if (move) return move;
    }
    const site=Object.entries(s.realms.sites).find(([key,t])=>t.kind==='landmark' && !t.seen.includes(k.id) &&
      distance(key,p.location)<=2 && !parties.some(a=>a.location===key));
    if (site) {
      const move=march(s,p,site[0],false,issue);
      if (move) return move;
    }
  }
}
