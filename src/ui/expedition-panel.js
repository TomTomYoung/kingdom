import { portrait } from './unit-art.js';
import { ruin, allItems } from '../core/chronicle.js';
import { isActiveUnit } from '../models/party.js';
import { planMarch } from '../systems/movement-system.js';
import { previewPartyRest } from '../systems/party-care.js';
import { validateReinforceParty } from '../systems/party-reorganization.js';
import { expeditionOrders, depths, floorRooms, passages, rooms, expeditionEffect, cargoNames } from '../systems/expedition-data.js';
import { benefits, currentRoom, delivery, duel, entryCost, entryError, floorLimit, frontier,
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
  return `<select aria-label="出発階" id="exp-depth">${options}</select>${btn('enter','迷宮へ入る','primary')}`;
}
function lobby(state,city,party,b) {
  const c=state.chronicle,d=c.dungeon,k=state.kingdoms[city.ownerId];
  const parties=Object.values(state.parties).filter(p=>p.ownerId===k.id&&p.status==='active');
  const idle=Object.values(state.units).filter(u=>u.ownerId===k.id&&!u.partyId&&isActiveUnit(u));
  const hasHunt=c.completed.includes('狩猟団'), present=party&&party.location===ruin;
  const report=state.eventLog.findLast(e=>e.type==='ExpeditionReturned');
  const plan=party&&planMarch(state,party,ruin);
  const rest=party&&previewPartyRest(state,k.id,party.id);
  const guide=party&&members(state,party).some(u=>nameOf(u)==='洞窟案内人');
  const recruitment=['狩猟団','冒険者街','冒険者ギルド','洞窟案内人'].map((key,i)=>{
    const ok=i===0?hasHunt:i===3?guide:city.buildings.includes(key);
    return btn('plan',(ok?'✓ ':'')+key,ok?'earned':'',key);
  }).join('');
  return `<section class="exp-overview">
    <div class="exp-banner">${ambient}${icon('gate')}<div><small>東の霊脈　／　${d?'調査済み':'未調査'}</small>
    <h2>${d?'蛍石の迷宮':'風の吹く洞口'}</h2><span>踏破 ${d?.cleared??0} / 10 層　　遺物 ${d?.relics.length??0} / 10</span></div></div>
    ${report?`<div class="exp-report"><b>前回の遠征　${expeditionOrders.get(report.action)}　地下${report.floor}階</b>
    <div class="exp-funds">${funds(report)}</div>
    <small>${report.items.map(goods).map(esc).join('・')||'積荷なし'}${report.fee?'　救助料 '+report.fee+' 金貨を精算済み':''}</small></div>`:''}
    <h3>遠征の準備　<small>${esc(city.name)}の発展図へ</small></h3>
    <div class="exp-steps">${recruitment}</div>
    <p>${!hasHunt?'まず文化の「狩猟団」を習得します。冒険者街にギルドを建て、洞窟案内人を登用しましょう。':
      guide?'案内人が隣の部屋を見通します。食料が2増え、罠の解除率が20ポイント上がります。':
      '案内人は同じマスの部隊へ補充できます。案内人がいない部隊でも調査できますが、分かれ道の先は見えません。'}</p>
    ${d?`<details><summary>踏破記録と遺物図鑑</summary>${depths.map(([name,,relic],i)=>
      `<p>${d.cleared>i?'✓':'◇'}　地下${i+1}階　${name}　${d.relics.includes(i+1)?relic:'未回収'}</p>`).join('')}</details>`:''}
    ${b?support(b):''}
  </section>
  <section class="exp-orders">
    <h3>遠征隊　<small>${party?party.unitIds.length:0} / 5 人</small></h3>
    ${party?`<select id="exp-party" aria-label="遠征隊">${parties.map((p,i)=>
      `<option value="${esc(p.id)}" ${p===party?'selected':''}>第${i+1}隊　${members(state,p).map(nameOf).join('・')}</option>`).join('')}</select>
    ${roster(state,party)}`:'<p>待機兵から部隊を編成してください。</p>'}
    ${idle.map(u=>{
      const here=parties.find(p=>p.location===u.location);
      const can=here&&validateReinforceParty(state,k.id,here.id,[u.id]).ok;
      return btn(here?'add':'form',nameOf(u)+(here?'を第'+(parties.indexOf(here)+1)+'隊へ補充':'で部隊を編成'),'exp-add',u.id,here&&!can);
    }).join('')}
    ${party?`<p>食料 ${b.food}　積載 ${b.slots}　解除率 ${b.disarm}%</p>
      ${present?entrance(state,party,b):plan?
        btn('march','入口へ進軍　あと'+plan.turns+'ターン','primary','',!hasHunt):
        '<p>'+(party.activationState==='ended'||!party.movementRemaining?'行動済みです。次のターンへ進めます。':'入口への経路が塞がれています。地上で部隊を移動してください。')+'</p>'}
      ${rest.ok?btn('rest','休養を指示　HP +'+rest.amount):''}`:''}
    ${btn('turn','未行動を保留して1ターン進む','exp-turn')}
    <small>補充は行動を消費します。進軍は今ターンの移動力の範囲までです。</small>
  </section>`;
}

