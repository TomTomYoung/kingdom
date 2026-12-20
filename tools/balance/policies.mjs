import { command } from '../../src/core/commands.js';
import { chooseInfrastructureCommand } from '../../src/core/ai-infrastructure.js';
import { chooseExpansionSupplyCommand, isExpansionParty } from '../../src/core/ai-expansion.js';
import { occupiesMapTile } from '../../src/models/party.js';
import { planMarch } from '../../src/systems/movement-system.js';
import { passage, distance, soldiers, stages } from '../../src/systems/frontier.js';
import { forecastAssault, wardCost } from '../../src/systems/frontier-combat.js';
import { previewPartyRest } from '../../src/systems/party-care.js';
import { Hex } from '../../src/world/hex.js';

export const profiles = ['city','econ','hunt','last','switch'];

function develop(s, k, issue) {
  for (const cityId of k.cityIds) {
    const c = s.cities[cityId];
    const policy = c.population < 3 ? 'growth' : k.research.completedTechnologyIds.length < 3 ?
      'science' : 'industry';
    if (c.developmentPolicy !== policy) return issue('SetCityDevelopment',{cityId,policy});
  }
}

function strike(s, p, target, last, issue) {
  const f = s.frontier;
  const ward = s.kingdoms[p.ownerId].stockpiles.mana >= wardCost;
  const shortcut = target === f.vault && ward;
  const report = forecastAssault(s, p, target, ward, shortcut);
  if (report.reason) return null;
  const lethal = report.target.stage===stages.length-1 && report.damage===report.target.hp;
  if (!lethal && (report.fallen || soldiers(s,p).some(u=>u.currentHp<=u.maxHp/2))
      && previewPartyRest(s,p.ownerId,p.id).ok) return issue('RestParty',{partyId:p.id});
  if (report.repelled || (last && !lethal)) return null;
  return issue('AssaultFrontier',{partyId:p.id,tileKey:target,ward,shortcut});
}

function seek(s, k, last, issue, ai) {
  const f = s.frontier;
  const target = last || (f.siege?.stage ?? 0)>=3 ? f.castle : f.vault;
  const parties = Object.values(s.parties).filter(occupiesMapTile);
  const troops = parties.filter(p => p.ownerId===k.id && !isExpansionParty(s,p) &&
    soldiers(s,p).length && passage(s,p));
  const near = p => distance(p.location,target);
  const size = p => soldiers(s,p).length;
  troops.sort((a,b)=>size(b)-size(a) || near(a)-near(b) || a.id.localeCompare(b.id));
  const ready = p => p.activationState==='ready' && p.attacksRemaining;
  // A killing blow is valid for any friendly combat party already in reach.
  if (f.siege?.stage===stages.length-1) {
    for (const p of troops.filter(p=>ready(p) && near(p)===1)) {
      const order = strike(s,p,target,true,issue);
      if (order?.type==='AssaultFrontier') return order;
    }
  }
  const reserved = new Set(troops.slice(0,2).filter(ready));
  const occupied = new Set(parties.map(p=>p.location));
  const space = Hex.range(Hex.fromKey(target),1).some(h=>h.key!==target &&
    h.key!==f.castle && !(h.key===f.vault && (f.siege?.stage??0)<3) && !occupied.has(h.key));
  for (const p of reserved) {
    if (near(p)===1) {
      const order = strike(s,p,target,last,issue);
      if (order) return order;
    } else if (space && !p.hasMoved && p.movementRemaining) {
      const path = planMarch(s,p,target,{adjacent:true})?.prefix;
      if (path?.length) return issue('MoveParty',{partyId:p.id,path});
    }
  }
  // Only hide spent/reserved activations from the planner. No board changes
  // are passed to RuleSystem. End-of-turn tasks always use the actual state.
  const view = {...s, parties:{...s.parties}};
  for (const p of reserved) view.parties[p.id] = {...p, activationState:'ended'};
  for (;;) {
    const order = ai.nextCommand(view);
    if (['SkipTurnAction','EndTurn'].includes(order.type)) return ai.nextCommand(s,{forceEnd:true});
    if (!last || order.type!=='AssaultFrontier' || ![f.vault,f.castle].includes(order.payload.tileKey))
      return order;
    const id = order.payload.partyId;
    view.parties[id] = {...s.parties[id], activationState:'ended'};
  }
}

export function choose(s, policy, ai) {
  if (policy==='city' || (policy==='switch' && s.currentTurn<=60)) return ai.nextCommand(s);
  const k = s.kingdoms[s.activePlayerId];
  const id = 'ai-'+k.id+'-'+s.currentTurn+'-'+(s.commandLog.length+1);
  const issue = (type,payload) => command(type,k.id,s.currentTurn,payload,id);
  if (policy==='econ') return develop(s,k,issue) ??
    chooseInfrastructureCommand(s,k.id,id) ?? chooseExpansionSupplyCommand(s,k.id,id) ?? ai.nextCommand(s);
  if (!k.research.currentTechnologyId) {
    const technologyId = ['writing','engineering','agriculture'].find(id=>!k.research.completedTechnologyIds.includes(id));
    if (technologyId) return issue('SelectResearch',{technologyId});
  }
  return seek(s,k,policy==='last',issue,ai);
}
