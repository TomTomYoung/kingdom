import { slotLabel } from './inspection.js';
import { active, available as budget, knowledge } from '../core/chronicle.js';
import { forecastCity } from '../systems/yield-system.js';
import { assistDamage, capacity, deploymentTiles, expeditionPayload, floorOf, modes,
  neighbors, occupant, runs, stranded, supplies, supportAction, visible } from '../systems/sorties.js';
import { delegated, needsOrders, proposedAction, skipEffect } from '../systems/expedition-orders.js';
import { portrait } from './unit-art.js';
import { entranceOf, allItems } from '../core/chronicle.js';
import { isActiveUnit } from '../models/party.js';
import { planMarch } from '../systems/movement-system.js';
import { previewPartyRest } from '../systems/party-care.js';
import { validateReinforceParty } from '../systems/party-reorganization.js';
import { expeditionOrders, depths, floorRooms, passages, rooms, expeditionEffect, cargoNames } from '../systems/expedition-data.js';
import { benefits, currentRoom, delivery, duel, entryCost, entryError, floorLimit,
  liquidation, members, rescueFee } from '../systems/expedition.js';
import { cavern, icon } from './expedition-art.js';

const esc = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const nameOf = u=>allItems[u.typeId].name;
const btn = (action,label,cls='',target='',off=false)=>
  `<button type="button" class="${cls}" data-exp="${action}" data-target="${esc(target)}" ${off?'disabled':''}>${label}</button>`;
const goods = item=>item.kind==='relic'?depths[item.floor-1][2]:cargoNames[item.kind];
const funds = r=>[['金貨',r.gold-(r.fee??0)],['科学',r.science],['魔力',r.mana],['文化',r.culture]]
  .map(([key,n])=>`<span>${key} <b>${n>0?'+':''}${n}</b></span>`).join('');
const ambient = '<canvas width="314" height="142" aria-hidden="true"></canvas>';
function roster(state,party) {
  const units=members(state,party);
  return `<div class="exp-units">${units.map(u=>`<div><span data-portrait="${esc(u.typeId)}">${nameOf(u)}</span>
    <b>${u.currentHp}</b><i><em style="width:${100*u.currentHp/u.maxHp}%"></em></i></div>`).join('')}</div>`;
}
function fieldReport(state,party,r,b){
  const team=members(state,party), ready=team.filter(u=>u.currentHp>1&&u.typeId!=='settler');
  const power=Math.floor(6+ready.reduce((n,u)=>n+Math.max(u.meleeStrength,u.rangedStrength,u.magicStrength),0)*.7+b.strike);
  return `<details class="exp-detail"><summary>部隊詳細　戦闘可能 ${ready.length} / ${team.length} 人　通常攻撃 ${ready.length?power:0}</summary>
    <p>士気 ${party.morale}　結束 ${party.cohesion}　別送 ${r.secured.length}/${b.freight}　解除率 ${b.disarm}%</p>
    ${Object.entries(party.formation).map(([slot,id])=>{
      const u=state.units[id];
      return `<p>${slotLabel(slot)}　${nameOf(u)}　HP ${u.currentHp}/${u.maxHp}　${u.typeId==='settler'?'運搬':u.currentHp<2?'戦闘不能':'地上射程 '+u.range}</p>`;
    }).join('')}
    <p>前列左から戦闘員が被害を引き受けます。地下では隣室からの援護が可能です。</p></details>`;
}
function outlook(state,r,b){
  if(r.encounter||r.pending)return '';
  const s=state.chronicle,p=state.parties[r.partyId],k=state.kingdoms[p.ownerId];
  const gain=delivery(r,b,'return'),city=k.cityIds.map(id=>forecastCity(state,state.cities[id]));
  const eta=state.currentTurn+(p.movementRemaining?0:1);
  const studies=[['T','science'],['C','culture']].flatMap(([t,stat])=>{
    const n=active(s,t);
    if(!n||!gain[stat]||eta!==state.currentTurn)return [];
    const expected=budget(k,s,t)+(s.pending[n]??0)+gain[stat]+s.dungeon.receipts.reduce((v,x)=>v+x[stat],0)+city.reduce((v,c)=>v+c.yieldSummary[stat],0);
    return [n+(expected>=knowledge.get(n).cost?' 完成見込み':' 残り'+(knowledge.get(n).cost-expected))];
  });
  return `<small>最短帰還 T${eta}　${studies.join('・')||'帰還したターンの終了時に精算'}</small>`;
}
function support(b) {
  return `<details><summary>兵種・施設の効果　${b.sources.length}件</summary>
    ${b.sources.map(n=>`<p><b>${n}</b>　${expeditionEffect(n)}</p>`).join('')||'<p>部隊と施設に追加の効果はありません。</p>'}</details>`;
}

