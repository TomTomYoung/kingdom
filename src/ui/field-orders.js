import { command } from '../core/commands.js';
import { ABILITIES } from '../core/abilities.js';
import { atSea, transported } from '../core/naval-data.js';
import { isActiveUnit, occupiesMapTile } from '../models/party.js';
import { isCityDefended } from '../models/city-defense.js';
import { Hex } from '../world/hex.js';
import { automaticTarget, participatingUnits } from '../systems/combat-attacks.js';
import { previewPartyAttack, validatePartyAttack } from '../systems/combat-system.js';
import { previewCityAttack, validateCityAttack } from '../systems/city-siege.js';
import { previewAbility, validateAbility } from '../systems/ability-system.js';
import { frontierTarget } from '../systems/frontier.js';
import { forecastAssault } from '../systems/frontier-combat.js';
import { isProtectionDisabled } from '../systems/damage-grid.js';
import { clearShot } from '../systems/field-terrain.js';

export const actionNames={move:'移動', melee:'近接', ranged:'物理射撃', magic:'魔法',
  'arcane-bolt':'魔法・魔弾','arcane-wave':'魔法・魔力波'};
const priority=['melee','ranged','magic','arcane-bolt','arcane-wave'];
const fail=reason=>({ok:false,reason});
const interval=r=>r.min===r.max?String(r.min):r.min+'〜'+r.max;
function loss(p,damage) {
  const total=side=>p.unitIds.reduce((n,id)=>n+(damage[id]?.[side]??0),0);
  return interval({min:total('min'),max:total('max')});
}

// These are the same participants as resolution. Learned spells are separate
// from innate magical attacks and can never bypass mana or finite charges.
export function fieldActions(s,p) {
  if (!s.unified?.orders || !occupiesMapTile(p) || p.ownerId!==s.activePlayerId ||
      p.activationState!=='ready' || p.restOrder || p.movementRemaining<1) return [];
  const list=[{id:'move',range:p.movementRemaining}];
  if (!p.attacksRemaining || transported(s,p)) return list;
  for (const id of priority) {
    if (atSea(s,p) && id!=='ranged') continue;
    const spell=ABILITIES[id];
    if (spell) {
      const casters=p.unitIds.map(k=>s.units[k]).filter(u=>isActiveUnit(u) && !isProtectionDisabled(u) && u.abilityStates?.[id]);
      if (!casters.length) continue;
      const available=casters.some(u=>u.charges[id]>=spell.chargeCost && u.abilityStates[id].usesRemaining>0);
      const reason=!available?'使用回数が残っていません':s.kingdoms[p.ownerId].stockpiles.mana<spell.manaCost?'魔力が不足しています':'';
      list.push({id,range:spell.range,mana:spell.manaCost,reason});
    } else {
      const units=participatingUnits(s,p,id,1);
      if (units.length) list.push({id,range:id==='melee'?1:Math.max(...units.map(u=>u.range))});
    }
  }
  return list;
}

export function fieldTarget(s,p,key) {
  if (!p || !key || s.world.tiles[key]?.hidden) return null;
  const enemy=Object.values(s.parties).find(q=>q.location===key && q.ownerId!==p.ownerId && occupiesMapTile(q));
  if (enemy) return {enemy};
  const city=s.cities[s.world.tiles[key]?.cityId];
  if (city && city.ownerId!==p.ownerId && isCityDefended(s,city)) return {city};
  const foe=frontierTarget(s,key,p.ownerId);
  return foe && !foe.cleared ? {foe} : null;
}

