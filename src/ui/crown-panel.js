import { HONOURS } from './crown-records.js';
import { SITES, EDICTS, LEVELS, FEATS, GOAL, LIMIT, crownBreakdown, crownHistory, reliefAmount, forecastCrown, isCrown } from '../systems/crown.js';
const $ = id => document.getElementById(id);
function node(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text; if (cls) el.className = cls; return el;
}
const signed = n => '+' + n;
let lastRecords;
function collection(records,assets) {
  $('honours-count').textContent = '勲章 ' + records.medals.length + ' / ' + Object.keys(HONOURS).length + '　最短勝利記録';
  $('honours-count').prepend(assets.icon('icon-medal'));
  $('medals').replaceChildren();
  for (const [id, [name, condition]] of Object.entries(HONOURS)) {
    const earned = records.medals.includes(id);
    const medal = node('div', '', earned ? 'earned' : '');
    medal.append(node('b', (earned ? '◆ ' : '◇ ') + name), node('span', condition));
    $('medals').append(medal);
  }
  $('best-turns').textContent = Object.entries(LEVELS).map(([level, name]) => {
    const best = records.best[level];
    return name + (best ? ' ' + best.turn + 'T（戦場' + best.seed + '）' : ' 未勝利');
  }).join('　');
}
function showBreakdown(state) {
  $('point-sources').replaceChildren();
  for (const { name, points: [a,b] } of crownBreakdown(state)) {
    const row = node('div', '');
    row.append(node('span', name), node('b', '黎明 ' + a, 'dawn'), node('b', '夕映 ' + b, 'dusk'));
    $('point-sources').append(row);
  }
}
export function renderCrown(state, playerId, canAct, focus, issue, records, awards, assets) {
  const active = isCrown(state);
  $('race').hidden = $('crown-live').hidden = !active;
  $('crown-score').classList.toggle('active', active);
  $('dawn-score').textContent = $('dusk-score').textContent = '';
  $('crown-center').textContent = '王冠戦';
  $('crown-result').textContent = active ? '' : '二つの王国、三つの聖域。難易度と戦場を選び、夕映王国に挑みます。';
  $('after-battle').hidden = !active || !state.gameResult;
  $('victory-rules').hidden = active && !!state.gameResult;
  if (lastRecords !== records || !$('honours-count').querySelector('img')) { collection(records,assets); lastRecords = records; }
  if (!active) return;
  const { board, round, next, controls } = forecastCrown(state);
  const enemyId = state.turnOrder.find(id => id !== playerId);
  const you = board.sides[playerId], them = board.sides[enemyId], result = state.gameResult;
  const delta = id => signed(next.sides[id].score - board.sides[id].score);
  $('dawn-score').textContent = '黎明 ' + you.score;
  $('dusk-score').textContent = them.score + ' 夕映';
  $('crown-center').textContent = '王冠戦';
  const status = result ? result.outcome === 'draw' ? '引き分け' : result.winnerId === playerId ? '勝利' : '敗北' : '';
  const subtitle = result ? status + '　' + (result.reason === 'renown' ? '名声決着' : '全都市制圧') :
    '名声 ' + GOAL + ' で勝利　' + LEVELS[state.crown.level];
  $('crown-result').textContent = subtitle + '　' + you.score + ' 対 ' + them.score + '　／　第' + state.currentTurn + 'ターン';
  if (result) {
    const summary = node('div', '', 'final-record');
    const festivals = state.eventLog.filter(e => e.type === 'SiteHeld' && e.kingdomId === playerId && e.points === 3).length;
    const cities = state.kingdoms[playerId].cityIds.length;
    summary.append(node('strong', status), node('span', you.score + '　対　' + them.score),
      node('small', '大祭 ' + festivals + '回　偉業 ' + you.feats.length + '件　都市 ' + cities));
    summary.prepend(node('small', LEVELS[state.crown.level] + '　戦場' + state.seed + '　第' + result.turn + 'ターン　' +
      (result.reason === 'renown' ? '名声決着' : '全都市制圧')));
    if (awards?.fastest) summary.append(node('b', '最短勝利記録　' + result.turn + 'ターン'));
    if (awards?.gained.length) summary.append(node('b', '勲章獲得　' + awards.gained.map(id => HONOURS[id][0]).join('・')));
    if (awards?.saved === false) summary.append(node('small', '記録の保存ができません。今回の起動中のみ有効です。'));
    $('crown-result').replaceChildren(summary);
    showBreakdown(state);
  }
  const title = $('race-title');
  title.replaceChildren(node('span', subtitle), node('b', '黎明 ' + you.score + (result ? '' : ' (' + delta(playerId) + ')'), 'dawn'),
    node('b', '夕映 ' + them.score + (result ? '' : ' (' + delta(enemyId) + ')'), 'dusk'));
  title.title = '括弧内は現在の配置で両軍が終了した場合の加点見込み';
  const pct = n => Math.min(100, n * 100 / GOAL) + '%';
  [playerId,enemyId].forEach((id,index) => {
    const meter = $('race-meters').children[index];
    meter.style.setProperty('--now', pct(board.sides[id].score));
    meter.style.setProperty('--next', pct((result ? board : next).sides[id].score));
  });
  $('site-track').replaceChildren(); $('site-links').replaceChildren();
  SITES.forEach((site, i) => {
    const { owner, points, streak } = (result ? board : next).sites[i];
    const cls = owner ? owner === playerId ? 'dawn' : 'dusk' : 'neutral';
    const { contested, force } = controls[i];
    const desc = contested && !result ? '競合 ±0' : !owner ? '空き' : (owner === playerId ? '自軍' : '敵軍') + (points === 3 ? ' 大祭' : '') + ' +' + points;
    const atStake = !result && board.sites[i].streak % 3 === 2 && board.sites[i].owner !== owner;
    const caption = atStake ? (board.sites[i].owner === playerId ? '大祭中断' : '敵の大祭阻止') : '';
    for (const compact of [true,false]) {
      const button = node('button','',cls);
      button.dataset.site = String(i);
      button.append(node('strong',site.name), node('small',compact ? caption && !owner ? caption + ' ±0' : desc : site.gift + '　' + desc + (caption ? '　' + caption : '') + '　戦力 ' + force[playerId] + ' 対 ' + force[enemyId]));
      button.querySelector('strong').prepend(assets.icon(['icon-tower','icon-gate','icon-spring'][i]));
      button.title = site.gift + '　戦力 ' + force[playerId] + ' 対 ' + force[enemyId] + '　' + (streak ? '連続 ' + streak + ' 回' : '部隊を置いて確保') + '　地図へ';
      button.onclick = () => focus(site.key);
      $(compact ? 'site-track' : 'site-links').append(button);
    }
  });
  const finalRound = state.currentTurn >= LIMIT;
  const alert = (finalRound || next.sides[enemyId].score >= GOAL) && next.sides[enemyId].score > next.sides[playerId].score;
  const goal = you.score < 18 ? '次の王印まで ' + (6 - you.score % 6) : '勝利まで ' + Math.max(0, GOAL - you.score);
  const call = you.seals ? '王印 ×' + you.seals + '　王令を発動' : finalRound ? '最終ターン　名声で決着' : you.score >= GOAL ? '同点延長　単独首位で勝利' : goal + '　／　王令・偉業';
  $('race-action').textContent = result ? '戦績・再戦' : alert ? '敵が勝利圏内　' + (you.seals ? '王令を発動' : '戦況を確認') : call;
  $('race-action').classList.toggle('urgent', alert && !result);
  $('race-action').classList.toggle('ready', !!result || (!!you.seals && !alert));
  $('seal-count').textContent = '王印 ×' + you.seals;
  $('seal-count').prepend(assets.icon('icon-seal'));
  $('decrees').replaceChildren();
  for (const [key, edict] of Object.entries(EDICTS)) {
    const button = node('button', '');
    button.dataset.edict = key;
    button.append(assets.icon('icon-'+key),node('strong',edict.name), node('span',edict.description));
    button.disabled = !canAct || !you.seals || key === 'relief' && !reliefAmount(state, playerId);
    button.onclick = () => issue(key);
    $('decrees').append(button);
  }
  $('feat-list').replaceChildren();
  FEATS.forEach((feat, i) => {
    const row = node('p',feat.goal);
    for (const id of [playerId, enemyId]) {
      const done = board.sides[id].feats.includes(i);
      const label = done ? '達成' : !result && round.feats[id].includes(i) ? '見込' : '未達';
      row.append(node('b', (id === playerId ? '黎明 ' : '夕映 ') + label, id === playerId ? 'dawn' : 'dusk'));
    }
    $('feat-list').append(row);
  });
  const chart = $('chronicle');
  chart.replaceChildren();
  crownHistory(state).forEach((totals, index) => {
    const row = node('div', '第' + (index + 1) + '回');
    state.turnOrder.forEach((id, side) => {
      const bar = node('b', totals[side], side ? 'dusk' : 'dawn');
      bar.style.setProperty('--progress', Math.min(100, totals[side]/GOAL*100) + '%'); row.append(bar);
    });
    chart.prepend(row);
  });
  if (!chart.children.length) chart.textContent = '最初のターン終了後に記録されます。';
}
