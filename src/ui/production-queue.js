import { bindEffectPreview, productionEffect, renderEffect } from './production-effects.js';
import { wonders } from '../systems/realms.js';
import { allItems, itemsFor, isChronicle, plans } from '../core/chronicle.js';
import { forecastCity } from '../systems/yield-system.js';
import { revised, council } from '../systems/council.js';
import { hasResearch, itemResearchError } from '../systems/research-system.js';
import { hasCityDefense } from '../models/city-defense.js';
import { validateProductionSelection } from '../systems/production-system.js';

export const productionPlan = city => city ? [city.production.currentItemId, ...city.production.queue].filter(id => id !== null) : [];

// The quick production buttons switch only the active item, not future orders.
// A queued building promoted to the front must not remain queued a second time.
export function queueForSelection(city, itemId) {
  return (city?.production.queue ?? []).filter(id => id !== itemId || allItems[itemId]?.category !== 'building');
}

export function productionPlanError(state, city, items) {
  if (!city) return '所有都市がありません。';
  if (!Array.isArray(items) || !items.every(id => typeof id === 'string' && Object.hasOwn(itemsFor(state), id))) return '不明な生産対象です。';
  if (!hasCityDefense(state) && items.includes('walls')) return '城壁は新規の都市争奪戦で建設できます。';
  for (const id of items) { const reason = itemResearchError(state, city.ownerId, id,city); if (reason) return reason; }
  return validateProductionSelection(city, items[0] ?? null, items.slice(1));
}

// Progress belongs to an item type, not each repeated Unit order. Use it once.
// These estimates neither run a turn nor sample RNG or alter the saved city.
export function productionForecast(city, items = productionPlan(city), state) {
  const bonus = state && city && revised(state) ? council(state,state.kingdoms[city.ownerId]).production : 0;
  // A proposed change to the front item can reassign workers immediately.
  const proposed = city?.developmentPolicy && items[0] && items[0] !== city.production.currentItemId
    ? { ...city, production: { ...city.production, currentItemId: items[0] } } : city;
  const used = new Set(), rate = Math.max(0,(forecastCity(state,proposed)?.yieldSummary.production ?? 0) + bonus);
  const project=state?.realms?.projects[city?.id];
  const left=project ? wonders[project.id].cost-project.work : 0;
  const normalRate=Math.floor(rate/2);
  const turnsFor=work=>{
    if (!rate) return null;
    const construction=Math.ceil(left/Math.ceil(rate/2));
    if (normalRate && work<=construction*normalRate) return Math.max(1,Math.ceil(work/normalRate));
    return Math.max(1,Math.ceil((work+left)/rate));
  };
  let work = 0;
  return items.map((itemId, index) => {
    const item = allItems[itemId];
    const progress = used.has(itemId) ? 0 : city.production.progressByItem[itemId] ?? 0;
    used.add(itemId); work += Math.max(0, item.productionCost - progress);
    return { index, itemId, progress, cost: item.productionCost, turns: turnsFor(work) };
  });
}

