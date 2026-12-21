import { ports, landmarks, wonders, prices, patron, diplomacyError, projectError, term, owns, rewardText, siteName } from '../systems/realms.js';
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
  root.append(summary);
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
    for (const [id,w] of Object.entries(wonders)) {
      const card=el('article','','realm-card wonder'), head=el('div','','realm-head');
      const monument=s.cities[built[id]];
      head.append(el('h3',w.name),el('span',monument?'完成':'生産 '+w.cost));
      card.append(head,el('p',w.bonus??('毎ターン '+rewardText(w.income))));
      if (monument) {
        card.append(el('strong',s.kingdoms[monument.ownerId].name+' ／ '+monument.name+'　'));
        inspect(card,monument.centerHex);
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
        card.append(el('small',RULESET.technologies[w.tech].name+' ／ '+(reason||eta)));
        card.append(button(active?'中止して進捗を破棄':'着工',()=>issue('Wonder',order,active?'建設を中止しました':w.name+'を着工しました'),reason));
      }
      root.append(card);
    }
    return;
  }
  const portsTab=tab==='port';
  summary.append(el('p',portsTab?
    'ボタンの数字は消費する人心です。使節1回で支持＋1。単独首位なら収入を得て、徴兵と交易ができます。同点は中立。使節は各都市に毎ターン1回、交易は5ターンごとです。':
    '部隊で通過すると各国1回の発見報酬。ターンの終わりにそのマスにいる国は駐留収入も得ます。'));
  if (portsTab) summary.append(el('p','徴兵隊は現地に出現。雇った手番を含めて'+term(s,player)+'ターン行動し、支持が逆転しても契約満了まで従います。次の徴兵まで帰還後2ターン。'));
  const home=s.cities[k.cityIds[0]]?.centerHex;
  const rank=key=>key===ui.key?-1:home?distance(key,home):0;
  const entries=Object.entries(sites).filter(([,t])=>t.kind===tab).sort(([a],[b])=>rank(a)-rank(b));
  for (const [key,t] of entries) {
    const card=el('article','','realm-card '+tab),head=el('div','','realm-head');
    const label=siteName(t), here=Object.values(s.parties).find(p=>occupiesMapTile(p)&&p.location===key);
    head.append(el('h3',label),el('span',home?'本拠から '+distance(key,home)+'マス':key));
    inspect(head,key);card.append(head);
    if (portsTab) {
      const city=ports[t.id], leader=patron(s,t);
      const votes=Object.entries(t.votes).filter(([id])=>s.kingdoms[id].cityIds.length)
        .sort((a,b)=>b[1]-a[1]).map(([id,n])=>s.kingdoms[id].name+' '+n);
      card.append(el('strong',(leader?s.kingdoms[leader].name:'中立')+' ／ 毎ターン '+rewardText(city.income)));
      card.append(el('small','支持　'+(votes.join('　')||'各国 0')));
      card.append(el('p','徴兵　'+city.units.map(id=>RULESET.items[id].name).join('・')+'　／　交易　'+rewardText(city.trade)));
      const contract=Object.values(s.parties).find(p=>p.levy?.tileKey===key);
      if (contract) card.append(el('small',s.kingdoms[contract.ownerId].name+'が徴兵中　'+
        (occupiesMapTile(contract)?'残り'+(contract.levy.until-s.currentTurn)+'ターン':'全滅')+'　T'+contract.levy.until+'帰還'));
      const row=el('div','','realm-actions'), hints=[];
      for (const [action,title] of Object.entries(actions)) {
        const order={tileKey:key,action};
        const reason=locked || diplomacyError(s,player,order);
        if (reason && (!reason.startsWith('支持') || leader===player)) hints.push(reason);
        const msg=action==='trade'?rewardText(city.trade):action==='levy'?'T'+(s.currentTurn+term(s,player)-1)+'まで行動可能':'支持＋1';
        row.append(button(title+' '+prices[action],()=>issue('FreeCity',order,label+'　'+msg),reason));
      }
      card.append(row);
      if (hints.length) card.append(el('small',[...new Set(hints)].join(' ／ ')));
    } else {
      const l=landmarks[t.id];
      card.append(el('strong',(t.seen.includes(player)?'発見済み':'初回発見')+'　'+rewardText(l.find)));
      card.append(el('p','駐留　'+rewardText(l.income)+(owns(s,'lens',player)?' ×2':'')));
      card.append(el('small',here?s.kingdoms[here.ownerId].name+'が駐留中':'駐留部隊なし'));
    }
    root.append(card);
  }
}
