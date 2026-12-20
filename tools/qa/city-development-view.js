import { developmentPolicies } from '../../src/systems/city-development.js';
import { yieldNames } from '../../src/ui/yield-symbols.js';
import { initialCampaign, simulatePolicy } from './city-development.js';

const $ = id => document.getElementById(id);
const palette = ['#e8edf1','#93da84','#ff9866','#73d7fe','#c39bff','#ff91b6','#f8ce70'];
const format = value => value.toLocaleString('ja-JP');
const keys = Object.keys(yieldNames);
const metrics = {population:'人口', ...yieldNames, discoveries:'研究済', buildings:'建設済', invested:'建設投入', territory:'領土'};
const columns = Object.keys(metrics);
const value = (r, key) => key === 'invested' ? r.spent.production : keys.includes(key) ? r[$('mode').value][key] : r[key];
let games = [], selected = 1, seed;
for (const [key, name] of Object.entries(metrics)) $('metric').add(new Option(name, key));
document.querySelector('thead').innerHTML = '<tr><th>発展方針</th>' +
  Object.values(metrics).map(label => '<th>' + label + '</th>').join('') + '</tr>';

function plot(turn) {
  const svg = $('plot'), w = svg.clientWidth, h = svg.clientHeight, key = $('metric').value;
  const lines = games.map(g => g.rows.map(r => value(r, key)));
  const max = Math.max(1,...lines.flat());
  const x = i => 46 + (w - 58) * i / 99, y = n => h - 24 - n / max * (h - 39);
  const ticks = [0, Math.round(max/2), max];
  let s = '';
  for (const n of new Set(ticks)) {
    s += `<path d="M46 ${y(n)} H${w-12}" stroke="#334b5c"/><text x="39" y="${y(n)+4}" text-anchor="end">${format(n)}</text>`;
  }
  for (const n of [1,25,50,75,100]) s += `<text x="${x(n-1)}" y="${h-4}" text-anchor="middle">${n}</text>`;
  s += `<path d="M${x(turn)} 10 V${h-24}" stroke="#f5cf89" stroke-dasharray="3 4"/>`;
  const order = lines.map((_,i) => i).filter(i => i !== selected).concat(selected);
  for (const i of order) {
    const points = lines[i].map((n,t) => x(t).toFixed(1)+','+y(n).toFixed(1)).join(' ');
    s += `<polyline points="${points}" stroke="${palette[i]}" stroke-width="${i===selected?3:1.5}" opacity="${i===selected?1:0.7}" fill="none"/>
          <circle cx="${x(turn)}" cy="${y(lines[i][turn])}" r="${i===selected?5:3}" fill="${palette[i]}" stroke="#10202c"/>`;
  }
  svg.innerHTML = '<g fill="#aec3cd" font-size="11">'+s+'</g>';
  svg.setAttribute('aria-label', metrics[key] + 'の推移。' + games[selected].name + 'の' + (turn+1) + 'ターン目は' + lines[selected][turn]);
  svg.onclick = e => {
    $('turn').value = Math.round((e.clientX - svg.getBoundingClientRect().left - 46) * 99 / (w - 58)) + 1;
    render();
  };
}

function render() {
  if (!games.length) return;
  const turn = Number($('turn').value) - 1;
  $('time').textContent = (turn+1) + ' ターン目';
  const rows = games.map(g => g.rows[turn]);
  const high = columns.map(key => Math.max(...rows.map(row => value(row,key))));
  const button = (g, i, suffix = '') => `<button data-index="${i}" aria-pressed="${i===selected}" style="color:${palette[i]}"><i></i>${g.name}${suffix}</button>`;
  $('legend').innerHTML = games.map((g,i) => button(g,i,'　'+format(value(rows[i],$('metric').value)))).join('');
  document.querySelector('tbody').innerHTML = games.map((g,i) =>
    `<tr class="${selected===i?'selected':''}"><th scope="row">${button(g,i)}</th>` +
    columns.map((key,j) => {
      const n = value(rows[i],key);
      return '<td class="' + (n === high[j] && n ? 'top' : '') + '">' + format(n) + '</td>';
    }).join('') + '</tr>').join('');
  $('ledgerNote').textContent = ({
    income:'魔力は国の定期収入込みです。初期の100 Goldは累計に含みません。',
    earned:'このターンに受け取った7資源を表示しています。人口・研究済・建設済・建設投入・領土は精算後の値です。',
    spent:'食料は人口増加、生産は工事、科学・魔力・文化は研究に使った量です。領土拡大の文化は別に計算されます。',
    balance:'食料は備蓄、生産は使わず失った量、Goldは初期からの増加分です。科学・文化は未配分、魔力と信仰は残量です。',
  })[$('mode').value];
  const row = rows[selected];
  $('detail').textContent = games[selected].name + '　研究と建設の進捗';
  const bar = (label, job) => job
    ? `<div><small>${label}</small><strong>${job.name}</strong><progress value="${job.progress}" max="${job.cost}"></progress>${job.progress} / ${job.cost}</div>`
    : '<div><small>' + label + '</small>進行中の項目なし</div>';
  $('progress').innerHTML = ['T','M','C'].map((track,i) => bar(['科学','魔力','文化'][i],row.research.find(r=>r.track===track))).join('') + bar('建設', row.construction);
  const recent = games[selected].rows.slice(0,turn+1).filter(r=>r.completed.length).slice(-3).reverse();
  $('last').textContent = recent.length ? '直近の完成　' + recent.map(r=>'T'+r.turn+' '+r.completed.join('・')).join('　／　') : '研究と建設を進めています。';
  plot(turn);
}
async function calculate() {
  const nextSeed = $('seed').valueAsNumber;
  $('run').disabled = $('seed').disabled = $('download').disabled = true;
  try {
    const initial = initialCampaign(nextSeed), output = [];
    for (const [policy, {name}] of Object.entries(developmentPolicies)) {
      $('status').textContent = '地図 ' + nextSeed + '　' + name + 'を計算中　' + output.length + ' / 7 方針完了';
      await new Promise(resolve => setTimeout(resolve, 30));
      output.push(simulatePolicy(initial,policy));
    }
    games = output; seed = nextSeed;
    $('status').textContent = '地図 ' + seed + '　全7方針の計算が完了しました。グラフかスライダーでターンを選べます。';
    $('results').hidden = false;
    render();
  } catch (e) {
    $('status').textContent = '計算を中断しました。' + e.message;
  } finally {
    $('run').disabled = $('seed').disabled = false;
    $('download').disabled = !games.length;
  }
}
$('results').onclick = e => {
  const button = e.target.closest('[data-index]');
  if (button) {
    selected = Number(button.dataset.index);
    const parent = button.closest('#legend,tbody');
    render();
    parent.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  }
};
$('turn').oninput = $('metric').onchange = $('mode').onchange = render;
window.addEventListener('resize',render);
document.querySelector('form').onsubmit = e => { e.preventDefault(); calculate(); };
$('download').onclick = () => {
  const blob = new Blob([JSON.stringify({seed, results:games})],{type:'application/json'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'kingdom-development-' + seed + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
calculate();