export class ProductionQueuePanel {
  constructor(root, { onApply }) {
    this.root = root; this.onApply = onApply; this.draft = null;
    this.notice = ''; this.selectedItemId = 'warrior';
  }
  canEdit() {
    return !!this.city && this.enabled && !this.state.gameResult && this.state.phase === 'PLAYER_ACTION'
      && this.city.ownerId === this.playerId && this.state.activePlayerId === this.playerId
      && this.state.kingdoms[this.playerId]?.controllerType !== 'ai';
  }
  redraw() { this.render(this.state, this.city, this.playerId, this.enabled); }
  change(edit) {
    if (!this.canEdit() || this.draft === null) return;
    edit(this.draft); this.notice = ''; this.redraw();
  }
  render(state, city, playerId, enabled) {
    const active = this.root.ownerDocument.activeElement;
    const focus = this.root.contains(active) ? active.dataset.queueFocus ?? active.id : null;
    if (this.draft !== null && (this.state !== state || this.city?.id !== city?.id || this.playerId !== playerId || !enabled)) {
      this.draft = null; this.notice = '都市またはゲーム状態が変わったため、未確定の編集を破棄しました。';
    }
    this.state = state; this.city = city; this.playerId = playerId; this.enabled = enabled;
    const doc = this.root.ownerDocument;
    const node = (tag, text, className) => {
      const el = doc.createElement(tag); if (text !== undefined) el.textContent = text;
      if (className) el.className = className; return el;
    };
    const button = (id, text, action, disabled = false) => {
      const el = node('button', text, 'secondary'); el.type = 'button'; el.id = id;
      el.disabled = disabled; el.onclick = action; return el;
    };
    this.root.replaceChildren(node('h3', '生産キュー'));
    const status = node('p', this.notice, 'hint'); status.id = 'production-queue-notice'; status.setAttribute('role', 'status');
    this.root.append(status);
    if (!city) { this.root.append(node('p', '生産・購入できる都市がありません。', 'hint')); return; }
    const editing = this.draft !== null, plan = editing ? this.draft : productionPlan(city);
    const list = node('ol', undefined, 'production-plan'); list.id = 'production-queue-list';
    for (const entry of productionForecast(city, plan, state)) {
      const item = allItems[entry.itemId], row = node('li', undefined, 'production-plan-row');
      row.dataset.queueItem = entry.itemId; row.dataset.queueIndex = String(entry.index);
      row.append(node('strong', `${entry.index === 0 ? '生産対象' : `予約 ${entry.index}`} · ${item.name}`),
        node('span', `${entry.progress} / ${entry.cost} · ${entry.turns === null ? '生産量0のため完了見込みなし' : `ターン精算 ${entry.turns}回後が目安`}`, 'hint'));
      const effect=node('div',undefined,'production-effect');
      renderEffect(effect,productionEffect(state,city,entry.itemId));
      row.append(effect);
      if (editing) {
        const controls = node('div', undefined, 'production-queue-actions');
        for (const [name, text, offset] of [['up', '前へ', -1], ['down', '後へ', 1], ['remove', '削除', 0]]) {
          const control = button('', text, () => this.change(items => {
            const i = entry.index;
            if (!offset) items.splice(i, 1);
            else if (i + offset >= 0 && i + offset < items.length) [items[i], items[i + offset]] = [items[i + offset], items[i]];
          }), !this.canEdit() || (offset !== 0 && (entry.index + offset < 0 || entry.index + offset >= plan.length)));
          control.removeAttribute('id'); control.dataset.queueAction = name; control.dataset.queueFocus = `${entry.index}-${name}`;
          control.setAttribute('aria-label', `${entry.index + 1}件目の${item.name}を${text}`); controls.append(control);
        }
        row.append(controls);
      }
      list.append(row);
    }
    const chooser=node('div',undefined,'queue-chooser');
    if (editing) this.root.append(chooser);
    this.root.append(list);
    if (!plan.length && (!editing || city.production.currentItemId)) this.root.append(node('p', editing ? '確定すると生産を停止します。途中の進捗は保持します。' : '生産対象・予約はありません。', 'hint'));
    const paused = Object.entries(city.production.progressByItem).filter(([id, progress]) => progress > 0 && !plan.includes(id));
    if (paused.length) this.root.append(node('p', `保持中の進捗: ${paused.map(([id, progress]) => `${allItems[id].name} ${progress}/${allItems[id].productionCost}`).join(' · ')}`, 'hint'));
    if (plan.length) this.root.append(node('p', '現在の生産量で計算。同じ兵種の途中進捗は最初の1件だけに使います。', 'hint'));
    if (editing) {
      const label = node('label', '末尾に追加する対象'); label.htmlFor = 'production-queue-item';
      const select = node('select'); select.id = 'production-queue-item';
      for (const item of Object.values(itemsFor(state))) {
        if (isChronicle(state) && (plans.get(item.name)?.kind === 'district' || itemResearchError(state,playerId,item.itemId,city))) continue;
        if (item.requiredTechnology && !hasResearch(state) && !isChronicle(state)) continue;
        if (item.itemId === 'walls' && !hasCityDefense(state)) continue;
        const locked = itemResearchError(state, playerId, item.itemId,city);
        const {brief}=productionEffect(state,city,item.itemId);
        const option = node('option', `${item.name} · ${brief} · 生産 ${item.productionCost}${locked ? ` · ${locked}` : ''}`); option.value = item.itemId;
        option.disabled = !!productionPlanError(state, city, [...plan, item.itemId]); select.append(option);
      }
      const choices = [...select.options].filter(option => !option.disabled);
      select.value = choices.some(option => option.value === this.selectedItemId) ? this.selectedItemId : choices[0]?.value ?? '';
      this.selectedItemId = select.value;
      const preview=bindEffectPreview(select,state,city,id=>{ this.selectedItemId=id; });
      select.disabled = !this.canEdit() || !choices.length;
      const add=button('production-queue-add', '末尾に追加', () => this.change(items => {
        if (!productionPlanError(state, city, [...items, select.value])) items.push(select.value);
      }), select.disabled);
      add.setAttribute('aria-describedby',preview.id);
      chooser.append(label, select, preview, add);
      this.root.append(node('p', '「この内容で確定」を押すまで、生産順は変わりません。', 'hint'));
      const error = productionPlanError(state, city, plan);
      if (error) this.root.append(node('p', error, 'hint'));
      const controls = node('div', undefined, 'production-queue-actions');
      controls.append(button('production-queue-apply', plan.length ? 'この内容で確定' : '生産を停止して確定', () => {
        if (!this.canEdit() || this.draft === null || productionPlanError(this.state, this.city, this.draft)) return;
        const items = [...this.draft], before = this.state; this.draft = null; this.notice = '';
        const result = this.onApply(this.city.id, items);
        if (!result?.ok && this.state === before) { this.draft = items; this.notice = result?.reason ?? '生産キューを確定できませんでした。'; }
        this.redraw();
      }, !this.canEdit() || !!error),
      button('production-queue-cancel', '編集を取り消す', () => { this.draft = null; this.notice = '編集を取り消しました。確定済みのキューは変更していません。'; this.redraw(); }),
      button('production-queue-clear', '全件を削除', () => this.change(items => items.splice(0)), !this.canEdit() || !plan.length));
      this.root.append(controls);
    } else {
      this.root.append(button('production-queue-edit', '生産キューを編集', () => {
        if (!this.canEdit()) return;
        this.draft = productionPlan(this.city); this.notice = ''; this.redraw();
        this.root.querySelector('#production-queue-item')?.focus({preventScroll:true});
        this.root.querySelector('.queue-chooser')?.scrollIntoView({block:'nearest'});
      }, !this.canEdit()));
    }
    if (focus) {
      const target = [...this.root.querySelectorAll('button, select')].find(el => (el.dataset.queueFocus ?? el.id) === focus);
      (target && !target.disabled ? target : this.root.querySelector('#production-queue-apply, #production-queue-edit'))?.focus({ preventScroll: true });
    }
  }
}
