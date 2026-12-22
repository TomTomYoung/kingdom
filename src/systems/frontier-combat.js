import { participatingUnits } from './combat-attacks.js';
import { clearShot } from './field-terrain.js';
import { bestStrike, itemBonus, wear, bounty, items } from '../systems/items.js';
import { faithBonus } from '../systems/faith.js';
import { settleEncounter } from './travelers.js';
import { hasDog } from './exploration.js';
import { atSea } from '../core/naval-data.js';
import { knownSite, hasWonder } from './realm-catalog.js';
import { applyPartyDamage } from './combat-system.js';
import { isProtectionDisabled } from './damage-grid.js';
import { physicalDamage } from './damage-mitigation.js';
import { occupiesMapTile } from '../models/party.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { stages, stageHp, frontierTarget, soldiers, passage, gateText, distance } from './frontier.js';

export const wardCost=6;

// A sortie attacks one adjacent position. Compute both sides' losses here,
// so the preview uses exactly the same participants, rounding and armour.
function strongest(s,p,u) {
  return bestStrike(s,u,{melee:faithBonus(s,p.ownerId,'melee'),ranged:faithBonus(s,p.ownerId,'ranged'),magic:faithBonus(s,p.ownerId,'magic')});
}
export function forecastAssault(s,p,key,ward=false,shortcut=false,attackType) {
  const target=frontierTarget(s,key,p?.ownerId);
  const fail=reason=>({reason,target});
  if (atSea(s,p)) return fail('海上からは討伐できません');
  if (!target || target.cleared) return fail('討伐対象がいません');
  if (target.locked) return fail('封竜の迷宮の地下3層を突破すると開城します');
  if (shortcut && target.kind!=='vault') return fail('抜け道は封竜の迷宮でのみ使えます');
  if (!occupiesMapTile(p) || p.ownerId!==s.activePlayerId) return fail('地上の自軍部隊を選択してください');
  const gap=distance(key,p.location);
  if (attackType && (!s.unified?.orders || !['melee','ranged','magic'].includes(attackType) || gap<1)) return fail('攻撃方法が不正です');
  if (attackType==='ranged' && !clearShot(s,p.location,key)) return fail('地形に遮られて射線が通りません');
  const army=attackType ? participatingUnits(s,p,attackType,gap) : soldiers(s,p).filter(u=>!isProtectionDisabled(u));
  if (attackType && !army.length) return fail('この距離で指定した攻撃を使える兵がいません');
  const strikeOf=u=>attackType ? {stat:attackType,value:u[attackType+'Strength']+itemBonus(s,u,attackType)+faithBonus(s,p.ownerId,attackType)} : strongest(s,p,u);
  if (!army.length) return fail('戦闘員が必要です');
  if (target.total && !passage(s,p)) return fail(gateText(s));
  if (s.unified?.orders && p.movementRemaining<1) return fail('攻撃に必要な移動力が残っていません');
  if ((!attackType || target.total) && gap!==1) return fail('隣接マスまで進軍してください');
  if (s.phase!=='PLAYER_ACTION'||p.activationState!=='ready'||!p.attacksRemaining||p.restOrder)
    return fail('次の手番に攻撃できます');
  if (ward && s.kingdoms[p.ownerId].stockpiles.mana<wardCost) return fail('魔力が不足しています');
  const forged=hasWonder(s,p.ownerId,'forge');
  const extra=forged ? (knownSite(s,p.ownerId,'dragon')?2:1) : 0;
  const frost=ward && s.realms && knownSite(s,p.ownerId,'frost');
  const power=army.reduce((n,u)=>n+strikeOf(u).value*
    (.5+.5*u.currentHp/u.maxHp)*(u===army[0]?1+extra:1),0);
  const guided=!!p.levy?.guide || hasWonder(s,p.ownerId,'base') || s.realms?.effects?.[p.ownerId]?.guide>=s.currentTurn ||
    s.realms?.sites[p.levy?.tileKey]?.id==='abyss' || army.some(u=>["洞窟案内人","測量士","遺跡調査員"].includes(u.typeId));
  const multiplier=(s.chronicle?1.65:1.25)*(.75+p.morale/400)*(shortcut?1.45:1);
  const strike=Math.max(1,Math.round(power*multiplier*(target.kind==='roamer'&&hasDog(s,p)?1.5:1)));
  const force=target.total ? (s.chronicle?25:13)+target.stage*3 : target.force??7+target.era*2;
  const hits=army.map(unit=>{
    if (attackType && attackType!=='melee' && !target.total) return {unit,raw:0,loss:0};
    const raw=Math.max(1,Math.round((force-(unit.defenseStrength+itemBonus(s,unit,'defense')+faithBonus(s,p.ownerId,'defense')-15)*.45)*(ward ? (frost ? .4 : .5) : 1)*(shortcut && !guided ? 1.6 : 1)));
    return {unit,raw,loss:Math.min(unit.currentHp,physicalDamage(raw,unit))};
  });
  const loss=hits.reduce((n,h)=>n+h.loss,0);
  const fallen=hits.filter(h=>h.loss===h.unit.currentHp).length;
  const repelled=fallen===army.length;
  const damage=Math.min(target.hp-Number(repelled),strike);
  return {target,damage,hits,loss,fallen,repelled,guided};
}

export function resolveAssault(s,{partyId,tileKey,ward,shortcut=false,attackType},events) {
  const p=s.parties[partyId], f=s.frontier;
  const report=forecastAssault(s,p,tileKey,ward,shortcut,attackType);
  if (report.reason) return report.reason;
  const {target,damage,hits,repelled}=report;
  const k=s.kingdoms[p.ownerId];
  if (ward) k.stockpiles.mana-=wardCost;
  p.hasAttacked=true;
  p.attacksRemaining=0;
  p.movementRemaining=0;
  p.activationState='ended';
  for(const {unit} of hits)wear(s,[unit],attackType??strongest(s,p,unit).stat,events);
  const allocations=new Map(hits.map(({unit,raw})=>[unit.id,{unit,amount:raw,roles:new Set(['area'])}]));
  if (hits.some(h=>h.raw)) applyPartyDamage(s,p,hits[0].unit,allocations,hits.reduce((n,h)=>n+h.raw,0),events,
    {defenderPartyId:p.id,attackType:'frontier',attackName:target.enemy,sourceKey:tileKey});
  // A wiped-out force cannot occupy a room, collect a bounty or win.
  const hp=target.hp-damage;
  const event={type:'FrontierAssault',kingdomId:k.id,partyId,tileKey,enemy:target.enemy,
    damage,hp,ward,shortcut,repelled,gold:0,mana:0,...(attackType && {attackType})};
  if (target.total) {
    const stage=target.stage+Number(hp===0);
    f.siege={total:target.total,stage,hp:hp || (stage<stages.length?stageHp(target.total,stage):0)};
    Object.assign(event,{stage:target.stage,total:target.total});
    if (stage===stages.length) f.siege.winnerId=k.id;
  } else if (target.role) {
    settleEncounter(s,target,hp,k,event,events);
    const loot=!hp&&bounty(s,k.id,target.role,events);
    if(loot)event.lootName=items[loot.kind].name;
  } else {
    if (hp) f.foes.find(x=>x.id===target.id).hp=hp;
    else {
      f.foes=f.foes.filter(x=>x.id!==target.id);
      if (target.kind==='band') event.gold=12+target.era*6;
      else event.mana=target.kind==='nest'?10+target.era*3:3+target.era;
      k.stockpiles.gold+=event.gold;
      k.stockpiles.mana+=event.mana;
    }
  }
  events.push(event);
  updateDerivedCapabilities(k,s);
}
