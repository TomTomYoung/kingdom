import { stanceHint, stanceStatus } from './stances.js';
import { marchProfile, transport } from '../systems/field-movement.js';
import { atSea } from '../core/naval-data.js';
import { equipped, affinity, items } from '../systems/items.js';
import { militaryFaith, ofFaith } from '../systems/faith.js';
import { bonuses } from './faith-panel.js';
import { landName } from '../world/land.js';
import { ports } from '../systems/realm-catalog.js';
import { isActiveUnit } from '../models/party.js';
import { revised } from '../systems/council.js';
import { guardShare, isProtectionDisabled } from '../systems/damage-grid.js';
import { partyName, slotLabel, unitName } from './inspection.js';
import { summarizeParty } from './party-summary.js';

const number = value => String(Number(value.toFixed(2)));
const percent = value => number(value * 100) + '%';
const distance = (first, last) => first === last ? String(first) : first + '〜' + last;
const range = last => last ? distance(1, last) : 'なし';

function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function button(text, callback, cls) {
  const node = element('button', text, cls);
  node.type = 'button'; node.onclick = callback;
  return node;
}

function meter(value, max) {
  const track = element('span', null, 'pd-meter');
  const fill = element('i', null);
  fill.style.width = percent(Math.max(0, Math.min(1, value / max)));
  track.append(fill);
  return track;
}

function metrics(party, summary) {
  const list = element('div', null, 'pd-metrics');
  function add(label, value, hint, progress) {
    const box = element('div', null);
    box.append(element('span', label), element('b', value));
    if (hint) box.append(element('small', hint));
    if (progress) box.append(progress);
    list.append(box);
  }
  add('部隊戦力', summary.force, '戦闘員のHP');
  add('合計HP', summary.hp + ' / ' + summary.maxHp, null, meter(summary.hp, summary.maxHp));
  add('士気', party.morale, null, meter(party.morale, 100));
  add('結束', party.cohesion, null, meter(party.cohesion, 100));
  add('攻撃射程', range(summary.maxRange), summary.maxRange ? 'マス（通常）' : '攻撃不可');
  return list;
}

function statusLabel(effect) {
  const key = typeof effect === 'string' ? effect : effect.type ?? effect.id;
  const names = { stun: '気絶', fear: '恐怖', break: '体勢崩れ' };
  return Object.hasOwn(names, key.toLowerCase()) ? names[key.toLowerCase()] : key;
}

function membersPanel(party, summary, assets, onUnit) {
  const list = element('div', null, 'pd-members');
  const heading = element('h3', '構成員　' + summary.active + ' / ' + summary.members.length + '体');
  heading.append(element('small', '選択でユニット詳細'));
  const types = [...summary.troops].map(([typeId, count]) => unitName({ typeId }) + ' ×' + count);
  list.append(heading, element('div', types.join('　'), 'pd-types'));
  for (const { unit, slot, range: reach } of summary.members) {
    const row = button(null, () => onUnit(unit.id), 'pd-member');
    row.dataset.member = unit.id;
    row.title = unitName(unit) + ' ' + unit.id + 'の詳細';
    const identity = element('span', null, 'pd-name');
    const name = element('b', unitName(unit)+(unit.level?' Lv.'+unit.level:''));
    if (unit.id === party.leaderUnitId && party.status === 'active') name.append(element('em', '指揮'));
    identity.append(name, element('small', slotLabel(slot)+'　移動'+unit.movement));
    const hp = element('span', null, 'pd-hp');
    hp.append(element('span', 'HP ' + unit.currentHp + '/' + unit.maxHp), meter(unit.currentHp, unit.maxHp));
    const reachLabel = !isActiveUnit(unit) ? '戦闘不能' : reach ? '射程 ' + range(reach) : '非戦闘';
    if (!isActiveUnit(unit)) row.classList.add('pd-down');
    row.append(assets.icon('unit-' + unit.typeId, 'unit-art'), identity, hp, element('span', reachLabel, 'pd-reach'), element('span', '›'));
    if (unit.statusEffects?.length) row.append(element('span', unit.statusEffects.map(statusLabel).join('・'), 'pd-status'));
    list.append(row);
  }
  return list;
}

