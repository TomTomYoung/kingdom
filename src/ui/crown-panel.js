import { revised, policies, council } from '../systems/council.js';
import { HONOURS } from './crown-records.js';
import { SITES, EDICTS, LEVELS, FEATS, goalFor, sealTurns, prosperityNeeds, LIMIT, crownBreakdown, crownHistory, reliefAmount, forecastCrown, isCrown } from '../systems/crown.js';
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
function drawCouncil(state, player, enemy, canAct, board, next, choose, focus) {
  const k = state.kingdoms[player], rates = council(state,k);
  const locked = k.policyTurn === state.currentTurn;
  $('policy-panel').hidden = !!state.gameResult;
  $('mandate').textContent = policies[k.policy].name + (locked ? ' · このターンは決定済み' : ' · 変更は各ターン1回');
  $('policy-grid').replaceChildren();
  for (const [key, policy] of Object.entries(policies)) {
    const selected = key === k.policy;
    const button = node('button','');
    button.dataset.policy = key;
    button.setAttribute('aria-pressed',String(selected));
    button.append(node('strong',policy.name + (selected ? ' ✓' : '')),node('span',policy.detail));
    const preview = council(state,k,key);
    button.title = '精算後の人心 ' + preview.support + (preview.unrest ? '　混乱により生産 −2' : '');
    button.disabled = selected || locked || !canAct;
    button.onclick = () => choose(key);
    $('policy-grid').append(button);
  }
  $('council-forecast').textContent = '人心 ' + k.stockpiles.popularSupport + ' → ' + rates.support +
    '　統治 −' + rates.strain + '　軍備 −' + rates.army +
    (rates.unrest ? '　混乱 · 生産 −2、士気 −5' : '　士気 +' + rates.rally) + '（自領はさらに +8）';
  $('council-forecast').classList.toggle('warning',rates.unrest);
  const cards = $('prosperity-cards');
  cards.replaceChildren();
  for (const id of [player,enemy]) {
    const side = state.kingdoms[id], ours = id === player;
    const needs = prosperityNeeds(state,id), streak = board.sides[id].prosperity ?? 0;
    const col = node('section','',ours ? 'dawn' : 'dusk');
    col.append(node('strong',(ours ? '黎明' : '夕映') + '　繁栄 ' + streak + '/2'));
    const values = [side.cityIds.length, side.research.completedTechnologyIds.length,
      Math.max(0,...side.cityIds.map(i=>state.cities[i].buildings.length)),side.stockpiles.popularSupport];
    ['都市','技術','一都市の建物','人心'].forEach((name,i) => {
      col.append(node('span',(needs[i] ? '✓ ' : '· ') + name + ' ' + values[i] + '/' + [2,3,3,30][i],needs[i] ? 'met' : ''));
    });
    if (!state.gameResult && side.cityIds.length) {
      const city = side.cityIds.map(key => state.cities[key]).sort((x,y) => y.buildings.length - x.buildings.length)[0];
      const button = node('button',city.name + ' を見る');
      button.title = '建物 ' + city.buildings.length + '棟　地図へ';
      button.onclick = () => focus(city.centerHex);
      col.append(button);
    }
    cards.append(col);
  }
  const danger = next.sides[enemy].prosperity >= 2 && !state.gameResult;
  const simultaneous = danger && next.sides[player].prosperity >= 2;
  $('prosperity-hint').classList.toggle('warning',danger);
  $('prosperity-hint').textContent = state.gameResult ? '決着時点の繁栄条件' : simultaneous ? '両国とも繁栄目前。今の配置では次の判定で名声を比べます。' : danger ?
    '夕映は次の判定で繁栄達成。建物の多い都市を奪い、条件を崩しましょう。' :
    next.sides[player].prosperity >= 2 ? 'このまま両軍の手番を終えれば繁栄達成。都市を守りましょう。' :
    '4条件を2ターン連続で維持すると繁栄勝利。どれかを失うと最初からです。';
}

