import { seaResearch } from '../core/naval-data.js';
import { runs } from '../systems/sorties.js';
import { portrait } from './unit-art.js';
import { relief, landYields, landName, geology } from '../world/land.js';
import { renderExpedition } from './expedition-panel.js';
import { expeditionEffect } from '../systems/expedition-data.js';
import { Hex } from '../world/hex.js';
import { hexPosition } from './map-camera.js';
import { chronicleMana, stepsFor, tracks, resource, knowledge, plans, allItems, allUnits, active, available, route,
  districtCap, itemId, districtAt, eras, entranceOf, siteError, unmet, chronicleLock } from '../core/chronicle.js';
import { forecastCity, forecastDistrict, adjacency } from '../systems/yield-system.js';
import { queueForSelection } from './production-queue.js';

const groups={unit:'兵種',district:'区画',building:'区画施設',city:'都市施設'};
const stats={religion:'信仰',food:'食料',science:'科学',production:'生産',gold:'金貨',culture:'文化',mana:'魔力'};
const tone={T:'#76dfcf',M:'#c0a5ff',C:'#f1b866'};
const names=Object.keys(tracks);
const techs=[...knowledge.values()], items=[...plans.values()];
const benefits=new Map(techs.map(n=>[n.name,items.filter(p=>p.needs.includes(n.name))]));
const text=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const rateText=y=>Object.entries(y).filter(([,v])=>v).map(([name,v])=>stats[name]+' +'+v).join('　');
const btn=(action,name,label,cls='',disabled=false)=>`<button type="button" class="${cls}" data-${action}="${text(name)}" ${disabled?'disabled':''}>${label}</button>`;
const known=(c,city,key)=>knowledge.has(key)?c.completed.includes(key):city.buildings.includes(itemId(key));
const links=(list,c,city)=>list.map(name=>btn('pick',name,(known(c,city,name)?'✓ ':'')+name,'chip')).join('');
function income(state,k,c) {
  const rate={T:0,M:chronicleMana(c),C:0};
  for (const id of k.cityIds) {
    const y=forecastCity(state,state.cities[id]).yieldSummary;
    rate.T+=y.science;rate.M+=y.mana;rate.C+=y.culture;
  }
  return rate;
}
function eta(k,c,rate,n) {
  const balance=n.track==='M'?k.stockpiles.mana-c.reserve:available(k,c,n.track);
  const need=n.cost-(c.pending[n.name]??0)-balance;
  return need<=0?'1T':rate[n.track]?Math.ceil(need/rate[n.track])+'T':'停止';
}
function wireMap(board) {
  const svg=board.querySelector('svg');
  if (!svg || !board.offsetWidth) return;
  const byName=new Map([...board.querySelectorAll('[data-tech]')].map(el=>[el.dataset.tech,el]));
  const paths=[];
  for(const [name,el] of byName){
    for(const prev of knowledge.get(name).needs) {
      const start=byName.get(prev);
      const x1=start.offsetLeft+start.offsetWidth/2,y1=start.offsetTop+start.offsetHeight;
      const x2=el.offsetLeft+el.offsetWidth/2,y2=el.offsetTop;
      const bend=(y1+y2)/2;
      const d=y2-y1>60?`M${x1},${y1} v9 H5 V${y2-10} H${x2} V${y2}`:
        `M${x1},${y1} C${x1},${bend+6} ${x2},${bend-6} ${x2},${y2}`;
      const hot=el.classList.contains('trail')||el.classList.contains('selected');
      paths.push(`<path class="${hot?'hot':''}" d="${d}"/>`);
    }
  }
  svg.innerHTML=paths.join('');
}
function techGrid(t,c,chosen,k,rate) {
  const trail=route(chosen,c.completed),next=active(c,t);
  return `<div class="chron-grid"><svg aria-hidden="true"></svg>`+eras.map((era,i)=>{
    const g=i+1;
    return `<div class="chron-era">${String(g).padStart(2,'0')}　${era}</div>`+
      techs.filter(n=>n.era===g&&n.track===t).map(n=>{
        const done=c.completed.includes(n.name),can=n.needs.every(x=>c.completed.includes(x)),target=n.name===next;
        const note=done?'✓ 習得':target?'進行中 · '+eta(k,c,rate,n):can?`${resource[t]} ${n.cost} · ${eta(k,c,rate,n)}`:`前提 ${n.needs.filter(x=>!c.completed.includes(x)).length}件`;
        const cls=['tech',done?'done':can?'open':'locked',target?'studying':'',n.name===chosen?'selected':'',trail.includes(n.name)?'trail':''].join(' ');
        return btn('tech',n.name,`<b>${n.name}</b><small>${note}</small><i style="width:${100*(done?1:(c.pending[n.name]??0)/n.cost)}%"></i>`,cls);
      }).join('');
  }).join('')+'</div>';
}
function studyInfo(n,c,city,k,rate,water) {
  const t=n.track,path=route(n.name,c.completed),budget=path.reduce((s,x)=>s+knowledge.get(x).cost-(c.pending[x]??0),0);
  const done=!path.length,planned=c.goals[t]===n.name||active(c,t)===n.name;
  const out=benefits.get(n.name);
  return `<small>第${n.era}世代　${eras[n.era-1]}　／　${tracks[t]}</small><h2>${n.name}</h2>
    <div class="chron-line">${resource[t]} ${done?n.cost:c.pending[n.name]??0} / ${n.cost}　${done?'習得済み':path.length===1?'あと '+eta(k,c,rate,n):'経路の残り '+budget}</div>
    ${!done&&!planned?btn('goal',n.name,path.length===1?'研究を開始':`「${path[0]}」から順に研究`,'primary'):''}
    ${c.goals[t]&&plans.has(c.goals[t])?links([c.goals[t]],c,city):''}
    ${c.goals[t]?btn('pause',t,tracks[t]+'を一時停止','pause'):''}
    ${path.length>1?`<p>研究順　${path.join(' → ')}</p>`:''}
    ${water&&seaResearch[n.name]?'<p class="sea-benefit">'+seaResearch[n.name]+'</p>':''}
    ${n.needs.length?`<h3>前提</h3>${links(n.needs,c,city)}`:''}
    ${out.length?`<h3>解禁先　<span>選択して条件を確認</span></h3>${links(out.map(x=>x.name),c,city)}`:''}
    <h3>次の研究</h3>${links(techs.filter(x=>x.needs.includes(n.name)).map(x=>x.name),c,city)||'この分野の最終段階'}
    <details><summary>設計メモ・今後の固有効果</summary><p>${text(n.notes)}</p></details>`;
}
const ground={grassland:'草原',forest:'森林',plains:'平原',hills:'丘陵',arcane:'霊脈'};
function siteMap(state,city,tiles,selected) {
  const allowed=new Set(tiles.map(x=>x.key));
  const places=Object.values(state.world.tiles)
    .filter(x=>x.territoryCityId===city.id||x.key===entranceOf(state)&&tiles.some(t=>Hex.fromKey(t.key).distance(Hex.fromKey(entranceOf(state)))===1))
    .map(t=>({...hexPosition(Hex.fromKey(t.key)),t}));
  const xs=places.map(p=>p.x),ys=places.map(p=>p.y);
  const left=Math.min(...xs)-36,top=Math.min(...ys)-40;
  return `<svg class="chron-land" aria-label="区画の候補地" viewBox="${left} ${top} ${Math.max(...xs)-left+36} ${Math.max(...ys)-top+40}">`+
    places.map(({t,x,y})=>{
      const label=t.cityId?'都市':t.key===entranceOf(state)?'迷宮':districtAt(state,t.key)?.slice(0,2)??(t.land?relief[t.land.relief].name:ground[t.terrainId]);
      return `<g transform="translate(${x} ${y})" ${allowed.has(t.key)?'data-land="'+text(t.key)+'"':''} class="${selected===t.key?'chosen':''}">
        <polygon points="0,-36 31,-18 31,18 0,36 -31,18 -31,-18"/><text y="6">${label}</text></g>`;
    }).join('')+'</svg>';
}
function siteImpact(state, city, id, key) {
  const site = state.world.tiles[key];
  const worked = forecastCity(state, city).workedTiles.includes(key);
  const delta = forecastDistrict(state, city, id, key);
  const change = y => Object.entries(y).filter(([, n]) => n)
    .map(([stat,n]) => stats[stat] + (n > 0 ? ' +' : ' ') + Number(n.toFixed(2))).join('　') || '増減なし';
  const name = landName(site) + (site.land ? '・' + geology[site.land.geology].name : '');
  return `${name}　${worked ? '作業中' : '未作業'}<br>自然産出　${rateText(landYields(site))}　${city.priorityTiles?.includes(key) ? '着工で優先指定を解除' : ''}
    ${delta ? `<br>都市の産出差（現在の人口・隣接効果込み）<br>着工中　${change(delta.construction)}<br>完成後　${change(delta.completed)}` : ''}`;
}
function placement(state,city,p,selected) {
  const slots=Object.keys(state.chronicle.sites[city.id]??{}).length;
  if(slots>=districtCap(city))return '<p>区画上限。'+(slots<8?'次は人口'+(slots*3+1)+'で増設できます。':'上限は8区画です。')+'</p>';
  const tiles=Object.values(state.world.tiles).filter(x=>x.territoryCityId===city.id&&!districtAt(state,x.key)&&!siteError(state,city,p.name,x.key));
  if(!tiles.length)return '<p>建設候補地なし。'+(p.name==='迷宮開発区'?'迷宮入口に隣接する土地':p.name.includes('港')?(state.world.geographyVersion?'海に接する陸地':'地図の外縁'):'空き領土')+'が必要です。</p>';
  const worked=forecastCity(state,city).workedTiles;
  const score=x=>Object.values(adjacency(state,p.name,x.key)).reduce((a,b)=>a+b,0)-Number(worked.includes(x.key));
  tiles.sort((a,b)=>score(b)-score(a));
  if (!tiles.some(x=>x.key===selected)) selected=tiles[0].key;
  return `<h3>建設地を選ぶ　<span>区画 ${slots}/${districtCap(city)}</span></h3>
    ${siteMap(state,city,tiles,selected)}
    <p id="chron-impact">${siteImpact(state, city, p.name, selected)}</p>
    <div class="chron-lot"><select aria-label="建設候補地" id="chron-site">${tiles.map(x=>`<option value="${text(x.key)}" ${x.key===selected?'selected':''}>${landName(x)} ${text(x.key)}　${worked.includes(x.key)?'作業中':'空地'} ${rateText(adjacency(state,p.name,x.key))}</option>`).join('')}</select>
    ${btn('place',p.name,'着工','primary')}</div><p>着工時に作業地から外れます。現在の生産は次の予約へ移ります。</p>`;
}
function itemInfo(p,state,city,selected) {
  const c=state.chronicle,id=itemId(p.name),item=allItems[id],u=allUnits[id];
  const missing=unmet(c,city,p.name),path=route(p.name,c.completed);
  const built=city.buildings.includes(id),queued=[city.production.currentItemId,...city.production.queue].includes(id);
  const costs=names.map(t=>[resource[t],path.reduce((v,x)=>v+(knowledge.get(x).track===t?knowledge.get(x).cost-(c.pending[x]??0):0),0)]).filter(a=>a[1]);
  const yields=rateText(id==='monument'?{culture:2}:item.yields??{});
  const ready=!missing.length&&!built;
  const fields=names.filter(t=>stepsFor(c,t,p.name).length);
  const planned=fields.every(t=>c.goals[t]===p.name);
  const changes=fields.filter(t=>c.goals[t]&&c.goals[t]!==p.name).map(t=>tracks[t]);
  const follow=items.filter(q=>q.needs.includes(p.name)).map(q=>q.name);
  const gold=item.purchaseOptions.gold;
  const error=chronicleLock(state,city,id);
  const controls=!ready||queued?'':p.kind==='district'?(city.production.muster?'部隊生産中':placement(state,city,p,selected)):error?`<p>${error}</p>`:
    btn('make',id,city.production.muster?'部隊生産中':'生産する','primary',!!city.production.muster)+(gold?btn('purchase',id,`購入 ${gold} 金貨`,'pause',state.kingdoms[city.ownerId].stockpiles.gold<gold):'');
  return `<small>第${p.era}世代　／　${groups[p.kind]}</small><h2>${p.name}</h2>
    <div class="chron-line">必要生産 ${item.productionCost}　${queued?'生産中・予約済み':built?'建設済み':ready?'知識・施設条件を達成':'未解禁'}</div>
    ${u?`<p>近接 ${u.meleeStrength}　遠隔 ${u.rangedStrength}　防御 ${u.defenseStrength}</p>`:`<p>${yields||'都市防御'}</p>`}
    ${expeditionEffect(p.name)?'<p>迷宮　'+expeditionEffect(p.name)+'</p>':''}
    ${ready&&!queued?controls:''}
    ${costs.length?`<p>未習得分　${costs.map(a=>a.join(' ')).join('・')}</p>`:''}
    ${path.length?btn('plan',p.name,planned?'必要な研究を進行中':fields.map(t=>tracks[t]).join('・')+'の前提を一括予約','primary',planned):''}
    ${changes.length?`<small>${changes.join('・')}の目標を変更します。途中の進捗は残ります。</small>`:''}
    ${p.needs.length?`<h3>必要な知識と施設</h3>${links(p.needs,c,city)}`:''}
    ${path.length?`<h3>前提を含む研究順</h3>${fields.map(t=>`<div><small>${tracks[t]}</small>${links(stepsFor(c,t,p.name),c,city)}</div>`).join('')}`:''}
    ${follow.length?`<h3>この先の候補</h3>${links(follow,c,city)}`:''}
    ${p.detail?`<details><summary>設計上の役割</summary>${text(p.detail)}</details>`:''}`;
}