function combatPanel(summary) {
  const panel = element('div', null, 'pd-combat');
  const heading = element('h3', '戦闘力');
  heading.append(element('small', '通常攻撃・補正後'));
  panel.append(heading);
  const grid = element('div', null, 'pd-bands');
  const ranks = summary.attacks.some(band => band.formation !== undefined);
  const labels = ['種別', '距離', '参加', '実効値'];
  if (ranks) {
    grid.classList.add('pd-ranks');
    labels.splice(3, 0, '人数・HP');
    grid.title = '人数・HPは攻撃に参加する兵の数と残りHPによるダメージ倍率です。実効値に反映済みです。';
  }
  for (const label of labels) grid.append(element('small', label));
  for (const band of summary.attacks) {
    grid.append(element('span', band.kind === 'melee' ? '近接' : band.kind==='magic'?'魔法':'遠隔'),
      element('span', distance(band.first, band.last) + 'マス'),
      element('span', band.units.length + '体'));
    if (ranks) grid.append(element('span', '×' + number(band.formation)));
    grid.append(element('b', number(band.strength)));
  }
  const defense = summary.defense;
  grid.append(element('span', '防御'), element('span', '—'), element('span', defense.units.length + '体'));
  if (ranks) grid.append(element('span', '—'));
  grid.append(element('b', defense.units.length ? number(defense.strength) : '—'));
  panel.append(grid);
  if (!summary.attacks.length) panel.append(element('div', '通常攻撃に参加できる兵がいません。', 'pd-note'));
  if (summary.spells.length) {
    const spells = summary.spells.map(d => d.name + ' ' + range(d.range) + 'マス');
    panel.append(element('div', '魔法射程　' + spells.join(' / '), 'pd-note'));
  }
  return panel;
}

