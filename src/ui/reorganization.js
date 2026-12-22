import { disbandPlan, rallyCandidates, validateRally, validateReinforceParty, validateMergeParties, validateSplitParty } from '../systems/party-reorganization.js';
import { isActiveUnit } from '../models/party.js';
import { landName } from '../world/land.js';
import { Hex } from '../world/hex.js';
import { partyName, unitName } from './inspection.js';

const node = (tag, text) => { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; return element; };
export class ReorganizationPanel {
  constructor(root, callbacks) { this.root = root; this.callbacks = callbacks; this.clear(); }
  clear() { this.partyId = null; this.picks = new Set(); this.targets = new Map(); this.recruits = new Set(); this.split = new Set(); this.targetId = ''; this.destination = ''; }
  pickOnMap(key) {
    const id=this.targets.get(key);
    if (!id) return false;
    document.getElementById('rally-'+id)?.click();
    return true;
  }
  render(state, party, playerId) {
    this.targets.clear();
    const root = this.root, focused = root.contains(document.activeElement) ? document.activeElement.id : null;
    root.hidden = !party || party.ownerId !== playerId || party.status !== 'active';
    if (root.hidden) { root.replaceChildren(); this.clear(); return; }
    if (this.partyId !== party.id) { this.clear(); this.partyId = party.id; }
    const waiting = Object.values(state.units).filter(unit => unit.ownerId === playerId && unit.partyId === null && unit.location === party.location && isActiveUnit(unit));
    this.recruits = new Set([...this.recruits].filter(id => waiting.some(unit => unit.id === id)));
    this.split = new Set([...this.split].filter(id => party.unitIds.includes(id)));
    const rerender = () => this.render(state, party, playerId);
    root.replaceChildren(node('h3',state.unified?partyName(party,state)+'　'+party.unitIds.length+' / 5体':'部隊の再編'));
    const hint = node('p', state.unified?'部隊化・解体をすると、関係する全員の行動がこのターン終了します。':'補充・合流・分割を行うと、関係する全部隊の移動・攻撃・割り込みがこのターン終了します。未終了かつ移動力1以上が必要です。'); hint.className = 'hint'; root.append(hint);
    const section = title => { const fieldset = node('fieldset'); fieldset.append(node('legend', title)); root.append(fieldset); return fieldset; };
    const checkboxes = (parent, units, selected, kind) => {
      for (const unit of units) {
        const label = node('label'), input = node('input'); input.type = 'checkbox'; input.id = `${kind}-${unit.id}`; input.dataset[kind] = unit.id;
        input.checked = selected.has(unit.id); input.onchange = () => { if (input.checked) selected.add(unit.id); else selected.delete(unit.id); rerender(); };
        label.append(input, node('span', `${unitName(unit)} ${unit.id} · HP ${unit.currentHp}/${unit.maxHp}`)); label.className = 'reorg-unit'; parent.append(label);
      }
    };
    const action = (parent, id, text, validation, onClick) => {
      const button = node('button', text); button.type = 'button'; button.id = id; button.disabled = !validation.ok; button.onclick = onClick;
      const status = node('p', validation.ok ? '実行すると関係部隊の行動を終了します。' : validation.reason); status.className = 'hint'; status.id = `${id}-status`; button.setAttribute('aria-describedby', status.id); parent.append(button, status);
    };
    if (state.unified && party.unitIds.length<5) {
      const sectionTitle='部隊化　周囲3マスの単独ユニット';
      const field=section(sectionTitle);
      const options=rallyCandidates(state,playerId,party.id);
      this.picks=new Set([...this.picks].filter(id=>options.some(c=>c.unitId===id)));
      if (options.length) field.append(node('p','一覧か地図の＋印で仲間を選んでください。このマスにあと'+(5-party.unitIds.length)+'体まで選べます。'));
      else field.append(node('p',party.activationState==='ended'?'行動終了。次のターンに編成できます。':'陸路3マス以内に合流できる仲間がいません。'));
      for (const {unitId,distance} of options) {
        const u=state.units[unitId], box=node('input'), label=node('label');
        this.targets.set(u.location,unitId);
        box.type='checkbox'; box.id='rally-'+unitId; box.dataset.rallyUnit=unitId;
        box.checked=this.picks.has(unitId);
        box.disabled=!box.checked && party.unitIds.length+this.picks.size>=5;
        box.onchange=()=>{if (box.checked) this.picks.add(unitId); else this.picks.delete(unitId); rerender(); this.callbacks.onPicks?.();};
        const text=node('span',unitName(u)+'　'+(distance===1?'隣接':distance+'マス')+'　HP '+u.currentHp+'/'+u.maxHp);
        text.append(node('small',partyName(state.parties[u.partyId],state)+'　('+u.location+')'));
        label.className='reorg-unit'; label.append(box,text); field.append(label);
      }
      const selected=[...this.picks];
      if (options.length) action(field,'rally-units',selected.length?'選択した'+selected.length+'体を吸収して部隊化':'合流する仲間を選択',
        validateRally(state,playerId,party.id,selected),()=>this.callbacks.onRally(party.id,selected));
    }
    if (state.unified && party.unitIds.length>1) {
      const field=section('部隊解体　全員を単独で展開');
      const check=disbandPlan(state,playerId,party.id);
      if (check.ok) {
        field.append(node('p','隊長は現在地に残り、ほかのメンバーは近い空きマスから展開します。'));
        const list=node('ul'); list.className='deployment-list';
        for (const {unitId,location} of check.placements) {
          list.append(node('li',unitName(state.units[unitId])+'　'+(location===party.location?'現在地':landName(state.world.tiles[location]))+' ('+location+')'));
        }
        field.append(list);
      }
      action(field,'disband-party','部隊を解体する',check,()=>this.callbacks.onDisband(party.id));
    }
    if (!state.unified || waiting.length) {
      const reinforce = section(`同じセルの待機兵を補充 · 空き ${5 - party.unitIds.length}体`);
      checkboxes(reinforce, waiting, this.recruits, 'reinforceUnit');
      if (!waiting.length) reinforce.append(node('p', '補充できる待機兵がいません。'));
      const ids = [...this.recruits];
      action(reinforce, 'reinforce-party', `選択した${ids.length}体を補充`, validateReinforceParty(state, playerId, party.id, ids), () => this.callbacks.onReinforce(party.id, ids));
    }
    const merge = section('隣接部隊へ合流'), neighbors = Object.values(state.parties).filter(other => other.id !== party.id && other.ownerId === playerId && other.status === 'active' && !other.deployment && Hex.fromKey(party.location).distance(Hex.fromKey(other.location)) === 1);
    if (!neighbors.some(other => other.id === this.targetId)) this.targetId = '';
    const target = node('select'); target.id = 'merge-target'; target.setAttribute('aria-label', '合流先の部隊');
    const option = (select, value, text) => { const entry = node('option', text); entry.value = value; select.append(entry); };
    option(target, '', '合流先を選択');
    for (const other of neighbors) option(target, other.id, `${partyName(other,state)} · ${other.unitIds.length}体 · (${other.location})`);
    target.value = this.targetId; target.onchange = () => { this.targetId = target.value; rerender(); }; merge.append(target);
    action(merge, 'merge-parties', '選択部隊を合流先へ移す', validateMergeParties(state, playerId, party.id, this.targetId), () => this.callbacks.onMerge(party.id, this.targetId));

    if (state.unified && !neighbors.length) merge.remove();
    if (state.unified && party.unitIds.length===1) {
      if (focused) document.getElementById(focused)?.focus({preventScroll:true});
      return;
    }
    const split = section('一部のユニットを分割'); checkboxes(split, party.unitIds.map(id => state.units[id]), this.split, 'splitUnit');
    const destination = node('select'); destination.id = 'split-destination'; destination.setAttribute('aria-label', '分割先のセル'); option(destination, state.unified?'auto':'', state.unified?'近くの空きマスに自動展開':'分割先を選択');
    for (let direction = 0; direction < 6; direction++) {
      const key = Hex.fromKey(party.location).neighbor(direction).key, tile = state.world.tiles[key];
      if (state.unified && (!tile || !party.unitIds.some(id=>validateSplitParty(state,playerId,party.id,[id],key).ok))) continue;
      if (tile) option(destination, key, `${landName(tile)} (${key})`);
    }
    if (state.unified && (!this.destination || ![...destination.options].some(o=>o.value===this.destination)))
      this.destination='auto';
    destination.value = this.destination; this.destination = destination.value;
    destination.onchange = () => { this.destination = destination.value; if (this.destination && this.destination!=='auto') this.callbacks.onLocation(this.destination); rerender(); }; split.append(destination);
    const separate = [...this.split];
    const check=validateSplitParty(state,playerId,party.id,separate,this.destination);
    if (check.ok && this.destination==='auto') split.append(node('p','展開先　'+landName(state.world.tiles[check.location])+' ('+check.location+')'));
    action(split, 'split-party', `選択した${separate.length}体で分割`, check, () => this.callbacks.onSplit(party.id, separate, this.destination));
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  }
}