export function renderCrown(state, playerId, canAct, focus, issue, records, awards, assets, choosePolicy) {
  const GOAL = goalFor(state), modern = revised(state);
  $('council').hidden = !modern;
  const active = isCrown(state);
  $('race').hidden = $('crown-live').hidden = !active;
  $('crown-score').classList.toggle('active', active);
  $('dawn-score').textContent = $('dusk-score').textContent = '';
  $('crown-center').textContent = state.chronicle ? '年代記' : '王冠戦';
  $('crown-score').dataset.hudOpen = state.chronicle ? 'research' : 'crown';
  $('crown-score').setAttribute('aria-label',state.chronicle ? '年代記の発展図' : '王冠戦・国是・王令');
  $('crown-result').textContent = active ? '' : '三つの聖域で名声36を狙うか、都市を育てて繁栄を2回維持するか、すべての都市を制圧するか。難易度と戦場を選び、夕映王国に挑みます。';
  $('after-battle').hidden = !active || !state.gameResult;
  $('victory-rules').hidden = !active || modern || !!state.gameResult;
  if (lastRecords !== records || !$('honours-count').querySelector('img')) { collection(records,assets); lastRecords = records; }
  if (!active) return;
  const { board, round, next, controls } = forecastCrown(state);
  const enemyId = state.turnOrder.find(id => id !== playerId);
  const you = board.sides[playerId], them = board.sides[enemyId], result = state.gameResult;
  if (modern) drawCouncil(state, playerId, enemyId, canAct, board, next, choosePolicy, focus);
  const nextSeal = sealTurns.find(t => t >= state.currentTurn);
  $('seal-rule').textContent = modern
    ? '第4ターンから5ターンごとに両軍へ1個。名声が初めて6点差以上の劣勢になった時も1個。' +
      (!result && nextSeal ? '次回は第' + nextSeal + 'ターン終了時。' : '')
    : '名声が6・12・18に達するごとに王印を1個獲得。好きな時に1個ずつ使えます。';
  const delta = id => signed(next.sides[id].score - board.sides[id].score);
  $('dawn-score').textContent = '黎明 ' + you.score;
  $('dusk-score').textContent = them.score + ' 夕映';
  $('crown-center').textContent = modern ? '王冠戦 · 国是' : '王冠戦 · 初版';
  const status = result ? result.outcome === 'draw' ? '引き分け' : result.winnerId === playerId ? '勝利' : '敗北' : '';
  const subtitle = result ? status + '　' + (result.reason === 'demon-king' ? '魔王討伐' : result.reason === 'renown' ? '名声決着' : result.reason === 'prosperity' ? '繁栄勝利' : '全都市制圧') :
    '名声 ' + GOAL + '　' + LEVELS[state.crown.level];
  $('crown-result').textContent = subtitle + '　' + you.score + ' 対 ' + them.score + '　／　第' + state.currentTurn + 'ターン';
  if (result) {
    const summary = node('div', '', 'final-record');
    const festivals = state.eventLog.filter(e => e.type === 'SiteHeld' && e.kingdomId === playerId && e.points > 1).length;
    const cities = state.kingdoms[playerId].cityIds.length;
    summary.append(node('strong', status), node('span', you.score + '　対　' + them.score),
      node('small', '大祭 ' + festivals + '回　偉業 ' + you.feats.length + '件　都市 ' + cities));
    summary.prepend(node('small', LEVELS[state.crown.level] + '　戦場' + state.seed + '　第' + result.turn + 'ターン　' +
      (result.reason === 'demon-king' ? '魔王討伐' : result.reason === 'renown' ? '名声決着' : result.reason === 'prosperity' ? '繁栄勝利' : '全都市制圧')));
    if (result.reason === 'prosperity') {
      summary.append(node('small', '都市・技術・建物・人心の4条件を2回連続で達成' +
        (you.prosperity === 2 && them.prosperity === 2 ? '。両国が達成したため名声で判定' : '')));
    } else if (result.reason === 'renown' && you.score !== them.score) {
      const sign = you.score > them.score ? 1 : -1;
      const margins = crownBreakdown(state).map(({name,points})=>({name,gap:sign*(points[0]-points[1])}));
      const best = margins.sort((x,y)=>y.gap-x.gap)[0];
      summary.append(node('small',(sign > 0 ? '黎明' : '夕映') + 'が最も差をつけたのは' + best.name + '（' + best.gap + '点差）'));
    }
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
    const { contested, encircled, force } = controls[i];
    const desc = contested && !result ? '競合 ±0' : !owner ? '空き' : (owner === playerId ? '自軍' : '敵軍') + (encircled && !result ? ' 包囲' : points > 1 ? ' 大祭' : '') + ' +' + points;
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
  const enemyThriving = next.sides[enemyId].prosperity >= 2;
  const ownThriving = next.sides[playerId].prosperity >= 2;
  const alert = enemyThriving || !ownThriving && (finalRound || next.sides[enemyId].score >= GOAL) && next.sides[enemyId].score > next.sides[playerId].score;
  const goal = modern ? '国是 · ' + policies[state.kingdoms[playerId].policy].name + (nextSeal ? '　王印まで ' + (nextSeal - state.currentTurn + 1) + 'T' : '') : you.score < 18 ? '次の王印まで ' + (6 - you.score % 6) : '勝利まで ' + Math.max(0, GOAL - you.score);
  const call = you.seals ? '王印 ×' + you.seals + '　王令を発動' : finalRound ? '最終ターン　名声で決着' : you.score >= GOAL ? '同点延長　単独首位で勝利' : modern ? goal : goal + '　／　王令・偉業';
  $('race-action').onclick = () => {
    $('crown-score').click();
    if (you.seals && !result && !ownThriving && !enemyThriving) {
      $('seal-count').closest('h3').scrollIntoView({block:'start'});
    }
  };
  $('race-action').textContent = result ? '戦績・再戦' : ownThriving && enemyThriving ? '両国が繁栄目前　名声を確認' : enemyThriving ? '敵の繁栄を阻止　都市を確認' : ownThriving ? '繁栄まであと1回　都市を守る' : alert ? '敵が勝利圏内　' + (you.seals ? '王令を発動' : '戦況を確認') : call;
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
