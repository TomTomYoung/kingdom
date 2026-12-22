import { transport } from '../systems/field-movement.js';
import { allItems, allUnits, isChronicle, plans } from '../core/chronicle.js';
import { RULESET } from '../core/ruleset.js';
import { ABILITIES, abilityAvailable } from '../core/abilities.js';
import { hasCityBombardment, hasCityDefense } from '../models/city-defense.js';
import { guardShare } from '../systems/damage-grid.js';
import { buildingYields } from '../systems/yield-system.js';
import { buildingRewards, items, category, facilitySlots } from '../systems/items.js';
import { expeditionEffect } from '../systems/expedition-data.js';
import { launchDiscount } from '../systems/maritime.js';
import { buildingPool, wonders } from '../systems/realm-catalog.js';
import { yieldNames } from './yield-symbols.js';

// Read the live rules, not the design notes in the research catalogue.
const gains = values => Object.entries(values).filter(([,n])=>n>0)
  .map(([key,n])=>(key==='gold'?'金貨':yieldNames[key])+'＋'+n).join('・');
const purposes = {
  religion:'宗教の創始や布教に使う信仰を蓄える',
  food:'人口の増加を早める', production:'ユニットの生産や施設の建設を早める',
  science:'研究を進める', culture:'文化の発展と領土の拡大を進める',
  gold:'ユニットや施設の購入資金を増やす', mana:'魔力の研究や術に使う魔力を蓄える',
};
const exhibits = new Map();
for (const item of Object.values(items)) for (const id of item.venues??[]) {
  if (!exhibits.has(id)) exhibits.set(id,new Set());
  exhibits.get(id).add(category(item));
}
const requires = new Map();
for (const plan of plans.values()) for (const need of plan.needs) {
  if (!plans.has(need)) continue;
  if (!requires.has(need)) requires.set(need,[]);
  requires.get(need).push(plan.name);
}

function unitEffect(state,id) {
  const u=allUnits[id], details=[];
  if (u.civilian) return {
    brief:'都市建設', summary:'未所有の土地に新しい都市を建設する',
    details:['既存の都市から'+RULESET.founding.minimumCityDistance+'マス以上離れた場所で使用。建設すると開拓者を消費する。'],
    stats:'非戦闘員　HP '+u.maxHp+'　防御 '+u.defenseStrength+(state.unified?.orders?'　移動 2':''),
  };
  const ride=state.unified?.orders && transport[id];
  if (ride) details.push(ride.name+'　他の'+ride.seats+'体まで同乗可。全員が乗れると部隊の移動力は'+ride.speed+'。');
  if (state.unified?.orders && u.magicStrength>0) details.push('通常魔法　射程'+u.range+'。地形を越えて攻撃し、敵の魔法耐性で軽減される。');
  const abilities=Object.values(ABILITIES).filter(a=>abilityAvailable(state,a.id) && a.unitTypes.includes(id));
  const magic=abilities.find(a=>a.initialMagicStrength)?.initialMagicStrength??u.magicStrength;
  const guard=u.guardRate>0 && u.guardCapacity>0;
  let brief=u.rangedStrength?'遠隔・射程'+u.range:guard?'近接・護衛':'近接攻撃';
  if (id==='狩猟犬' && state.exploration) {
    brief='索敵・食料防衛';
    details.push(plans.get(id).detail);
  }
  if (id==='ballista' && hasCityDefense(state)) {
    brief='攻城・射程'+u.range;
    details.push('遠隔攻城で城壁へのダメージが最大'+Math.round(RULESET.cityDefense.ballistaWallBonus*100)+'％増加。攻撃に参加する弩砲の割合で変わる。');
  }
  if (guard) details.push('護衛で味方の被害を'+Math.round(guardShare(u)*100)+'％肩代わり（上限'+u.guardCapacity+'）。');
  for (const a of abilities) {
    const effect=a.effect==='heal'?'同じ部隊の1体のHPを最大'+a.amount+'回復':
      (a.pattern==='row'?'敵の一列':'敵1体')+'を魔法攻撃';
    details.push(a.name+'　'+effect+'（魔力'+a.manaCost+'／回・全'+Math.floor(a.initialCharges/a.chargeCost)+'回）。');
  }
  const stats=['HP '+u.maxHp,'近接 '+u.meleeStrength,u.rangedStrength && '遠隔 '+u.rangedStrength,
    magic && '魔法力 '+magic,'防御 '+u.defenseStrength,'射程 '+u.range,state.unified?.orders && '移動 '+(ride?.speed??2)].filter(Boolean).join('　');
  const tags=[id==='ballista' && hasCityDefense(state)?'遠隔攻城':u.rangedStrength?'遠隔攻撃':brief,...abilities.map(a=>a.name)];
  return {brief,summary:tags.join('・'),stats,details};
}

