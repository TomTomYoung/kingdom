import { depositIcon } from './land-art.js';
import { sources, landYields, landName, geology, deposits } from '../world/land.js';
import { districtAt } from '../core/chronicle.js';
import { developmentPolicies, growthCost, policyFor } from '../systems/city-development.js';
import { yieldNames as labels } from './yield-symbols.js';
import { forecastCity } from '../systems/yield-system.js';

export const landNotes = {
  plain: '平地（へいち）とは、地面の高低差が小さく、ほぼ平らに広がる土地のことです。山の上にも、平地はあります。',
  terrace: '台地（だいち）とは、周囲より一段高く、上が平らに広がる地形です。川が川底を深く削ると、かつての川原が高い所に取り残され、台地になることがあります。',
  hills: '丘陵（きゅうりょう）とは、丸みを帯びた低い丘が、谷を挟んで連なる地形です。東京の多摩丘陵では、川がかつての平らな台地を削り、谷と尾根をつくりました。',
  basin: '盆地（ぼんち）とは、山や丘に囲まれた、周囲より低く平らな土地です。晴れて風の弱い夜には、斜面を下ってきた冷たい空気が底にたまり、冷え込むことがあります。',
  valley: '谷底平野（こくていへいや）とは、谷の底を流れる川に沿って、細長く広がる平地です。川が谷の両側を削ったり、運んできた砂や小石が積もったりしてできます。',
  mountain: '山地（さんち）とは、いくつもの山が連なり、尾根と谷が入り組んだ地域です。山の高い所を結ぶ尾根を境に、降った雨は別々の谷へ流れます。',
  granite: '花崗岩（かこうがん）とは、地下深くでマグマがゆっくり冷え固まった岩石です。結晶が大きく育つので、石英や長石などの粒を肉眼で見分けられます。',
  basalt: '玄武岩（げんぶがん）とは、鉄やマグネシウムを比較的多く含む、黒っぽい火山岩です。溶岩が冷え固まるときに、ガスの泡の跡が小さな穴として残ることがあります。',
  limestone: '石灰岩（せっかいがん）とは、炭酸カルシウムを主成分とする岩石です。海にすんでいたサンゴの骨格や貝殻などが積もってできたものもあります。',
  sandstone: '砂岩（さがん）とは、積もった砂の粒が固まってできた岩石です。割れた面を虫眼鏡で見ると、一粒ずつの形がよく分かります。',
  tuff: '凝灰岩（ぎょうかいがん）とは、火山の噴火で飛び出した火山灰が積もり、固まってできた岩石です。栃木県宇都宮市で採れる大谷石（おおやいし）もその一つです。',
  clay: '粘土層（ねんどそう）とは、砂よりもずっと細かい粘土の粒が積み重なった地層です。粒の間のすき間がとても狭いため、水がゆっくりとしか通りません。',
  gravel: '砂礫層（されきそう）とは、砂と、砂より大きな小石などの「礫（れき）」が積もった地層です。泥が少ないと粒の間を水が通りやすく、地下水の通り道になります。',
  shale: '頁岩（けつがん）とは、泥が積もって固まった岩石のうち、層に沿って薄く割れやすいものです。割れ口を横から見ると、本のページのように薄い板が重なって見えます。',
};

export const amounts = y => Object.entries(y).filter(([,v])=>v).map(([k,v])=>labels[k]+' +'+v).join(' · ') || '加算なし';
function node(tag, text, cls='') {
  const el=document.createElement(tag);
  el.className=cls; el.textContent=text;
  return el;
}
export function renderSources(root, state, tile, playerId) {
  const parts=sources(tile.land);
  const list=node('div','','land-sources');
  for(const [i,p] of parts.entries()) {
    const row=node('div','');
    const name=node('b',p.name);
    if(i>=3) name.prepend(depositIcon(p===deposits[tile.land.deposit]?tile.land.deposit:'ley'));
    row.append(node('small',['地形','地質','植生'][i] ?? (p===deposits[tile.land.deposit]?'地下':'魔法')),
      name,node('span',p.resource),node('strong',amounts(p.yields)));
    list.append(row);
  }
  const notes=node('details','','land-notes');
  notes.append(node('summary','地形・地質の解説'),
    node('p',landNotes[tile.land.relief]),node('p',landNotes[tile.land.geology]));
  notes.addEventListener('toggle',()=>{
    if (notes.open) notes.scrollIntoView({block:'nearest'});
  });
  root.append(list,notes);
  const district=districtAt(state,tile.key);
  if (district) root.append(node('p',district+'の用地です。上記の自然産出は収集されません。','hint'));
  else if (tile.territoryCityId && tile.ownerId===playerId) {
    const city=state.cities[tile.territoryCityId];
    const work=forecastCity(state,city).workedTiles.includes(tile.key);
    root.append(node('p',city.name+' · '+(work?'次の精算で作業予定':'次の精算は作業なし')+'　都市の「市民の配置と理由」で変更できます。','hint'));
  }
}

