import { developmentOf } from '../core/chronicle.js';
import { specialOrders } from '../systems/realm-actions.js';
import { ports, landmarks, wonders, price, siteAt, buildingPool, patron, diplomacyError, projectError, term, owns, rewardText, siteName } from '../systems/realms.js';
import { RULESET } from '../core/ruleset.js';
import { occupiesMapTile } from '../models/party.js';
import { forecastCity } from '../systems/yield-system.js';
import { distance } from '../systems/frontier.js';

const tabs={port:'自由都市',wonder:'世界遺産',landmark:'自然遺産'};
const actions={envoy:'使節',levy:'徴兵',trade:'交易'};
function el(tag,text='',cls='') {
  const node=document.createElement(tag);
  node.textContent=text;
  node.className=cls;
  return node;
}
function button(name,action,reason) {
  const node=el('button',name);
  node.type='button';
  node.onclick=action;
  node.disabled=!!reason;
  if (reason) node.title=reason;
  return node;
}

export function renderRealms(root,s,player,ui,{issue,focus,canAct}) {
  const k=s.kingdoms[player], {sites,built,projects}=s.realms;
  const redraw=()=>renderRealms(root,s,player,ui,{issue,focus,canAct});
  const locked=canAct ? '' : '自国の手番で利用できます';
  const tab=ui.tab??'port';
  root.replaceChildren();
  const bar=el('div','','realm-tabs');
  for (const [id,title] of Object.entries(tabs)) {
    const btn=button(title,()=>{ui.tab=id;ui.key=null;redraw();root.closest?.('.hud-drawer-body')?.scrollTo(0,0);});
    btn.setAttribute('aria-pressed',String(tab===id));
    bar.append(btn);
  }
  root.append(bar);
  const summary=el('div','','realm-summary');
  summary.append(el('strong','T'+s.currentTurn+'　人心 '+k.stockpiles.popularSupport+'　金 '+k.stockpiles.gold+'　魔力 '+k.stockpiles.mana));
  const atlas=el('a','全54件の一覧を開く ↗','realm-link');
  atlas.href='./realms.html#'+tab; atlas.target='_blank'; atlas.rel='noopener';
  summary.append(atlas);
  root.append(summary);
  const special=(card,source)=>{
    const list=specialOrders(s,player,source);
    if (!list.length) return;
    const box=el('details','','realm-special'), select=el('select');
    select.setAttribute('aria-label','特別行動');
    const go=button('実行',()=>{
      const option=list[Number(select.value)];
      if (option && !option.error) issue('RealmAction',option.payload,option.text);
    });
    const hint=el('small');
    list.sort((a,b)=>Number(!!a.error)-Number(!!b.error));
    list.forEach((o,i)=>{const opt=el('option',o.text);opt.value=String(i);select.append(opt);});
    select.value='0';
    select.onchange=()=>{
      const o=list[Number(select.value)];
      const reason=locked || o.error;
      go.disabled=!!reason;
      hint.textContent=reason || o.text;
    };
    select.onchange();
    box.append(el('summary','特別行動・協定　'+list.filter(o=>!o.error).length+'件可能'),select,hint,go);
    card.append(box);
  };
  const fx=s.realms.effects?.[player];
  if (fx?.guide>=s.currentTurn) summary.append(el('p','抜け道の案内　T'+fx.guide+'まで'));
  if (fx?.horses>=s.currentTurn) summary.append(el('p','軍馬　T'+fx.horses+'までの手番開始時に移動力＋1'));
  if (fx?.debt) summary.append(el('p','借入残高 金'+fx.debt+'　各決算で最大12返済'));
  if (fx?.intel>=s.currentTurn) for (const a of Object.values(s.kingdoms)) if (a.id!==player && a.cityIds.length)
    summary.append(el('small',a.name+'　戦力'+a.derived.militaryPower+'　'+((s.unified?developmentOf(s,a.id).completed:a.research.completedTechnologyIds.map(id=>RULESET.technologies[id].name)).join('・')||'研究なし')));
  for (const [cid,n] of Object.entries(s.realms.unrest??{})) if (k.cityIds.includes(cid))
    summary.append(el('p',s.cities[cid].name+'　独立危険度 '+n+'/5　人心10以上か隣接駐留で解消'));

  const inspect=(card,key)=>card.append(button('地図へ',()=>focus(key)));
  if (tab==='wonder') {
    summary.append(el('p','各遺産は世界に一つ。生産力の半分（切り上げ）で建設し、残りを通常生産に使います。他国に先を越されたら投入した生産力と同額の金を受け取ります。'));
    if (!k.cityIds.includes(ui.city)) ui.city=k.cityIds[0];
    const pick=el('select');
    pick.setAttribute('aria-label','世界遺産の建設都市');
    for (const id of k.cityIds) {
      const option=el('option',s.cities[id].name);
      option.value=id;pick.append(option);
    }
    pick.value=ui.city??'';
    pick.onchange=()=>{ui.city=pick.value;redraw();};
    if (ui.city) summary.append('建設都市　',pick);
    const cityId=ui.city, city=s.cities[cityId];
    const rate=city?Math.ceil(forecastCity(s,city).yieldSummary.production/2):0;
    for (const id of buildingPool(s)) {
      const w=wonders[id];
      const card=el('article','','realm-card wonder'), head=el('div','','realm-head');
      const monument=s.cities[built[id]];
      head.append(el('h3',w.name),el('span',monument?'完成':'生産 '+w.cost));
      card.append(head,el('p',w.bonus??('毎ターン '+rewardText(w.income))));
      if (monument) {
        card.append(el('strong',s.kingdoms[monument.ownerId].name+' ／ '+monument.name+'　'));
        inspect(card,monument.centerHex);
        if (monument.ownerId===player) {
          if (id==='gates') card.append(el('small',fx.gate===s.currentTurn?'転移済み':'自国の都市中心に未行動の部隊を置き、別の都市中心を空けてください。'));
          if (id==='tower') card.append(el('small',fx.strike>s.currentTurn?'再砲撃はT'+fx.strike+'から':'射程内に敵がいると砲撃先を選べます。'));
          special(card,id);
        }
      } else {
        for (const [cid,p] of Object.entries(projects)) if (p.id===id) {
          const bar=el('progress'), c=s.cities[cid];
          bar.max=w.cost;bar.value=p.work;
          card.append(el('small',s.kingdoms[c.ownerId].name+'・'+c.name+'　'+p.work+' / '+w.cost),bar);
        }
        const active=projects[cityId]?.id===id;
        const order={cityId,wonderId:active?'cancel':id};
        const reason=locked || projectError(s,player,order);
        const eta=rate ? '約'+Math.ceil((w.cost-(active?projects[cityId].work:0))/rate)+'ターン' : '生産なし';
        card.append(el('small',[RULESET.technologies[w.tech].name,w.condition,reason?.startsWith('着工条件')?'条件未達':reason||eta].filter(Boolean).join(' ／ ')));
        card.append(button(active?'中止して進捗を破棄':'着工',()=>issue('Wonder',order,active?'建設を中止しました':w.name+'を着工しました'),reason));
      }
      root.append(card);
    }
    return;
  }
  const portsTab=tab==='port';
  summary.append(el('p',portsTab?
    'ボタンの数字は消費する人心です。使節1回で支持＋1。単独首位なら収入を得て、徴兵と交易ができます。同点は中立。使節は各都市に毎ターン1回、交易は5ターンごとです。':
    '部隊で通過すると各国1回の発見報酬。決算時に区域を単独で占める国は遺産ごとに1回の駐留収入を得ます。'));
  if (portsTab) summary.append(el('p','徴兵隊は現地に出現。雇った手番を含めて'+term(s,player)+'ターン行動し、支持が逆転しても契約満了まで従います。次の徴兵まで帰還後2ターン。'));
  const home=s.cities[k.cityIds[0]]?.centerHex;
  const rank=key=>key===ui.key?-1:home?distance(key,home):0;
  const entries=Object.entries(sites).filter(([,t])=>t.kind===tab).sort(([a],[b])=>rank(a)-rank(b));
  if(!entries.length && s.viewer)root.append(el('p',(portsTab?'自由都市':'自然遺産')+'は未発見です。部隊を進めて探索しましょう。'));
  for (const [key,t] of entries) {
    const card=el('article','','realm-card '+tab),head=el('div','','realm-head');
    const label=siteName(t);
    head.append(el('h3',label),el('span',home?'本拠から '+distance(key,home)+'マス':key));
    inspect(head,key);card.append(head);
    if (portsTab) {
      const city=ports[t.id], leader=patron(s,t);
      const votes=Object.entries(t.votes).filter(([id])=>s.kingdoms[id].cityIds.length)
        .sort((a,b)=>b[1]-a[1]).map(([id,n])=>s.kingdoms[id].name+' '+n);
      card.append(el('strong',(leader?s.kingdoms[leader].name:'中立')+' ／ 毎ターン '+rewardText(city.income)));
      card.append(el('small','支持　'+(votes.join('　')||'各国 0')));
      card.append(el('p','徴兵　'+city.units.map(id=>RULESET.items[id].name).join('・')+'　／　交易　'+rewardText(city.trade)));
      if (city.service) card.append(el('p',city.corps+'　'+city.service));
      if (t.id==='republic') card.append(el('small','海上輸送は自国の都市中心にいる未行動の部隊が対象です。'));
      if (t.id==='narca') card.append(el('small','他国の工事が進むと破壊工作を選べます。'));
      if (t.protector && s.kingdoms[t.protector].cityIds.length) card.append(el('small','保護国　'+s.kingdoms[t.protector].name));
      if (t.origin) card.append(el('small','独立した都市です。支持3・人心20で再編入できます。'));
      const contract=Object.values(s.parties).find(p=>p.levy?.tileKey===key);
      if (contract) card.append(el('small',s.kingdoms[contract.ownerId].name+'が徴兵中　'+
        (occupiesMapTile(contract)?'残り'+(contract.levy.until-s.currentTurn)+'ターン':'全滅')+'　T'+contract.levy.until+'帰還'));
      const row=el('div','','realm-actions'), hints=[];
      for (const [action,title] of Object.entries(actions)) {
        const order={tileKey:key,action};
        const reason=locked || diplomacyError(s,player,order);
        if (reason && (!reason.startsWith('支持') || leader===player)) hints.push(reason);
        const msg=action==='trade'?rewardText(city.trade):action==='levy'?'T'+(s.currentTurn+term(s,player)-1)+'まで行動可能':'支持＋1';
        row.append(button(title+' '+price(s,player,action),()=>issue('FreeCity',order,label+'　'+msg),reason));
      }
      card.append(row);
      special(card,key);
      if (hints.length) card.append(el('small',[...new Set(hints)].join(' ／ ')));
    } else {
      const l=landmarks[t.id];
      if (l.effect) card.append(el('p',l.size+'マス　'+l.effect));
      if (t.id==='pit') card.append(el('small','地下通路は区域内で手番を始めた部隊が使えます。'));
      if (t.id==='volcano') card.append(el('small','次の噴火　T'+(Math.ceil(s.currentTurn/6)*6)+'の決算'));
      if (t.id==='tide') card.append(el('small',(s.currentTurn-1)%6<2?'干潮':'満潮　次の干潮 T'+(s.currentTurn+6-(s.currentTurn-1)%6)));
      if (t.steps) card.append(el('small','踏破 '+(t.steps[player]?.length??0)+'/6'));
      if (t.id==='titan') card.append(el('small','覚醒度 '+t.heat+'/3'));
      const occupants=[...new Set(Object.values(s.parties).filter(p=>occupiesMapTile(p) && siteAt(s,p.location)===t).map(p=>s.kingdoms[p.ownerId].name))];
      special(card,key);
      card.append(el('strong',(t.seen.includes(player)?'発見済み':'初回発見')+'　'+rewardText(l.find)));
      card.append(el('p','駐留　'+rewardText(l.income)+(owns(s,'lens',player)?' ×2':'')));
      card.append(el('small',occupants.length?occupants.join('・')+(occupants.length>1?'が競合中・収入なし':'が駐留中'):'駐留部隊なし'));
    }
    root.append(card);
  }
}
