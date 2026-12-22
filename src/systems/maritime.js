import { developmentOf, districtAt, neighbors } from '../core/chronicle.js';
import { vessels, bridgePrice } from '../core/naval-data.js';
import { occupiesMapTile, isActiveUnit, createParty } from '../models/party.js';
import { createUnit } from '../models/unit.js';
import { changeTile } from '../world/snapshot.js';
import { Hex } from '../world/hex.js';

export const researched=(s,id,name)=>!!s.world.geographyVersion && !!developmentOf(s,id)?.completed.includes(name);
const nextTo=(a,b)=>Hex.fromKey(a).distance(Hex.fromKey(b))===1;
const ended=p=>{
  p.activationState='ended';
  p.movementRemaining=p.attacksRemaining=p.reactionCharges=0;
};
function fieldError(s,id,p) {
  if (!occupiesMapTile(p)||p.ownerId!==id||s.world.tiles[p.location].water||
    !p.unitIds.some(uid=>isActiveUnit(s.units[uid]) && s.units[uid].typeId!=='settler'))
    return '陸上にいる自国の戦闘部隊が必要です';
  if (p.activationState!=='ready'||!p.movementRemaining||!p.attacksRemaining||p.restOrder)
    return '移動力と攻撃回数を残した部隊が必要です';
}
export function bridgeError(s,id,{partyId,tileKey}) {
  const p=s.parties[partyId], t=s.world.tiles[tileKey];
  if (!researched(s,id,'工学')) return '「工学」の習得が必要です';
  if (t?.water!=='river') return '橋のない川を指定してください';
  const problem=fieldError(s,id,p);
  if (problem) return problem;
  if (!nextTo(p.location,tileKey)) return '川に隣接する陸地まで移動してください';
  if (s.kingdoms[id].stockpiles.gold<bridgePrice) return '架橋には金貨'+bridgePrice+'が必要です';
}

export const launchDiscount = dock => dock==='軍港区'?20:dock==='港湾区'?10:0;
export function launchCost(s,bank,ship) {
  const dock=districtAt(s,bank.key);
  const built=s.cities[bank.territoryCityId]?.buildings.includes(dock);
  const discount=built?launchDiscount(dock):0;
  return vessels[ship].gold-discount;
}
export function launchError(s,id,{bankKey,tileKey,ship,partyId}) {
  const bank=s.world.tiles[bankKey], t=s.world.tiles[tileKey];
  if (!Object.hasOwn(vessels,ship)) return '艦種を指定してください';
  if (!researched(s,id,'測量と造船')) return '「測量と造船」の習得が必要です';
  if (!researched(s,id,vessels[ship].tech)) return '「'+vessels[ship].tech+'」の習得が必要です';
  if (!bank?.land||t?.water!=='sea'||!nextTo(bankKey,tileKey)) return '海に面した陸地とその隣の海を指定してください';
  if (bank.ownerId && bank.ownerId!==id) return '他国の領土では建造できません';
  if (partyId!==undefined) {
    const p=s.parties[partyId], reason=fieldError(s,id,p);
    if (reason) return reason;
    if (p.location!==bankKey) return '建造部隊を海岸に置いてください';
  } else if (bank.ownerId!==id) return '未所有の海岸には自国の部隊が必要です';
  if (Object.values(s.parties).some(p=>occupiesMapTile(p) &&
      (p.location===tileKey || p.location===bankKey&&p.ownerId!==id))) return '海岸か進水先が占有されています';
  if (s.commandLog.some(c=>c.turn===s.currentTurn && c.type==='LaunchShip' && c.payload.bankKey===bankKey))
    return '同じ海岸での建造は1ターンに1隻です';
  if (s.kingdoms[id].stockpiles.gold<launchCost(s,bank,ship)) return '建造に必要な金貨が不足しています';
}

// Supply the player and AI with the same coastal launch points. A field
// detachment can establish a beachhead without a pre-existing harbour.
export function launchSites(s,id) {
  const sites=[];
  const onShore=new Map(Object.values(s.parties).filter(p=>p.ownerId===id&&occupiesMapTile(p)).map(p=>[p.location,p]));
  for (const t of Object.values(s.world.tiles)) {
    if (!t.land || !(t.ownerId===id || !t.ownerId&&onShore.has(t.key))) continue;
    for (const n of neighbors(s,t.key)) if (n.water==='sea') {
      const data={bankKey:t.key,tileKey:n.key};
      if (!t.ownerId) data.partyId=onShore.get(t.key).id;
      sites.push(data);
    }
  }
  return sites;
}
export function maritimeOrder(s,{playerId:id,type,payload:data},events) {
  const bridge=type==='BuildBridge', err=(bridge?bridgeError:launchError)(s,id,data);
  if (err) return err;
  const t=s.world.tiles[data.tileKey];
  if (data.partyId) ended(s.parties[data.partyId]);
  if (bridge) {
    s.kingdoms[id].stockpiles.gold-=bridgePrice;
    changeTile(s.world,t,{terrainId:'plains',water:'bridge',builderId:id});
    events.push({type:'BridgeBuilt',ownerId:id,partyId:data.partyId,tileKey:t.key,gold:bridgePrice});
  } else {
    const gold=launchCost(s,s.world.tiles[data.bankKey],data.ship);
    s.kingdoms[id].stockpiles.gold-=gold;
    const uid='unit-'+s.nextIds.unit++, pid='party-'+s.nextIds.party++;
    const u=createUnit(uid,id,data.ship,t.key), p=createParty(pid,id,[uid],t.key);
    u.partyId=pid;
    u.movement=p.movementMaximum=vessels[data.ship].speed;
    ended(p);
    s.units[uid]=u;
    s.parties[pid]=p;
    s.kingdoms[id].unitIds.push(uid);
    events.push({type:'ShipLaunched',ownerId:id,partyId:pid,unitId:uid,ship:data.ship,tileKey:t.key,gold});
  }
}