export function renderDevelopment(note, impact, state, city, yields, rates) {
  const { focus } = developmentPolicies[policyFor(city)];
  const pinned = city.priorityTiles?.length ?? 0;
  const auto = city.workPlan.length - pinned;
  const reason = pinned === city.population ? '全員を手動指定中です。「解除」で自動配置に戻せます。'
    : auto === 0 ? '空き作業地がありません。'
    : focus ? labels[focus] + 'を優先し、成長・研究・生産を補います。'
    : '食料を3倍、生産を2倍、ほかを等倍で評価します。';
  note.textContent = '手動 ' + pinned + '人　自動 ' + auto + '人　' + reason;
  const left = growthCost(city) - city.foodStorage;
  const turns = yields.food > 0 ? Math.max(1, Math.ceil(left / yields.food)) : 0;
  const growth = turns ? '人口' + (city.population + 1) + 'まで約' + turns + 'ターン' : '人口成長は停止中';
  impact.replaceChildren(node('b', growth + '（食料 ' + city.foodStorage + ' / ' + growthCost(city) + '）'));
  if (focus) {
    const baseline = forecastCity(state, { ...city, developmentPolicy: 'balanced' }).yieldSummary;
    baseline.food += rates?.food ?? 0;
    baseline.production = Math.max(0, baseline.production + (rates?.production ?? 0));
    const delta = Object.keys(labels).map(key => {
      const value = yields[key] - baseline[key];
      if (!value) return null;
      return node('span', labels[key] + (value > 0 ? ' +' : ' ') + Number(value.toFixed(2)), value > 0 ? 'gain' : 'loss');
    }).filter(Boolean);
    impact.append(node('span', delta.length ? '均衡との差' : '均衡と同じ産出'), ...delta);
  }
}

function placementReason(entry, index) {
  if (entry.fixed) return '手動指定を優先';
  const reasons = new Set(entry.goals);
  if (entry.focus) reasons.add(labels[entry.focus] + 'を優先');
  return '自動 ' + index + '番目　' + (Array.from(reasons).join('・') || '総合産出') +
    '（' + Number(entry.score.toFixed(2)) + '点）';
}

export function renderWorkers(root,state,city,canAct,order,inspect) {
  root.hidden=!city || !state.world.landVersion;
  if (root.hidden) { root.replaceChildren(); return; }
  const pinned = city.priorityTiles ?? [];
  const k = state.kingdoms[city.ownerId];
  const tiles=Object.values(state.world.tiles).filter(t=>t.territoryCityId===city.id && t.land && !districtAt(state,t.key));
  const tag=t=>pinned.includes(t.key)?'優先':city.workedTiles.includes(t.key)?'自動':'休み';
  const rank = new Map(city.workPlan.map((entry, i) => [entry.key, i]));
  tiles.sort((a,b)=>(rank.get(a.key) ?? Infinity)-(rank.get(b.key) ?? Infinity) || a.key.localeCompare(b.key));
  const view = city.id + '/' + policyFor(city);
  const open = root.open, previous = root.dataset.view === view ? root.querySelector('.worker-list')?.scrollTop ?? 0 : 0;
  root.dataset.view = view;
  const list=node('div','','worker-list');
  root.replaceChildren(node('summary','市民の配置と理由　優先 '+pinned.length+' / '+city.population),
    node('p','「優先」で作業地を固定します。同点なら座標順です。国の累積信仰 '+k.progress.religion+'。','hint'),list);
  root.open=open;
  for (const t of tiles) {
    const fixed=pinned.includes(t.key);
    const row=node('div','','worker-row');
    row.dataset.work=tag(t);
    const focus=node('button','','secondary');
    focus.append(node('b',tag(t)+'　'+landName(t)),node('small',geology[t.land.geology].name+'（'+t.key+'）'+(t.land.deposit?deposits[t.land.deposit].name:'')),node('span',amounts(landYields(t))));
    if (rank.has(t.key)) {
      const i = rank.get(t.key);
      focus.append(node('small', placementReason(city.workPlan[i], i + 1 - pinned.length), 'worker-reason'));
    }
    focus.dataset.inspectLand=t.key;
    focus.onclick=()=>inspect(t.key);
    const pin=node('button',fixed?'解除':'優先','secondary');
    pin.dataset.pin=t.key; pin.setAttribute('aria-pressed',String(fixed));
    pin.setAttribute('aria-label',t.key+' の作業を'+pin.textContent);
    pin.disabled=!canAct || !!state.chronicle?.dungeon?.run || (!fixed && pinned.length>=city.population);
    pin.onclick=()=>order({cityId:city.id,tileKey:t.key,priority:!fixed});
    row.append(focus,pin); list.append(row);
  }
  list.scrollTop=previous;
}
