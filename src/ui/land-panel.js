import { sources, landYields, landName, geology, deposits } from '../world/land.js';
import { districtAt } from '../core/chronicle.js';
import { forecastCity } from '../systems/yield-system.js';

const labels = { food:'食料', production:'生産', gold:'Gold', science:'科学', mana:'魔力', religion:'信仰', culture:'文化' };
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
    row.append(node('small',['地形','地質','植生'][i] ?? (p===deposits[tile.land.deposit]?'地下':'魔法')),
      node('b',p.name),node('span',p.resource),node('strong',amounts(p.yields)));
    list.append(row);
  }
  root.append(list);
  const district=districtAt(state,tile.key);
  if (district) root.append(node('p',district+'の用地です。以下の自然産出は収集されません。','hint'));
  else if (tile.territoryCityId && tile.ownerId===playerId) {
    const city=state.cities[tile.territoryCityId];
    const work=forecastCity(state,city).workedTiles.includes(tile.key);
    root.append(node('p',city.name+' · '+(work?'次の精算で作業予定':'次の精算は作業なし')+'　都市の「市民の配置」で変更できます。','hint'));
  }
}

export function renderWorkers(root,state,city,canAct,order,inspect) {
  root.hidden=!city || !state.world.landVersion;
  if (root.hidden) { root.replaceChildren(); return; }
  const pinned = city.priorityTiles ?? [];
  const k = state.kingdoms[city.ownerId];
  const tiles=Object.values(state.world.tiles).filter(t=>t.territoryCityId===city.id && t.land && !districtAt(state,t.key));
  const tag=t=>pinned.includes(t.key)?'優先':city.workedTiles.includes(t.key)?'自動':'休み';
  const sort=t=>['優先','自動','休み'].indexOf(tag(t));
  tiles.sort((a,b)=>sort(a)-sort(b) || a.key.localeCompare(b.key));
  const open=root.open, previous=root.querySelector('.worker-list')?.scrollTop ?? 0;
  const list=node('div','','worker-list');
  root.replaceChildren(node('summary','市民の配置　優先 '+pinned.length+' / '+city.population),
    node('p','次の精算で働く土地を優先指定します。残りは自動選択です。国の累積信仰 '+k.progress.religion+'。','hint'),list);
  root.open=open;
  for (const t of tiles) {
    const fixed=pinned.includes(t.key);
    const row=node('div','','worker-row');
    row.dataset.work=tag(t);
    const focus=node('button','','secondary');
    focus.append(node('b',tag(t)+'　'+landName(t)),node('small',geology[t.land.geology].name+'（'+t.key+'）'+(t.land.deposit?deposits[t.land.deposit].name:'')),node('span',amounts(landYields(t))));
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