function entrance(state,party,b) {
  const c=state.chronicle,d=c.dungeon, err=entryError(state,party);
  const options=Array.from({length:floorLimit(c)},(_,i)=>{
    const floor=i+1, cost=entryCost(floor,b);
    return `<option value="${floor}" ${floor===floorLimit(c)?'selected':''}>地下${floor}階　${depths[i][0]}${cost?'　食料−'+cost:''}</option>`;
  });
  if (err) return `<p>${err}</p>`;
  if (!d) return '<p>岩の裂け目から冷たい風が吹いています。</p>'+btn('survey','入口を調査する','primary');
  if(runs(state).length>=capacity(state))return '<p>遠征枠が満員です。入口管理所と地下輸送路で枠を増やせます。</p>';
  return `<select aria-label="出発階" id="exp-depth">${options}</select>${btn('enter','迷宮へ入る','primary')}`;
}
function lobby(state,city,party,b) {
  const c=state.chronicle,d=c.dungeon,k=state.kingdoms[city.ownerId];
  const parties=Object.values(state.parties).filter(p=>p.ownerId===k.id&&p.status==='active'&&!p.deployment&&!p.levy);
  const idle=Object.values(state.units).filter(u=>u.ownerId===k.id&&!u.partyId&&isActiveUnit(u));
  const hasHunt=c.completed.includes('狩猟団'), present=party&&party.location===entranceOf(state);
  const report=state.eventLog.findLast(e=>e.type==='ExpeditionCredited'&&(!state.unified||state.parties[e.partyId]?.ownerId===state.chronicle.ownerId));
  const plan=party&&planMarch(state,party,entranceOf(state));
  const rest=party&&previewPartyRest(state,k.id,party.id);
  const guide=party&&members(state,party).some(u=>nameOf(u)==='洞窟案内人');
  const recruitment=['狩猟団','冒険者街','冒険者ギルド','洞窟案内人'].map((key,i)=>{
    const ok=i===0?hasHunt:i===3?guide:city.buildings.includes(key);
    return btn('plan',(ok?'✓ ':'')+key,ok?'earned':'',key);
  }).join('');
  return `<section class="exp-overview">
    <div class="exp-banner">${ambient}${icon('gate')}<div><small>${state.unified?'自国の迷宮 '+entranceOf(state):'東の霊脈'}　／　${d?'調査済み':'未調査'}</small>
    <h2>${d?'蛍石の迷宮':'風の吹く洞口'}</h2><span>踏破 ${d?.cleared??0} / 10 層　　遺物 ${d?.relics.length??0} / 10</span></div></div>
    ${report?`<div class="exp-report"><b>前回の遠征　${expeditionOrders.get(report.action)}　地下${report.floor}階</b>
    <div class="exp-funds">${funds(report)}</div>
    <small>${report.items.map(goods).map(esc).join('・')||'積荷なし'}${report.fee?'　救助料 '+report.fee+' 金貨を精算済み':''}</small></div>`:''}
    <h3>遠征の準備　<small>${esc(city.name)}の発展図へ</small></h3>
    <div class="exp-steps">${recruitment}</div>
    <p>${!hasHunt?'まず文化の「狩猟団」を習得します。冒険者街にギルドを建て、洞窟案内人を登用しましょう。':
      guide?'案内人が隣の部屋を見通します。食料が2増え、罠の解除率が20ポイント上がります。':
      state.unified?'遠征隊を選び「部隊化」で周囲3マスの案内人を加えます。案内人がいなくても調査できます。':
      '案内人は同じマスの部隊へ補充できます。案内人がいない部隊でも調査できますが、分かれ道の先は見えません。'}</p>
    ${d?`<details><summary>踏破記録と遺物図鑑</summary>${depths.map(([name,,relic],i)=>
      `<p>${d.cleared>i?'✓':'◇'}　地下${i+1}階　${name}　${d.relics.includes(i+1)?relic:'未回収'}</p>`).join('')}</details>`:''}
    ${b?support(b):''}
  </section>
  <section class="exp-orders">
    <h3>遠征隊　<small>${party?party.unitIds.length:0} / 5 人</small></h3>
    ${party?`<select id="exp-party" aria-label="遠征隊">${parties.map((p,i)=>
      `<option value="${esc(p.id)}" ${p===party?'selected':''}>${team(p.id)}　${members(state,p).map(nameOf).join('・')}</option>`).join('')}</select>
    ${roster(state,party)}`:state.unified?'<p>都市で陸上ユニットを生産するか、地上に戻った部隊を選んでください。</p>':'<p>待機兵から部隊を編成してください。</p>'}
    ${idle.map(u=>{
      const here=parties.find(p=>p.location===u.location);
      const can=here&&validateReinforceParty(state,k.id,here.id,[u.id]).ok;
      return btn(here?'add':'form',nameOf(u)+(here?'を'+team(here.id)+'へ補充':'で部隊を編成'),'exp-add',u.id,here&&!can);
    }).join('')}
    ${party?`<p>食料 ${b.food}　積載 ${b.slots}　解除率 ${b.disarm}%</p>
      ${present?entrance(state,party,b):plan?
        btn('march','入口へ進軍　あと'+plan.turns+'ターン','primary','',!hasHunt):
        '<p>'+(party.activationState==='ended'||!party.movementRemaining?'行動済みです。次のターンへ進めます。':'入口への経路が塞がれています。地上で部隊を移動してください。')+'</p>'}
      ${rest.ok?btn('rest','休養を指示　HP +'+rest.amount):''}`:''}

    <small>補充は行動を消費します。進軍は今ターンの移動力の範囲までです。</small>
  </section>`;
}

