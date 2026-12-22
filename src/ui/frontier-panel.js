import { items, vault } from '../systems/items.js';
import { eras } from '../core/chronicle.js';
import { occupiesMapTile } from '../models/party.js';
import { frontierTarget, passage, gateText, distance, stages, stageHp, resistance, soldiers } from '../systems/frontier.js';
import { forecastAssault, wardCost } from '../systems/frontier-combat.js';
import { planMarch } from '../systems/movement-system.js';

function node(tag,text,cls) {
  const el=document.createElement(tag);
  if (text!=null) el.textContent=text;
  if (cls) el.className=cls;
  return el;
}
function button(text,fn,cls) {
  const el=node('button',text,cls);
  el.type='button'; el.onclick=fn;
  return el;
}
const position=key=>'('+key.split(',').slice(0,2).join(', ')+')';
const partyName=p=>'第'+p.id.split('-').at(-1)+'隊';

export function describeFrontier(s,key,id) {
  const t=frontierTarget(s,key,id);
  if (!t) return '';
  if (t.cleared) return t.name+'　制圧済み';
  return t.name+'　'+t.enemy+(t.locked?'　封印中':'　耐久 '+t.hp+'/'+t.max);
}

// Pick an accessible adjacent hex, never a path through a target.
function approach(s,p,key) {
  return planMarch(s,p,key,{adjacent:true});
}
export function renderFrontier(root,s,owner,selected,key,handlers) {
  root.replaceChildren();
  const f=s.frontier;
  if (!f) return;
  const stage=f.siege?.stage??0, total=f.siege?.total??f.strength??resistance(s,owner);
  const objective=stage<3?f.vault:f.castle;
  const foes=[...f.foes,...(s.exploration?.roamers??[]),...(s.exploration?.camps??[])];
  const focus=frontierTarget(s,key,owner)??frontierTarget(s,objective,owner)??frontierTarget(s,foes[0]?.key,owner);
  const parties=Object.values(s.parties).filter(p=>occupiesMapTile(p)&&p.ownerId===owner&&soldiers(s,p).length);
  const party=parties.find(p=>p.id===selected)??parties[0];
  const head=node('section',null,'hunt-head');
  const left=f.siege ? f.siege.hp+stages.slice(stage+1).reduce((n,_,i)=>n+stageHp(total,stage+1+i),0):total;
  head.append(node('small','第'+f.era+'世代　'+eras[f.era-1]+'　／　T'+s.currentTurn),
    node('h2',stage===5?'魔王討伐　決着':'魔王討伐'),
    node('p',stage===5?s.kingdoms[f.siege.winnerId].name+'が玉座を制圧しました。':'地下3層で封印を解き、城門を破って魔王を倒せば勝利です。'));
  const meter=node('div',null,'hunt-track');
  ['地下1','地下2','地下3','城門','魔王'].forEach((label,i)=>meter.append(node('span',i<stage?'✓ '+label:label,i<stage?'taken':i===stage?'current':'')));
  if(!s.world.tiles[objective].hidden) head.append(meter,node('small','魔王軍 '+left.toLocaleString('ja-JP')+' / '+total.toLocaleString('ja-JP')+
    (s.chronicle && !s.unified?'　最大動員の3か国相当':f.siege?'　初戦の兵力で固定':'　他国の兵力と都市防御から算出')));
  head.querySelector('p').className='hunt-instructions';
  if(s.world.tiles[objective].hidden) head.append(node('small','魔境は未探索です。大陸中央で封竜の迷宮と魔王城を探してください。'));
  root.append(head);
  const reward=s.eventLog.findLast(e=>e.kingdomId===owner&&e.treasureId&&e.turn===s.currentTurn);
  const prize=s.inventory?.pieces[reward?.treasureId];
  if(prize?.ownerId===owner&&prize.slot===vault){
    const open=button(items[prize.kind].name+'　倉庫で確認',handlers.loot,'hunt-foe');
    open.id='hunt-loot';
    open.append(node('small','ユニットに装備・施設に展示・金 '+items[prize.kind].sale+' で売却'));
    root.append(open);
  }
  const picks=node('div',null,'hunt-picks');
  for (const dest of [f.vault,f.castle]) {
    const t=frontierTarget(s,dest,owner);
    if(!t)continue;
    const pick=button(t.name,()=>handlers.inspect(dest));
    pick.dataset.kind=t.kind;
    pick.append(node('small',position(dest)+'　'+(t.cleared?'制圧済':t.locked?'封印中':f.siege?'攻略中':'未攻略')));
    pick.setAttribute('aria-pressed',String(dest===focus?.key));
    picks.append(pick);
  }
  root.append(picks);
  if(focus) {
  const box=node('section',null,'hunt-order');
  box.append(node('div',focus.name+'　'+position(focus.key),'hunt-tag'));
  if (!focus.cleared) {
    box.append(node('h3',focus.enemy));
    if(focus.info)box.append(node('p',focus.info));
    if(focus.role==='盗賊'&&s.inventory)box.append(node('small','宝は倉庫へ。装備・展示・売却を選べます。武具も1点獲得します。'));
    const bar=node('progress');
    bar.max=focus.max; bar.value=focus.hp;
    bar.setAttribute('aria-label','残り耐久');
    box.append(bar,node('small','耐久 '+focus.hp+' / '+focus.max+(focus.next?'　次の行動 T'+focus.next:'')));
  } else box.append(node('h3','制圧済み'));
  const locate=button('地図で見る',()=>handlers.locate(focus.key),'secondary');
  box.append(locate);
  if (party && !s.gameResult) {
    const chooser=node('select');
    chooser.setAttribute('aria-label','討伐部隊');
    for (const p of parties) {
      const army=soldiers(s,p);
      const option=node('option',partyName(p)+'　戦闘員 '+army.length+'人　HP '+army.reduce((n,u)=>n+u.currentHp,0)+'　距離 '+distance(p.location,focus.key));
      option.value=p.id; chooser.append(option);
    }
    chooser.value=party.id;
    chooser.onchange=()=>handlers.choose(chooser.value,focus.key);
    box.append(chooser);
  }
  if (focus.total && !focus.cleared) {
    const access=party && passage(s,party);
    box.append(node('p',access?'魔境を踏破可能　'+access:'踏破条件　'+gateText(s),access?'hunt-pass':'hunt-warn'));
  }
  if (!focus.cleared && !s.gameResult && handlers.canAct) {
    const report=forecastAssault(s,party,focus.key);
    if (report.reason) {
      if (report.reason!==gateText(s)) box.append(node('p',report.reason));
      if (party && !focus.locked && (!focus.total||passage(s,party)) && distance(party.location,focus.key)>1) {
        const march=approach(s,party,focus.key);
        if (march?.prefix.length) {
          const go=button('隣へ進軍　到着まで '+march.turns+' 手番',()=>handlers.march(party.id,march,focus.key),'hunt-march');
          box.append(go);
        } else {
          box.append(node('small',party.movementRemaining<party.movementMaximum?'この手番の移動力が足りません。':'進軍できる経路がありません。'));
        }
      }
    } else {
      for (const shortcut of focus.kind==='vault'?[false,true]:[false]) {
        const row=node('div',null,'hunt-picks');
        if (focus.kind==='vault') box.append(node('small',shortcut ?
          stages[focus.stage].shortcut+'　攻撃 +45%　'+(report.guided?'案内役が危険を回避':'反撃 +60%') : '正面通路'));
        for (const ward of [false,true]) {
          const r=forecastAssault(s,party,focus.key,ward,shortcut);
          const fight=button(ward?'結界攻撃　魔力 '+wardCost:'攻撃する',()=>handlers.attack(party.id,focus.key,ward,shortcut));
          fight.disabled=!!r.reason;
          fight.dataset.ward=String(ward);
          fight.dataset.shortcut=String(shortcut);
          fight.append(node('small',r.reason??('与 '+r.damage+'　被 '+r.loss)));
          if (r.fallen) fight.append(node('small',r.repelled?'戦闘員全滅':r.fallen+'人戦闘不能','hunt-loss'));
          row.append(fight);
        }
        box.append(row);
      }
      box.append(node('small','反撃込みの予測です。攻撃でこの隊の行動が終了します。'));
    }
  }
  root.append(box);
  }
  root.append(node('h3',(s.exploration?'視界内の討伐対象　':'蛮族と魔物　')+foes.length));
  if (!foes.length) root.append(node('p','現在、敵影はありません。'));
  for (const foe of foes) {
    const t=frontierTarget(s,foe.key);
    const row=button(t.name+'　'+t.enemy,()=>handlers.inspect(foe.key),'hunt-foe');
    row.setAttribute('aria-pressed',String(focus.key===foe.key));
    row.append(node('small',eras[t.era-1]+'　'+position(t.key)+'　耐久 '+t.hp+'　T'+t.next+(t.kind==='nest'?' 孵化判定':' 行動')));
    root.append(row);
  }
  root.append(node('p','蛮族と魔物は都市に迫り、金貨を奪います。戦闘員を隣接させると足止めできます。巣を壊すと出撃が止まります。'));
  const recent=s.eventLog.filter(e=>['FrontierAssault','FrontierRaided'].includes(e.type)).slice(-5).reverse();
  if (recent.length) root.append(node('h3','直近の戦況'));
  for (const e of recent) {
    const what=e.type==='FrontierRaided'?(s.cities[e.cityId]?.name??'都市')+'で金貨 −'+e.gold:
      (e.repelled?'撃退されました':e.hp?'残り '+e.hp:'撃破')+(e.gold?'　金貨 +'+e.gold:'')+(e.mana?'　魔力 +'+e.mana:'');
    const loot=[e.treasureId&&e.treasure,e.lootName].filter(Boolean);
    const detail=e.treasure&&!e.treasureId?'「'+e.treasure+'」 '+what:what;
    root.append(node('p','T'+e.turn+'　'+e.enemy+'　'+detail+(loot.length?'　入手 '+loot.join('・'):''),'hunt-log'));
  }
}