const points=[[9,50],[28,24],[28,76],[49,15],[49,50],[49,85],[70,24],[90,50],[70,76]];
function chart(run,b) {
  const open=frontier(run), known=i=>run.visited.includes(i);
  const lines=passages.map(([a,z])=>{
    const [x,y]=points[a],[s,t]=points[z];
    return `<path class="${known(a)&&known(z)?'lit':known(a)||known(z)?'edge':''}" d="M ${x} ${y} L ${s} ${t}"/>`;
  }).join('');
  const nodes=floorRooms(run.floor).map((kind,i)=>{
    const here=i===run.room, seen=known(i), next=open.includes(i);
    const show=seen || b.sight===2 || (next&&b.sight===1);
    const disabled=!next||!!run.encounter||!!run.pending||!run.food;
    const [x,y]=points[i], mark=here?'guide':seen?'tick':show?kind:'fog';
    return `<button type="button" class="exp-room ${seen?'seen':''} ${here?'here':''} ${next?'next':''}"
      style="left:${x}%;top:${y}%" data-exp="explore" data-target="${i}" ${disabled?'disabled':''}
      aria-label="${here?'現在地':seen?'探索済み':next?'探索':'未到達'}　${show?rooms[kind]:'未調査'} ${i+1}">
      ${icon(mark)}<span>${show?rooms[kind]:'？'}</span></button>`;
  }).join('');
  return `<div class="exp-map">${ambient}<svg class="exp-paths" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${nodes}</div>`;
}
function incident(state,party,run,b) {
  const foe=run.encounter, c=state.chronicle;
  const flee=btn('flee','緊急撤退　手荷物の半分を搬出','risk');
  if (foe?.kind==='stranded') {
    const fee=rescueFee(run,b);
    return `<h3>遭難　行動できる隊員がいません</h3>${btn('rescue',`救助要請　${fee}金貨・手荷物${b.rescue?'全て':'半分'}を回収`,'primary','',fee>state.kingdoms[party.ownerId].stockpiles.gold)}
      ${btn('evacuate','人員だけ救出　無料・手荷物を放棄','risk')}`;
  }
  if (foe?.kind==='trap') return `<h3>${icon('trap')} 石床に隠れた仕掛け</h3><p>解除失敗で先頭の戦闘員に${15+4*run.floor}ダメージ。</p>
    ${btn('disarm','仕掛けを解除　'+b.disarm+'%','primary')}${btn('avoid','迂回する　食料 −1','','',!run.food)}${flee}`;
  if (foe) {
    const option=(key,label,guard)=>{
      const {damage,loss}=duel(state,party,run,b,guard);
      return btn(key,`${label}　${damage}ダメージ ／ ${foe.hp<=damage?'撃破':'被害 '+loss+'〜'+(loss+3)}`,guard===foe.heavy?'primary':'');
    };
    return `<h3>${icon(foe.kind)} ${foe.kind==='keeper'?depths[run.floor-1][1]:'洞窟コウモリ'}</h3>
      <p>HP ${foe.hp} / ${foe.maxHp}　次は${foe.heavy?'強打':'通常攻撃'}</p>
      ${option('attack','攻撃',false)}${option('guard','防御反撃',true)}${flee}`;
  }
  if (run.pending) return `<h3>荷物がいっぱいです</h3><p>${goods(run.pending)}と入れ替える荷物を選んでください。</p>${btn('leave','新しい品を置いていく')}`;
  const canGo=run.visited.includes(7)&&run.floor<floorLimit(c);
  const canStudy=c.completed.includes('遺物解析')&&[...run.cargo,...run.secured].some(x=>x.kind==='relic');
  return `<h3>${icon(currentRoom(run))} ${rooms[currentRoom(run)]}　${run.visited.length} / 9 室</h3>
    <p>${!run.food?'食料切れです。積荷を持って帰還しましょう。':
      run.visited.includes(7)?canGo?'下層への階段が開きました。':run.floor===10?'全十層を踏破しました。':'この階を踏破しました。第'+(run.floor+1)+'世代の知識で次の階が開きます。':
      '金色の部屋を選ぶと食料を1使います。奥の守護者を倒すと踏破です。'}</p>
    ${canGo?btn('descend','地下'+(run.floor+1)+'階へ　食料 −1','','',run.food<2):''}
    ${b.camp&&!run.camped?btn('camp','野営で全員を回復　+'+(35+b.healing)):''}
    ${btn('return',canStudy?'帰還して遺物を展示':'帰還して全て搬出','primary')}
    ${canStudy?btn('analyze','解析して帰還　科学 +'+delivery(run,b,'analyze').science):''}`;
}
function expedition(state,party,b,run) {
  const cargo=[...run.cargo,...run.secured], event=state.eventLog.at(-1);
  const lastHit=event.type==='ExpeditionHit'?nameOf(state.units[event.unitId])+'　HP −'+event.loss:'';
  const result=lastHit || (event.type==='ExpeditionLoot'?goods(event)+(event.full?' を発見':' を入手'):
    event.type==='TrapBypassed'?'仕掛けを迂回しました':event.type==='RoomExplored'&&event.kind==='well'?'泉で全員のHPを回復':
    run.encounter?.kind==='stranded'?'戦闘員が全員動けません。救助方法を選んでください。':
    run.encounter?.kind==='trap'?'床石の隙間で歯車が回っています。':run.encounter?'先頭の戦闘員が敵の攻撃を受けます。':
    !run.food?'食料を使い切りました。':run.pending?'新しい品を積み込む余裕がありません。':'');
  return `<section class="exp-overview">
    <div class="exp-heading"><h2>地下${run.floor}階　${depths[run.floor-1][0]}</h2><b>食料 ${run.food}　荷物 ${run.cargo.length}/${b.slots}</b></div>
    ${chart(run,b)}
    <div class="exp-log" role="status">${esc(result||'灯りの届く先を調べましょう。探索済みの道は自由に通れます。')}</div>
    ${roster(state,party)}
  </section>
  <section class="exp-orders">
    ${incident(state,party,run,b)}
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

export function renderExpedition(panel,state,city,tabs) {
  const root=panel.root, c=state.chronicle, run=c.dungeon?.run;
  const available=Object.values(state.parties).filter(p=>p.ownerId===city.ownerId&&p.status==='active');
  const party=available.find(p=>p.id===(run?.partyId??panel.party))??available[0];
  const b=party&&benefits(state,party);
  root.innerHTML=`<div class="chron exp" style="--hue:#f5ca83">
    <div class="chron-tabs">${tabs}</div>
    <div class="exp-body">${run?expedition(state,party,b,run):lobby(state,city,party,b)}</div>
    <div class="exp-note" role="status">${run?'遠征中は地上の時間が止まります。メニューで途中保存できます。':esc(panel.message||'洞口は首都から東へ2マス。遠征隊を選んでください。')}</div>
  </div>`;
  cavern(root.querySelector('canvas'),run?.floor??1);
  for(const label of root.querySelectorAll('[data-portrait]'))label.prepend(portrait(label.dataset.portrait));
  if (run) root.querySelectorAll('[data-track]').forEach(el=>{el.disabled=el.dataset.track!=='expedition';});
  const picker=root.querySelector('#exp-party');
  const render=()=>panel.render(state,city);
  if (picker) picker.onchange=()=>{panel.party=picker.value;panel.message='';render();};
  const send=(type,payload,msg)=>{
    panel.message=msg;
    const result=panel.send(type,payload,msg);
    if (!result.ok) root.querySelector('.exp-note').textContent=panel.message=result.reason;
  };
  root.onclick=e=>{
    const button=e.target.closest('button');
    if (!button||button.disabled) return;
    const {exp:action,target,track}=button.dataset,partyId=party?.id;
    if (track) {
      if (!run && track!=='expedition') panel.switchTab(state,city,track);
      return;
    }
    if (action==='plan') {
      panel.tab=target==='狩猟団'?'C':'list';
      panel.chosen=target; panel.filter='';panel.group='all';panel.message='';panel.site=null;
      return render();
    }
    if (action==='turn') return send('AdvanceChronicle',{skipPending:true,turns:1},'1ターン経過');
    if (action==='rest') return send('RestParty',{partyId},'次のターンに回復します');
    if (action==='march') return send('MoveParty',{partyId,path:planMarch(state,party,ruin).prefix},'入口へ進軍しました');
    if (action==='add'||action==='form') {
      const location=state.units[target].location, unitIds=[target];
      if (action==='form') {
        panel.party='party-'+state.nextIds.party;
        return send('CreateParty',{unitIds,location},'部隊を編成しました');
      }
      panel.party=available.find(p=>p.location===location).id;
      return send('ReinforceParty',{partyId:panel.party,unitIds},'補充完了。次のターンに移動できます');
    }
    const payload={action,partyId};
    if (action==='enter') payload.target=Number(root.querySelector('#exp-depth').value);
    else if (target!=='') payload.target=Number(target);
    panel.party=partyId;
    send('Expedition',payload,action==='survey'?'蛍石の迷宮を発見しました':expeditionOrders.get(action));
  };
}