function facilityEffect(state,city,id) {
  const name=allItems[id].name, details=[];
  const yields=buildingYields(state,city,id,{exhibits:false});
  const primary=Object.keys(yields).find(key=>yields[key]>0);
  const brief=id==='walls'?'城壁耐久 '+RULESET.cityDefense.wallHp:gains(yields);
  let summary='毎ターン '+brief;
  if (id==='walls') {
    summary=brief+'　都市本体より先に攻撃を受ける';
    if (hasCityBombardment(state)) details.push('城壁が健在なら射程'+RULESET.cityBombardment.range+'マスの都市砲撃が可能。');
  } else if (purposes[primary] && isChronicle(state)) {
    summary+='　'+purposes[primary];
  }
  const reward=state.inventory && items[buildingRewards[id]];
  if (reward) details.push('世界で最初に完成すると'+reward.name+'を入手。展示で毎ターン'+gains(reward.output)+'。');
  if (state.inventory && exhibits.has(id))
    details.push('展示 '+facilitySlots+'枠　'+[...exhibits.get(id)].join('、'));
  if (state.world.geographyVersion && launchDiscount(id))
    details.push('この区画からの進水費用が金貨'+launchDiscount(id)+'安くなる。');
  if (state.realms?.version===2) {
    const wonder=buildingPool(state).filter(key=>!state.realms.built[key]).map(key=>wonders[key]).find(w=>w.condition===name);
    if (wonder) details.push('世界遺産「'+wonder.name+'」の建設条件。');
  }
  if (isChronicle(state)) {
    const next=requires.get(name);
    if (next) details.push(next.slice(0,3).join('・')+(next.length>3?' ほか'+(next.length-3)+'種':'')+'の生産に必要。');
  }
  return {brief,summary,details};
}

export function productionEffect(state,city,id) {
  const item=allItems[id];
  const effect=item.category==='unit'?unitEffect(state,id):facilityEffect(state,city,id);
  const expedition=isChronicle(state) && expeditionEffect(item.name);
  if (expedition) {
    effect.details.unshift('迷宮遠征　'+expedition);
    if (item.category==='unit') {
      effect.brief='遠征・'+expedition.split('、')[0];
      effect.summary+='・迷宮遠征';
    }
  }
  return effect;
}

export function renderEffect(root,effect) {
  root.replaceChildren();
  if (!effect) return;
  const line=(text,cls)=>{
    const span=root.ownerDocument.createElement('span');
    span.className=cls;
    span.textContent=text;
    root.append(span);
  };
  line(effect.summary,'effect-summary');
  if (effect.stats) line(effect.stats,'effect-stats');
  for (const text of effect.details) line(text,'effect-detail');
}

// A native select stays keyboard/touch friendly. Its full explanation is
// always visible before committing, even when the option text is truncated.
export function bindEffectPreview(select,state,city,onChange) {
  const preview=select.ownerDocument.createElement('div');
  preview.id=select.id+'-effect';
  preview.className='production-effect effect-preview';
  preview.setAttribute('aria-live','polite');
  preview.setAttribute('aria-atomic','true');
  select.setAttribute('aria-describedby',preview.id);
  const update=()=>renderEffect(preview,select.value && productionEffect(state,city,select.value));
  select.onchange=()=>{ onChange(select.value); update(); };
  update();
  return preview;
}