function candidate(s,p,key,controller,id,{enemy,city,foe},preview) {
  const label=actionNames[id], spell=ABILITIES[id];
  const ok=(impact,build,count=1)=>({ok:true,id,label,impact,build,count,action:city?'攻城する':'攻撃する'});
  if (spell) {
    if (!enemy) return fail('この術は敵部隊を対象にします');
    const target=automaticTarget(s,enemy);
    if (!target) return fail('対象がいません');
    let reason='この術を使える兵がいません';
    for (const uid of p.unitIds) {
      if (!s.units[uid]?.abilityStates?.[id]) continue;
      const payload={partyId:p.id,casterUnitId:uid,abilityId:id,targetUnitId:target.id};
      const hit=(preview?previewAbility:validateAbility)(s,p.ownerId,payload);
      if (!hit.ok) {reason=hit.reason;continue;}
      if (!preview) return hit;
      return ok('与ダメージ '+interval(hit.totalDamage)+'　魔力 −'+spell.manaCost,
        ()=>controller.useAbility(s,p.id,uid,id,target.id));
    }
    return fail(reason.replace('mana','魔力'));
  }
  if (enemy) {
    const hit=preview?previewPartyAttack(s,p.id,enemy.id,id):validatePartyAttack(s,p,enemy,id);
    if (!hit.ok || !preview) return hit;
    const count=participatingUnits(s,p,id,Hex.fromKey(p.location).distance(Hex.fromKey(key))).length;
    const counter=hit.counter==='none'?'反撃なし':'反撃 '+loss(p,hit.damage);
    return ok('与ダメージ '+loss(enemy,hit.damage)+'　'+counter,
      ()=>controller.attackParty(s,p.id,enemy.id,id),count);
  }
  if (city) {
    const hit=(preview?previewCityAttack:validateCityAttack)(s,p.ownerId,p.id,city.id,id);
    if (!hit.ok || !preview) return hit;
    const total=k=>hit.cityDamage[k]+hit.wallDamage[k];
    return ok('城防 −'+interval({min:total('min'),max:total('max')})+
      (hit.counter==='none'?'　反撃なし':'　反撃 '+loss(p,hit.damage)),
      ()=>controller.attackCity(s,p.id,city.id,id),hit.participantIds.length);
  }
  if (foe) {
    const h=forecastAssault(s,p,key,false,false,id);
    if (h.reason) return fail(h.reason);
    return ok(foe.enemy+'　与ダメージ '+h.damage+'　被害 '+h.loss,
      ()=>command('AssaultFrontier',p.ownerId,s.currentTurn,{partyId:p.id,tileKey:key,ward:false,attackType:id},controller.nextId(s)),h.hits.length);
  }
}

// No requested mode = direct order. An explicit button is a hard constraint,
// including when the selected target is invalid or an ability is exhausted.
export function fieldOrder(s,p,key,controller,mode=null,preview=true) {
  const target=fieldTarget(s,p,key);
  if (!target) return null;
  if (!s.unified?.orders || p.ownerId!==controller.playerId || s.gameResult || s.activePlayerId!==p.ownerId)
    return fail('自国の手番に指示してください');
  if (mode && !priority.includes(mode)) return fail('移動先には空いているマスを指定してください');
  for (const id of mode?[mode]:priority) {
    const order=candidate(s,p,key,controller,id,target,preview);
    if (mode || order?.ok) return order;
  }
  return fail('攻撃できません。射程・射線・行動残数を確認してください');
}

export function targetArea(s,p,controller,mode) {
  const attacks=new Set(), area=new Set();
  const choices=fieldActions(s,p).filter(a=>a.id!=='move' && !a.reason && (!mode || a.id===mode));
  const radius=Math.max(0,...choices.map(a=>a.range));
  if (!radius) return {attacks,area};
  for (const h of Hex.range(Hex.fromKey(p.location),radius)) {
    if (!s.world.tiles[h.key] || s.world.tiles[h.key].hidden || h.key===p.location) continue;
    if (mode && (mode!=='ranged' || clearShot(s,p.location,h.key))) area.add(h.key);
    if (fieldOrder(s,p,h.key,controller,mode,false)?.ok) attacks.add(h.key);
  }
  return {attacks,area};
}