function effectsPanel(state, party, summary, terrain) {
  const panel = element('div', null, 'pd-effects');
  panel.append(element('h3', 'バフ・弱体・護衛'));
  const effect = (label, value, type = '') => {
    const line = element('div', null, type);
    line.append(element('b', label), element('span', value));
    panel.append(line);
  };
  const { defense, attacks, members } = summary;
  if (!summary.active) {
    effect('敗北', '有効な補正なし');
    return panel;
  }
  if (party.stance) effect(stanceStatus(state,party), stanceHint(state,party,party.stance.mode), 'pd-plus');
  if (state.unified?.orders && !atSea(state,party)) {
    const m=marchProfile(members.map(x=>x.unit));
    effect('基本移動力',m.speed+'　'+(m.carried?'全員搭乗可':m.capacity && m.capacity<members.length?'定員不足・最も遅い兵に合わせる':'各兵の最低値'));
    for (const {unit} of members) if (transport[unit.typeId] && isActiveUnit(unit)) {
      const t=transport[unit.typeId];
      effect(t.name,unitName(unit)+'　移動'+t.speed+'・同乗'+t.seats+'体まで');
    }
  }
  for(const {unit} of members)for(const o of equipped(state,unit)){
    const v=affinity(o.kind,{unit});
    effect(items[o.kind].name,unitName(unit)+' #'+unit.id.split('-').at(-1)+'　'+v.text+(o.remaining?'　残り'+o.remaining+'回':''),'pd-plus');
  }
  const d=ofFaith(state,militaryFaith(state,party.ownerId));
  if(d)effect('国教・'+d.name,bonuses(d.army));
  const city=state.realms?.sites[party.levy?.tileKey];
  if (city) {
    const corps=ports[city.id];
    effect(corps.corps??'徴兵', (city.title??corps.name)+'　T'+(party.levy.until-1)+'まで');
    if (party.levy.guide) effect('共同遠征','魔境通行・抜け道案内','pd-plus');
    if (party.levy.rival) effect('軍事同盟',state.kingdoms[party.levy.rival].name+'に攻撃＋6・攻城×1.5','pd-plus');
  }
  if (state.units[party.leaderUnitId]?.hero) effect('円卓の英雄','得意攻撃＋6・最大HP＋20','pd-plus');
  if (defense.cohesion !== 1) effect('結束', '基礎戦闘力 ×' + number(defense.cohesion));
  if (revised(state)) {
    const [melee, ranged] = attacks;
    if (defense.cover) effect(terrain, '防御 +' + defense.cover + (ranged?.highGround > 1 ? '　遠隔ダメージ +' + percent(ranged.highGround - 1) : ''), 'pd-plus');
    if (defense.support) effect('集団防御', '防御 +' + defense.support, 'pd-plus');
    if (defense.penalty) effect('士気低下', (melee ? '与ダメージ −' + percent(1 - melee.readiness) + '　' : '') + '防御 −' + number(defense.penalty), 'pd-minus');
  }
  const wall = attacks.filter(band => band.wallBonus > 0);
  if (wall.length) effect('城壁攻撃時', wall.map(band => distance(band.first, band.last) + 'マス +' + percent(band.wallBonus)).join('　'), 'pd-plus');
  for (const { unit, guard, slot } of members) {
    if (!guard) continue;
    const target = members.find(member => member.unit === guard.target);
    const label = guard.mode === 'share' ? '護衛' : '割り込み';
    const amount = guard.mode === 'share' ? percent(guardShare(unit)) + '・残り' + unit.guardCapacityRemaining : '残り' + party.reactionCharges + '回';
    const duty = guard.priority < 0 ? '無効' : (guard.priority > 0 ? '予備・' : '') + amount;
    effect(label, slotLabel(slot) + ' → ' + slotLabel(target.slot) + '　' + duty, guard.priority < 0 ? 'pd-minus' : 'pd-plus');
  }
  const taunt = Math.max(...members.map(member => member.taunt));
  const cover = Math.max(...members.map(member => member.cover));
  const aim = [taunt && '挑発 ' + percent(taunt), cover && '遮蔽 ' + percent(cover)].filter(Boolean);
  if (aim.length) effect('照準妨害', aim.join('　') + '（各最大）');
  if (members.some(({unit}) => isActiveUnit(unit) && isProtectionDisabled(unit))) effect('状態異常', '該当する兵の護衛・挑発・遮蔽・能力を停止', 'pd-minus');
  if (panel.childElementCount === 1) effect('現在', '有効な補正なし');
  return panel;
}

export function renderPartyDetails(root, state, party, viewerId, assets, actions) {
  const previous = root.dataset.party;
  root.dataset.party = party?.id ?? '';
  if (previous !== root.dataset.party) root.closest('.hud-drawer-body').scrollTop = 0;
  root.replaceChildren();
  if (!party) {
    root.append(element('p', '地図または部隊一覧から部隊を選んでください。'), button('部隊一覧', actions.onRoster));
    return;
  }
  const summary = summarizeParty(state, party);
  const title = element('div', null, 'pd-title');
  const terrain = landName(state.world.tiles[party.location]);
  const status = party.status === 'defeated' ? '敗北記録' : party.stance ? stanceStatus(state,party) : party.restOrder ? '休養中' : party.activationState === 'ended' ? '行動終了' : '活動中';
  const enemy = party.ownerId !== viewerId;
  title.append(element('strong', partyName(party)), element('b', (enemy ? '敵軍 · ' : '') + state.kingdoms[party.ownerId].name, enemy ? 'dusk' : 'dawn'),
    element('span', terrain + '　' + status),
    element('span', '移動 ' + party.movementRemaining + '/' + party.movementMaximum + '　攻撃 ' + party.attacksRemaining + '/' + party.attacksMaximum, 'pd-orders'));
  if (actions.onOwn) title.append(button('自軍へ', actions.onOwn));
  title.append(button('部隊一覧', actions.onRoster));
  const body = element('div', null, 'pd-body');
  body.append(membersPanel(party, summary, assets, actions.onUnit), combatPanel(summary), effectsPanel(state, party, summary, terrain));
  root.append(title, metrics(party, summary), body);
}