const points=[[9,50],[28,24],[28,76],[49,15],[49,50],[49,85],[70,24],[90,50],[70,76]];
function chart(state,party,run) {
  const open=neighbors(run.room),known=i=>floorOf(state,run).visited.includes(i);
  const route=[run.room,...run.orders.route];
  const lines=passages.map(([a,z])=>{
    const [x,y]=points[a],[s,t]=points[z];
    const planned=route.some((n,i)=>i>0&&[a,z].includes(n)&&[a,z].includes(route[i-1]));
    return `<path class="${planned?'planned':known(a)&&known(z)?'lit':known(a)||known(z)?'edge':''}" d="M ${x} ${y} L ${s} ${t}"/>`;
  }).join('');
  const nodes=floorRooms(run.floor).map((kind,i)=>{
    const here=i===run.room, seen=known(i), next=open.includes(i);
    const show=visible(state,run,i),mates=runs(state).filter(a=>a.floor===run.floor&&a.room===i&&a!==run);
    const disabled=!next||!!run.encounter||!!run.pending||(!seen&&!run.food)||!party.movementRemaining||!!occupant(state,run,i);
    const label=mates.map(m=>team(m.partyId)).join('・');
    const live=occupant(state,run,i)||floorOf(state,run).enemies[i];
    const [x,y]=points[i], mark=here?'guide':seen&&!live?'tick':show?kind:'fog';
    return `<button type="button" class="exp-room ${live?'danger':''} ${seen?'seen':''} ${here?'here':''} ${next?'next':''}"
      style="left:${x}%;top:${y}%" data-exp="explore" data-target="${i}" ${disabled?'disabled':''}
      aria-label="${here?'現在地':seen?'探索済み':next?'探索':'未到達'}　${show?rooms[kind]:'未調査'} ${i+1}">
      ${icon(mark)}<span>${show?rooms[kind]:'？'}</span>${label?`<em>${esc(label)}</em>`:''}</button>`;
  }).join('');
  return `<div class="exp-map">${ambient}<svg class="exp-paths" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${nodes}</div>`;
}
function incident(state,party,run,b) {
  const foe=run.encounter, c=state.chronicle;
  const spent=party.activationState==='ended', noMove=!party.movementRemaining;
  const flee=btn('flee','緊急撤退　手荷物 '+Math.floor(run.cargo.length/2)+' / '+run.cargo.length+' を搬出','risk','',spent);
  if (foe?.kind==='stranded') {
    const fee=rescueFee(run,b);
    return `<h3>遭難　行動できる隊員がいません</h3>${btn('rescue',`救助要請　${fee}金貨・手荷物${b.rescue?'全て':'半分'}を回収`,'primary','',fee>state.kingdoms[party.ownerId].stockpiles.gold)}
      ${btn('evacuate','人員だけ救出　無料・手荷物を放棄','risk')}`;
  }
  if (foe?.kind==='trap') return `<h3>${icon('trap')} 石床に隠れた仕掛け</h3><p>解除失敗で先頭の戦闘員に${15+4*run.floor}ダメージ。</p>
    ${btn('disarm','仕掛けを解除　'+b.disarm+'%','primary','',noMove)}${btn('avoid','迂回する　食料 −1','','',noMove||!run.food)}${flee}`;
  if (foe) {
    const option=(key,label,guard)=>{
      const {damage,loss}=duel(state,party,run,b,guard);
      return btn(key,`${label}　${damage}ダメージ ／ ${foe.hp<=damage?'撃破':'被害 '+loss+'〜'+(loss+3)}`,guard===foe.heavy?'primary':'','',spent);
    };
    return `<h3>${icon(foe.kind)} ${foe.kind==='keeper'?depths[run.floor-1][1]:'洞窟コウモリ'}</h3>
      <p>HP ${foe.hp} / ${foe.maxHp}　次は${foe.heavy?'強打':'通常攻撃'}</p>
      ${option('attack','攻撃',false)}${option('guard','防御反撃',true)}${flee}`;
  }
  if (run.pending) return `<h3>荷物がいっぱいです</h3><p>${goods(run.pending)}と入れ替える荷物を選んでください。</p>${btn('leave','新しい品を置いていく')}`;
  const f=floorOf(state,run),canGo=run.room===7&&f.cleared&&run.floor<floorLimit(c);
  const canStudy=c.completed.includes('遺物解析')&&[...run.cargo,...run.secured].some(x=>x.kind==='relic');
  return `<h3>${icon(currentRoom(run))} ${rooms[currentRoom(run)]}　${f.visited.length} / 9 室</h3>
    <p>${!run.food?'食料切れです。積荷を持って帰還しましょう。':
      run.room===7&&f.cleared?canGo?'下層への階段が開きました。':run.floor===10?'全十層を踏破しました。':'この階を踏破しました。第'+(run.floor+1)+'世代の知識で次の階が開きます。':
      '隣室へ移動1。未調査の部屋は食料も1消費。帰還には移動1を残します。'}</p>
    ${canGo?btn('descend','地下'+(run.floor+1)+'階へ　食料 −1','','',noMove||run.food<2):''}
    ${b.camp&&!run.camped?btn('camp','野営で全員を回復　+'+(35+b.healing),'','',noMove):''}
    ${btn('return',canStudy?'帰還して遺物を展示':'帰還して全て搬出','primary','',noMove)}
    ${canStudy?btn('analyze','解析して帰還　科学 +'+delivery(run,b,'analyze').science,'','',noMove):''}`;
}
function expedition(state,party,b,run) {
  const cargo=[...run.cargo,...run.secured], event=state.eventLog.findLast(e=>e.runId===run.id&&e.turn===state.currentTurn)??{};
  const lastHit=event.type==='ExpeditionHit'?nameOf(state.units[event.unitId])+'　HP −'+event.loss:'';
  const result=lastHit || (event.type==='ExpeditionLoot'?goods(event)+(event.full?' を発見':' を入手'):
    event.type==='TrapBypassed'?'仕掛けを迂回しました':event.type==='RoomExplored'&&event.kind==='well'?'泉で全員のHPを回復':
    run.encounter?.kind==='stranded'?'戦闘員が全員動けません。救助方法を選んでください。':
    run.encounter?.kind==='trap'?'床石の隙間で歯車が回っています。':run.encounter?'先頭の戦闘員が敵の攻撃を受けます。':
    !run.food?'食料を使い切りました。':run.pending?'新しい品を積み込む余裕がありません。':'');
  return `<section class="exp-overview">
    <div class="exp-heading"><h2>地下${run.floor}階　${depths[run.floor-1][0]}</h2><b>食料 ${run.food}　荷物 ${run.cargo.length}/${b.slots}</b></div>
    ${chart(state,party,run)}
    <div class="exp-log" role="status">${esc(run.notice||result||'調査済みの部屋は食料不要。番号は一緒に探索する隊です。')}</div>
    ${roster(state,party)}${fieldReport(state,party,run,b)}
  </section>
  <section class="exp-orders">
    ${coordination(state,party,run)}
    ${incident(state,party,run,b)}
    ${outlook(state,run,b)}${strategy(state,party,run)}
    <div class="exp-bag"><h3>積荷　<small>全て持ち帰った場合</small></h3>
    <div class="exp-funds">${funds(liquidation(cargo,b))}</div>
    ${cargo.map((item,i)=>{
      const secured=i>=run.cargo.length;
      return `<div class="exp-loot">${icon(item.kind)} ${goods(item)}
       ${secured?'<small>別送済</small>':(run.pending?btn('replace','交換','',i):'')+
       (!run.encounter&&run.secured.length<b.freight?btn('ship','別送','',i):'')}</div>`;
    }).join('')||'<p>まだ何も拾っていません。</p>'}
    </div>${support(b)}
  </section>`;
}