export class ChroniclePanel {
  constructor(root,send,selectCity) {
    this.root=root; this.send=send; this.selectCity=selectCity; this.reset();
    this.observer=new ResizeObserver(()=>{const board=root.querySelector('.chron-grid'); if(board)wireMap(board);});
  }
  reset(){this.party=null;this.tab='T';this.chosen='文字';this.filter='';this.group='all';this.site=null;this.message='';}
  switchTab(state,city,tab) {
    const c=state.chronicle;
    this.message='';this.site=null;
    this.tab=tab;
    if (tab==='list') { this.chosen='農業区'; this.filter=''; this.group='all'; }
    else if (tab!=='expedition') this.chosen=active(c,tab)??techs.find(n=>n.track===tab&&!c.completed.includes(n.name))?.name??techs.find(n=>n.track===tab).name;
    this.render(state,city);
    this.root.querySelector('.chron-grid .selected')?.scrollIntoView({block:'nearest'});
  }
  render(state,city) {
    if (!city) { this.root.textContent='自国の都市はありません。'; return; }
    const c=state.chronicle,k=state.kingdoms[city.ownerId],rate=income(state,k,c);
    const node=knowledge.get(this.chosen), t=this.tab,root=this.root;
    const old=root.querySelector('.chron-scroll')?.scrollTop??0;
    const tabs=names.map(key=>{
      const a=active(c,key);
      const caption=a?`${a} · ${eta(k,c,rate,knowledge.get(a))}`:techs.some(n=>n.track===key&&!c.completed.includes(n.name))?'行き先を選択':'全て習得';
      return btn('track',key,`<b style="color:${tone[key]}">${tracks[key]} <em>+${rate[key]}</em></b><small>${caption}</small>`,'branch '+(t===key?'selected':''));
    }).join('');
    const town=btn('track','list','<b>総覧</b><small>建設と登用</small>','branch '+(t==='list'?'selected':''))+
      btn('track','expedition','<b>迷宮</b><small>'+(runs(state).length?runs(state).length+'隊遠征中':'遠征隊')+'</small>','branch '+(t==='expedition'?'selected':''));
    if (t==='expedition') {
      this.observer.disconnect();
      return renderExpedition(this,state,city,tabs+town);
    }
    const shelf=t==='list';
    const stock=t==='M'?k.stockpiles.mana:available(k,c,t);
    const header=shelf?`<input type="search" id="chron-find" placeholder="兵種・区画・施設を検索" aria-label="名前で検索" value="${text(this.filter)}"><select id="chron-kind" aria-label="分類">${Object.entries({all:'全種類',open:'条件達成',...groups}).map(([key,label])=>`<option value="${key}" ${this.group===key?'selected':''}>${label}</option>`).join('')}</select>`:
      `<span>${resource[t]} ${stock}　${t==='M'?'保有':'未配分'}　${c.goals[t]?'目標　'+c.goals[t]:''}</span>${t==='M'?`<form id="chron-budget"><label>最低備蓄 <input type="number" id="chron-reserve" min="0" max="9999" step="1" required value="${c.reserve}"></label><button type="submit">設定</button></form>`:''}`;
    const cityJob=allItems[city.production.currentItemId];
    const townPicker=k.cityIds.length>1?`<select id="chron-city" aria-label="操作都市">${k.cityIds.map(id=>`<option value="${text(id)}" ${id===city.id?'selected':''}>${text(state.cities[id].name)}</option>`).join('')}</select>`:text(city.name);
    this.observer.disconnect();
    root.innerHTML=`<div class="chron" style="--hue:${tone[t]??'#ffce7a'}">
      <div class="chron-tabs">${tabs}${town}</div>
      <div class="chron-columns"><section class="chron-left">
      <div class="chron-toolbar">${header}</div>
      <div class="chron-scroll">${shelf?'':techGrid(t,c,this.chosen,k,rate)}</div></section>
      <section class="chron-info">${node?studyInfo(node,c,city,k,rate,state.world.geographyVersion):itemInfo(plans.get(this.chosen),state,city,this.site)}
      <p class="chron-hint">先行版　兵種は基礎能力で編成。固有技能・施設の特殊効果は順次追加。</p></section></div>
      <footer><div><b>${townPicker}　${cityJob?.name??'生産なし'}</b>　習得 ${c.completed.length}/90
      <small role="status">${text(this.message||(state.unified?'未指示の行動を保留して全国家の手番を進めます。':'未行動を保留し、研究か生産の完了まで最大12ターン進めます。'))}</small></div>
      ${state.unified ? btn('advance','yes','保留して1T進む','primary',state.activePlayerId!==k.id||!!state.gameResult) : btn('advance','yes',runs(state).length?'次の報告まで進む':'次の完成まで進む','primary',!runs(state).length&&!Object.values(c.goals).some(Boolean)&&!k.cityIds.some(x=>state.cities[x].production.currentItemId))}</footer></div>`;
    const scroll=root.querySelector('.chron-scroll');
    if (!node && plans.get(this.chosen)?.kind==='unit') root.querySelector('.chron-info h2').prepend(portrait(itemId(this.chosen)));
    const list=()=>{
      const result=items.filter(p=>{
        if(!p.name.includes(this.filter.trim())) return false;
        if(this.group==='open')return !city.buildings.includes(itemId(p.name))&&!unmet(c,city,p.name).length;
        return this.group==='all'||this.group===p.kind;
      });
      scroll.innerHTML=`<div class="chron-results">${result.map(p=>{
        const status=city.buildings.includes(itemId(p.name))?'建設済み':unmet(c,city,p.name).length?'未解禁':'条件達成';
        return btn('pick',p.name,`<b>${p.name}</b><small>${groups[p.kind]} · ${status}</small>`,this.chosen===p.name?'selected':'');
      }).join('')||'候補なし'}</div>`;
      for(const btn of scroll.querySelectorAll('[data-pick]')){
        if(plans.get(btn.dataset.pick)?.kind==='unit')btn.prepend(portrait(itemId(btn.dataset.pick)));
      }
    };
    if(shelf) {
      list();
      root.querySelector('#chron-find').oninput=e=>{this.filter=e.target.value;list();scroll.scrollTop=0;};
      root.querySelector('#chron-kind').onchange=e=>{this.group=e.target.value;list();scroll.scrollTop=0;};
    } else {
      const board=root.querySelector('.chron-grid');
      this.observer.observe(board);
      wireMap(board);
    }
    scroll.scrollTop=old;
    const select=root.querySelector('#chron-site');
    if(select){
      const map=root.querySelector('.chron-land');
      select.onchange=()=>{
        this.site=select.value;
        root.querySelector('#chron-impact').innerHTML = siteImpact(state, city, this.chosen, this.site);
        for(const g of map.querySelectorAll('[data-land]'))g.classList.toggle('chosen',g.dataset.land===this.site);
      };
      map.onclick=e=>{
        const g=e.target.closest('[data-land]');
        if(g){select.value=g.dataset.land;select.onchange();}
      };
    }
    const reserve=root.querySelector('#chron-reserve');
    if(reserve)reserve.form.onsubmit=e=>{
      e.preventDefault();
      act('Study',{track:'reserve',goal:reserve.valueAsNumber},'最低備蓄を設定　'+reserve.value);
    };
    const picker=root.querySelector('#chron-city');
    if(picker)picker.onchange=()=>{this.site=null;this.message='';this.selectCity(picker.value);};
    const act=(type,p,notice)=>{
      const r=this.send(type,p,notice);
      this.message=r.ok?notice:r.reason;
      if(r.ok&&type==='AdvanceChronicle'&&state.unified) this.message='他国が行動中です';
      else if(r.ok&&type==='AdvanceChronicle') {
        const gains=r.events.flatMap(e=>e.type==='DiscoveryCompleted'?[e.name]:e.type==='ItemCompleted'?[allItems[e.itemId].name]:e.type==='ExpeditionDecision'?[e.message]:e.type==='ExpeditionCredited'?['遠征収入を精算']:[]);
        this.message=(r.state.currentTurn-state.currentTurn)+'T経過　'+(gains.join('・')||'研究・生産を継続中');
      }
      root.querySelector('footer small').textContent=this.message;
    };
    root.onclick=e=>{
      const b=e.target.closest('button'); if(!b||b.disabled)return;
      const d=b.dataset,cityId=city.id;
      if(b.type==='submit')return;
      if(d.plan)return act('Study',{track:'plan',goal:d.plan},'前提を一括予約　'+d.plan);
      if(d.goal||d.pause)return act('Study',{track:d.pause||node.track,goal:d.goal??null},d.goal?'目標を設定　'+d.goal:'進捗を保存して一時停止');
      if(d.make)return act('SetCityProduction',{cityId,itemId:d.make,queue:queueForSelection(city,d.make)},'生産開始　'+allItems[d.make].name);
      if(d.purchase)return act('PurchaseCityItem',{cityId,itemId:d.purchase,currency:'gold'},'購入　'+allItems[d.purchase].name);
      if(d.place)return act('StartDistrict',{cityId,itemId:d.place,tileKey:select.value},'着工　'+d.place);
      if(d.advance)return act('AdvanceChronicle',{skipPending:true},'一括進行');
      this.message=''; this.site=null;
      if(d.track) {
        return this.switchTab(state,city,d.track);
      } else {
        this.chosen=d.tech||d.pick;
        if(knowledge.has(this.chosen))this.tab=knowledge.get(this.chosen).track;
      }
      this.render(state,city);
      if(d.track||d.pick)root.querySelector('.chron-grid .selected')?.scrollIntoView({block:'nearest'});
    };
  }
}
