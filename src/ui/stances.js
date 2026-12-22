import { stanceNames, stanceError, recoveryRate, fortification } from '../systems/party-stance.js';

export const stanceKeys = { w:'wait', f:'fortify', h:'heal' };

export function stanceStatus(s, p) {
  if (!p?.stance) return '';
  if (p.stance.mode === 'wait') return '待機中';
  return (p.stance.mode === 'heal' ? '回復まで防御中' : '防御中') + ' ＋' + fortification(s,p);
}

export function stanceHint(s, p, mode) {
  if (mode === 'wait') return 'この手番だけ待機します。次の手番で自動解除します。';
  if (mode === 'wake') return '解除して残りの移動力で行動します。';
  const end = mode === 'heal' ? '生存者全員が全快すると解除します。' : '解除するまで防御を続けます。';
  const recovery = '移動しなかった手番は各員のHPが最大' + recoveryRate(s,p) + '回復します。';
  return '防御力＋3、次の手番から＋6。' + recovery + end;
}

export function renderStances(bar, s, p, playerId, issue, enabled) {
  bar.replaceChildren();
  bar.hidden = !s.unified || !enabled || !p || p.ownerId !== playerId ||
    (!p.stance && !!stanceError(s, playerId, p, 'wait'));
  if (bar.hidden) return;
  const modes = p.stance ? ['wake'] : Object.values(stanceKeys);
  for (const mode of modes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.stance = mode;
    const key = Object.keys(stanceKeys).find(k => stanceKeys[k] === mode)?.toUpperCase();
    const reason = stanceError(s, playerId, p, mode);
    b.disabled = !!reason;
    b.textContent = mode === 'wake' ? (p.stance.mode === 'wait' ? '待機を解除' : '防御を解除') : stanceNames[mode];
    b.title = reason || (key ? key + '　' : '') + stanceHint(s,p,mode);
    if (key) b.setAttribute('aria-keyshortcuts', key);
    b.onclick = () => issue(p.id,mode);
    bar.append(b);
  }
}