const team=id=>'第'+esc(id.split('-').at(-1))+'隊';
const roomName=(state,r,i)=>visible(state,r,i)?rooms[floorRooms(r.floor)[i]]:'未調査';
function coordination(state,p,r){
  const hold=stranded(r)||r.pending||r.encounter?.kind==='trap'?btn('hold',r.held?'保留を解除':'この件を保留して他隊を進める'):'';
  if(stranded(r))return hold;
  const action=p.activationState==='ready';
  const help=runs(state).map(other=>{
    const what=supportAction(state,r,other);
    if(!what)return '';
    const label=what==='assist'?'を援護　追加 '+assistDamage(state,r,other)+'ダメージ':'を救出　食料 −2・全品回収';
    return btn(what,team(other.partyId)+label,'primary',other.id,!action);
  }).join('');
  const status=action?'移動 '+p.movementRemaining+' / '+p.movementMaximum+'　攻撃 '+p.attacksRemaining:
    '行動終了　次の手番で回復';
  return `<div class="exp-ready">${team(p.id)}　${status}</div>${help}${hold}`;
}
function strategy(state,p,r){
  if(stranded(r))return '';
  const o=r.orders, choices=runs(state).filter(a=>a!==r);
  const option=(key,value,selected)=>`<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(value)}</option>`;
  const select=(key,map)=>Object.entries(map).map(([k,v])=>option(k,v,o[key])).join('');
  const next=delegated(state,r)&&proposedAction(state,r);
  const summary=Array.isArray(next)?expeditionOrders.get(next[0])+(next[0]==='explore'?'・'+roomName(state,r,next[1]):''):next||'';
  return `<details class="exp-plan"><summary>作戦　${modes[o.mode]}${r.paused===state.currentTurn&&o.mode!=='manual'?'（今手番は手動）':''}　変更 ▾</summary>
    <form id="exp-settings">
    <label>目的<select name="mode">${select('mode',modes)}</select></label>
    <div class="exp-route" hidden><b></b><div></div></div>
    <div class="exp-partner" hidden>
      <label>援護先<select name="partner">${choices.map(a=>option(a.id,team(a.partyId)+' 地下'+a.floor+'階',o.partner)).join('')}</select></label>
      <label>食料2で他隊救出を許可<input type="checkbox" name="rescue" ${o.rescue?'checked':''}></label>
    </div>
    <label>行動順（1が先）<select name="priority">${[1,2,3,4].map(i=>option(i,i,o.priority)).join('')}</select></label>
    <label>帰還する残りHP（％以下）<input type="number" min="0" max="100" name="hp" value="${o.hp}" required></label>
    <label>帰還する残り食料（以下）<input type="number" min="0" max="20" name="food" value="${o.food}" required></label>
    <label>自動別送<select name="ship">${select('ship',{'':'なし',...cargoNames})}</select></label>
    <small>委任隊はターン終了時に行動します。手動操作した隊は今手番だけ委任を中断。安全な部屋で満載になったら帰還します。</small>
    <button class="primary" type="submit">作戦を確定</button></form></details>
    ${summary?`<small>次の指示　${esc(summary)}</small>`:''}
    ${state.chronicle.dungeon.lastOrders[p.id]&&o.mode==='manual'?btn('reuse','前回の作戦を再使用　'+modes[state.chronicle.dungeon.lastOrders[p.id].mode]):''}
    ${!delegated(state,r)&&o.mode!=='manual'?btn('resume','委任を再開'):''}
    ${!r.encounter&&!r.pending&&p.activationState==='ready'?btn('wait','この隊だけ待機'):''}`;
}
function dispatches(state,d){
  if(!d)return '';
  const tiles=d.queue.map(q=>{
    const options=deploymentTiles(state,q);
    return `<div class="exp-queue">${team(q.partyId)}　${q.turn===state.currentTurn?'精算時に入口へ復帰予定':
      options.length?'復帰先を選択（手番を消費）':'入口の空きを待っています'}
      ${options.map(key=>btn('deploy',key===entranceOf(state)?'入口':key,'',key)).join('')}</div>`.replaceAll('data-exp="deploy"','data-exp="deploy" data-id="'+esc(q.partyId)+'"');
  }).join('');
  const history=state.eventLog.filter(e=>e.type==='ExpeditionCredited'&&(!state.unified||state.parties[e.partyId]?.ownerId===state.chronicle.ownerId)).slice(-4).reverse();
  const reports=[...d.receipts,...history].map(e=>`<div class="exp-report"><b>${team(e.partyId)}　${e.turn?'T'+e.turn+' 精算済み':'今手番の終了時に精算'}　${expeditionOrders.get(e.action)}</b>
    <div class="exp-funds">${funds(e)}</div><small>${e.items.map(goods).join('・')||'積荷なし'}</small></div>`).join('');
  return tiles+(reports?`<details><summary>搬出記録　精算待ち ${d.receipts.length}件</summary>${reports}</details>`:'');
}
function fleet(state,run){
  const rank=r=>stranded(r)?0:r.encounter||r.pending?1:needsOrders(state,r)?2:3;
  return runs(state).sort((a,b)=>rank(a)-rank(b)||a.id-b.id).map(r=>{
    const p=state.parties[r.partyId],status=r.held?'保留中':stranded(r)?'遭難':r.pending?'満載':r.encounter?.heavy?'強打予告':r.encounter?'遭遇':
      r.notice?'要確認':delegated(state,r)?modes[r.orders.mode]:p.activationState==='ended'?'行動済み':'手動';
    const front=members(state,p).find(u=>u.typeId!=='settler'&&u.currentHp>1);
    const detail='HP'+(front?.currentHp??'－')+' 食'+r.food+' 荷'+r.cargo.length+'/'+r.kit.slots+' 移'+p.movementRemaining+' 攻'+p.attacksRemaining;
    return btn('focus',`<b>${team(p.id)}・地下${r.floor}階　${status}</b><small>${detail}</small>`,run===r?'selected':'',p.id);
  }).join('');
}
function editPlan(root,state,r,submit){
  const form=root.querySelector('#exp-settings');
  if(!form)return;
  const el=form.elements,box=form.querySelector('.exp-route'),route=r.orders.route.slice();
  const show=()=>{
    box.hidden=el.mode.value!=='route';
    form.querySelector('.exp-partner').hidden=el.mode.value!=='support';
    const end=route.at(-1)??r.room;
    box.querySelector('b').textContent=['現在地',...route.map(i=>roomName(state,r,i)+' '+(i+1))].join(' → ');
    box.querySelector('div').innerHTML=neighbors(end).map(i=>btn('append',roomName(state,r,i)+' '+(i+1),'',i,route.length>=32)).join('')+btn('undo','一歩戻す','','',!route.length);
  };
  show();el.mode.onchange=show;
  box.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    e.stopPropagation();
    if(b.dataset.exp==='append')route.push(Number(b.dataset.target));else route.pop();
    show();
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const mode=el.mode.value;
    submit({mode,route:mode==='route'?route:[],partner:mode==='support'?Number(el.partner.value):0,
      priority:Number(el.priority.value),hp:el.hp.valueAsNumber,food:el.food.valueAsNumber,rescue:el.rescue.checked,ship:el.ship.value});
  };
}
export function renderExpedition(panel,state,city,tabs) {
  const root=panel.root,d=state.chronicle.dungeon,all=runs(state);
  const available=Object.values(state.parties).filter(p=>p.ownerId===city.ownerId&&p.status==='active'&&!p.deployment&&!p.levy);
  const run=panel.party==='lobby'?null:d?.runs[panel.party]??(available.some(p=>p.id===panel.party)?null:all[0]);
  const party=run?state.parties[run.partyId]:available.find(p=>p.id===panel.party)??available[0];
  const b=run?supplies(state,run):party&&benefits(state,party);
  const guards=all.filter(r=>skipEffect(state,r)==='防御反撃'&&!delegated(state,r)).length;
  const lamp=all.filter(r=>needsOrders(state,r)).length;
  root.innerHTML=`<div class="chron exp" style="--hue:#f5ca83">
    <div class="chron-tabs">${tabs}</div>
    <div class="exp-fleet" data-count="${all.length}">${btn('focus','出発準備　'+all.length+'/'+capacity(state)+(d?.queue.length?' ・復帰待ち '+d.queue.length:''),!run?'selected staging':'staging','lobby')}${fleet(state,run)}</div>
    <div class="exp-body">${run?expedition(state,party,b,run):lobby(state,city,party,b)}</div>
    <div class="exp-footer">
    <div class="exp-note" role="status">${esc(panel.message||'都市・研究と同じ手番です。未指示の隊は保留します。')}</div>
    <div class="exp-progress"><b>T${state.currentTurn}　要指示 ${lamp}</b>
    ${state.unified?'':btn('advance','次の報告まで') }${btn('turn',guards?'防御反撃 '+guards+'隊・1T進む':'保留して1T進む','primary')}</div>
    </div></div>`;
  root.querySelector(run?'.exp-overview':'.exp-orders').insertAdjacentHTML(run?'beforeend':'afterbegin',dispatches(state,d));
  cavern(root.querySelector('canvas'),run?.floor??1);
  for(const label of root.querySelectorAll('[data-portrait]'))label.prepend(portrait(label.dataset.portrait));
  const fleetBar=root.querySelector('.exp-fleet'),selected=fleetBar.querySelector('.selected');
  if(selected)fleetBar.scrollLeft=selected.offsetLeft-fleetBar.offsetLeft-8;
  const picker=root.querySelector('#exp-party');
  const render=()=>panel.render(state,city);
  if(picker)picker.onchange=()=>{panel.party=picker.value;panel.message='';render();};
  const send=(type,payload,msg)=>{
    panel.message=msg;
    const result=panel.send(type,payload,msg);
    if(!result.ok)panel.message=result.reason;
    else if(type==='AdvanceChronicle'&&state.unified)panel.message='他国が行動中です';
    else if(type==='AdvanceChronicle'){
      const items=result.events.flatMap(e=>e.type==='ItemCompleted'?[allItems[e.itemId].name+'完成']:e.type==='DiscoveryCompleted'?[e.name+'習得']:
        e.type==='ExpeditionDecision'?[team(e.partyId)+' '+e.message]:e.type==='ExpeditionCredited'?[team(e.partyId)+' 搬出済み']:[]);
      panel.message=(result.state.currentTurn-state.currentTurn)+'T経過　'+(items.join('・')||'首都と各隊の行動を精算しました');
    }
    root.querySelector('.exp-note').textContent=panel.message;
  };
  const order=(id,action,target)=>{
    panel.party=id;
    send('Expedition',expeditionPayload(state,id,action,target),expeditionOrders.get(action));
  };
  if(run)editPlan(root,state,run,o=>order(party.id,'orders',o));
  root.onclick=e=>{
    const button=e.target.closest('button');
    if(!button||button.disabled||button.type==='submit')return;
    const {exp:action,target,track}=button.dataset,partyId=party?.id;
    if(track)return panel.switchTab(state,city,track);
    if(action==='focus'){panel.message='';panel.party=target;return render()}
    if(action==='plan'){
      panel.tab=target==='狩猟団'?'C':'list';
      panel.chosen=target;panel.filter='';panel.group='all';panel.message='';panel.site=null;return render();
    }
    if(action==='reuse')return order(partyId,'orders',d.lastOrders[partyId]);
    if(action==='deploy')return order(button.dataset.id,'deploy',target);
    if(action==='advance')return send('AdvanceChronicle',{skipPending:true},'一括進行');
    if(action==='turn')return send('AdvanceChronicle',{skipPending:true,turns:1},'1ターン経過');
    if(action==='rest')return send('RestParty',{partyId},'次のターンに回復します');
    if(action==='march')return send('MoveParty',{partyId,path:planMarch(state,party,entranceOf(state)).prefix},'入口へ進軍しました');
    if(action==='add'||action==='form'){
      const location=state.units[target].location, unitIds=[target];
      if(action==='form'){
        panel.party='party-'+state.nextIds.party;
        return send('CreateParty',{unitIds,location},'部隊を編成しました');
      }
      panel.party=available.find(p=>p.location===location).id;
      return send('ReinforceParty',{partyId:panel.party,unitIds},'補充完了。次のターンに移動できます');
    }
    if(action==='evacuate'&&run.cargo.length&&!confirm('手荷物をすべて放棄して人員だけを救出しますか？'))return;
    if(action)order(partyId,action,action==='enter'?Number(root.querySelector('#exp-depth').value):Number(target));
  };
}
