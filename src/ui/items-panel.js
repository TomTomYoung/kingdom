import { items, describe, affinity, possessions, placement, atSlot, holder, outside,
  unitSlots, facilitySlots, unitSlot, facilitySlot, vault, hall } from '../systems/items.js';
import { isActiveUnit } from '../models/party.js';
import { allItems } from '../core/chronicle.js';
import { partyName, unitName } from './inspection.js';

const node=(tag,text='',cls='')=>{
  const el=document.createElement(tag);
  el.textContent=text;el.className=cls;
  return el;
};
function button(text,click,disabled=false,cls='') {
  const b=node('button',text,cls);
  b.type='button';b.onclick=click;b.disabled=disabled;return b;
}
function select(label,values,selected,change) {
  const el=node('select');
  el.setAttribute('aria-label',label);
  for(const [value,name] of values)el.add(new Option(name,value));
  el.value=selected;el.onchange=()=>change(el.value);
  return el;
}
const building=name=>allItems[name]?.name??name;
const unitLabel=u=>unitName(u)+' #'+u.id.split('-').at(-1);
const rank=d=>d.unique?'ユニーク':'汎用';
const durability=(d,o)=>d.life?'耐久 '+(o?.remaining??d.life)+' / '+d.life:'耐久制限なし';
function effects(d) {
  const lines=[];
  if(d.stat)lines.push(describe({[d.stat]:d.amount}));
  if(d.output)lines.push('展示 '+describe(d.output));
  return lines.join('　');
}
const paths={
  melee:'M19 2l3 0 0 4L10 18l-3-3ZM3 12l9 9M3 21l4-4',
  ranged:'M4 3Q22 2 21 20L4 3ZM4 21 20 5M15 5h5v5',
  defense:'M12 2 21 6 20 14Q18 19 12 22 6 19 4 14L3 6ZM12 6v11M8 10h8',
  magic:'M3 21 13 11M16 2 22 8 16 14 10 8ZM4 3v6M1 6h6M18 16v6m-3-3h6',
  art:'M2 4h20v16H2ZM5 17l5-6 4 4 2-2 3 4M16 8h.2',
  book:'M3 4Q7 3 12 6 17 3 21 4V20Q17 18 12 21 7 18 3 20ZM12 6v15M6 9l3 1M6 13l3 1',
  relic:'M12 2 20 10 12 19 4 10ZM12 6v8M8 10h8M6 22h12'
};
function emblem(d) {
  const ns='http://www.w3.org/2000/svg',el=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  el.setAttribute('viewBox','0 0 24 24');el.setAttribute('aria-hidden','true');
  path.setAttribute('d',paths[d.form==='gear'?d.stat:d.form]);
  el.append(path);return el;
}
function locationText(s,o){
  if(o.slot===vault)return '倉庫';
  const h=holder(s,o.slot);
  if(!h)return '保管中';
  const label=h.unit?unitLabel(h.unit):h.city.name+'・'+building(h.name);
  return label+'　枠'+(1+Number(o.slot.split('/').at(-1)));
}
function info(kind,o) {
  const d=items[kind],box=node('div','','inv-info'+(d.unique?' rare':''));
  box.append(emblem(d),node('strong',d.name),node('small',rank(d)+'　'+durability(d,o)));
  return box;
}
export const newBag=()=>({tab:'slots',place:'unit',uid:null,cid:null,building:hall,index:0,filter:'all'});
export function renderItems(root,s,ui,{enabled,issue}){
  root.replaceChildren();
  if(!s.inventory)return;
  const id=s.viewer,k=s.kingdoms[id],owned=possessions(s,id);
  const units=k.unitIds.map(key=>s.units[key]).filter(isActiveUnit);
  const cities=k.cityIds.map(cid=>s.cities[cid]);
  const u=units.find(x=>x.id===ui.uid)??units[0];
  const c=cities.find(x=>x.id===ui.cid)??cities[0];
  ui.uid=u?.id;ui.cid=c?.id;
  if(!u)ui.place='facility';
  if(!c)ui.place='unit';
  const redraw=()=>renderItems(root,s,ui,{enabled,issue});
  function tabs(options,key) {
    const line=node('div','','inv-tabs');
    for(const [value,name,disabled] of options){
      const b=button(name,()=>{ui[key]=value;ui.index=0;redraw();},disabled);
      b.setAttribute('aria-pressed',String(ui[key]===value));
      b.dataset[key]=value;line.append(b);
    }
    return line;
  }
  const header=node('div','','inv-head');
  header.append(node('strong','所持 '+owned.length+'　倉庫 '+owned.filter(o=>o.slot===vault).length),node('b','金 '+k.stockpiles.gold));
  root.append(header,tabs([['slots','配置'],['buy','購入'],['catalog','図鑑・記録']],'tab'));
  if(ui.tab!=='slots'){
    if(ui.tab==='catalog'){
      const log=node('details','','inv-log');
      log.open=true;log.append(node('summary','入手・破損の記録'));
      for(const e of s.eventLog.filter(e=>e.kingdomId===id&&['ItemReceived','ItemBroken','ItemRecovered'].includes(e.type)).slice(-8).reverse())
        log.append(node('small','T'+e.turn+'　'+(e.type==='ItemBroken'?'破損':e.type==='ItemRecovered'?'回収':e.source)+'　'+items[e.kind]?.name));
      if(log.children.length===1)log.append(node('small','初期の6点を倉庫に保管しました。'));
      root.append(log);
    }
    root.append(node('p',ui.tab==='buy'?'購入品は倉庫に届きます。耐久のある品は対応する攻撃に使うと1減り、0で壊れます。':'ユニーク品は世界に各1点。施設の初完成や討伐、遺物の搬出で獲得します。','inv-note'));
    for(const [kind,d] of Object.entries(items)){
      if(ui.tab==='buy'&&!d.price)continue;
      const row=node('section','','inv-row');
      row.dataset.kind=kind;row.append(info(kind),node('div',effects(d)));
      if(d.output)row.append(node('small','展示先　'+[...new Set(d.venues.map(building))].join('・')));
      if(ui.tab==='buy'){
        const b=button('金 '+d.price+' で購入',()=>issue('BuyItem',{kind},d.name+'を倉庫に入れました'),!enabled||!c||k.stockpiles.gold<d.price,'inv-action');
        b.dataset.purchase=kind;row.append(b);
      }else{
        row.append(node('small',(d.source??'金 '+d.price+' で購入')+'　／　所持 '+owned.filter(o=>o.kind===kind).length));
      }
      root.append(row);
    }
    return;
  }
  if(!c&&!u)return;
  const panel=node('section','','inv-place');
  panel.append(tabs([['unit','ユニット',!u],['facility','施設',!c]],'place'));
  const isUnit=ui.place==='unit',count=isUnit?unitSlots:facilitySlots;
  if(ui.index>=count)ui.index=0;
  if(isUnit){
    panel.append(select('配置するユニット',units.map(x=>[x.id,unitLabel(x)+'　'+(x.partyId?partyName(s.parties[x.partyId]):'待機')+(outside(s,x)?'・領土外':'')]),u.id,v=>{ui.uid=v;ui.index=0;redraw();}));
  }else{
    const list=[hall,...c.buildings];
    if(!list.includes(ui.building))ui.building=hall;
    panel.append(select('都市',cities.map(x=>[x.id,x.name]),c.id,v=>{ui.cid=v;ui.building=hall;ui.index=0;redraw();}),
      select('配置する施設',list.map(name=>[name,building(name)]),ui.building,v=>{ui.building=v;ui.index=0;redraw();}));
  }
  const key=i=>isUnit?unitSlot(u.id,i):facilitySlot(c.id,ui.building,i);
  const dest=key(ui.index),target=holder(s,dest),current=atSlot(s,dest),away=isUnit&&outside(s,u);
  const slots=node('div','','inv-slots');
  for(let i=0;i<count;i++){
    const piece=atSlot(s,key(i)),d=items[piece?.kind];
    const slot=button('',()=>{ui.index=i;redraw();},false,'inv-slot'+(d?.unique?' rare':''));
    slot.dataset.slot=String(i);
    slot.setAttribute('aria-pressed',String(i===ui.index));
    slot.append(node('small','枠 '+(i+1)));
    if(piece){
      const result=affinity(piece.kind,target);
      slot.append(emblem(d),node('b',d.name),node('small',result.active?result.text:'効果なし',result.active?'':'inv-warn'));
      if(d.life)slot.append(node('small','耐久 '+piece.remaining+'/'+d.life));
    } else slot.append(node('b','＋'),node('small','空き'));
    slots.append(slot);
  }
  panel.append(slots,node('small',away?'領土外・遠征中　同じ部隊の中でのみ移動・交換できます。':isUnit?'自国領内　倉庫や自国領内の仲間、施設とやり取りできます。':'施設はいつでも変更できます。対応しない展示品は保管のみです。'));
  if(current){
    const result=affinity(current.kind,target);
    panel.append(node('div',items[current.kind].name+'　'+(result.active?'有効　'+result.text:'効果なし　'+result.reason),result.active?'':'inv-warn'));
    const remove=button('倉庫に戻す',()=>issue('PlaceItem',{pieceId:current.id,destination:vault},'倉庫に戻しました'),!enabled||away);
    remove.id='item-remove';panel.append(remove);
  }
  root.append(panel);
  const label=node('div','','inv-head');
  label.append(node('b','枠 '+(ui.index+1)+' に'+(current?'交換':'配置')),select('表示する品',[['all','すべて'],['can','配置可能'],['work','効果あり'],['vault','倉庫のみ']],ui.filter,v=>{ui.filter=v;redraw();}));
  root.append(label);
  const choices=owned.filter(o=>o.slot!==dest).map(o=>({o,v:placement(s,id,o.id,dest)}))
    .filter(({o,v})=>ui.filter==='all'||(ui.filter==='can'&&v.allowed)||(ui.filter==='work'&&v.active)||(ui.filter==='vault'&&o.slot===vault));
  choices.sort((a,b)=>Number(b.v.active)-Number(a.v.active)||Number(b.v.allowed)-Number(a.v.allowed));
  for(const {o,v} of choices){
    const d=items[o.kind],row=node('section','','inv-row');
    row.dataset.kind=o.kind;
    row.append(info(o.kind,o),node('small',locationText(s,o)+'　／　'+effects(d)));
    const status=!v.allowed?'配置不可':!v.active?'配置可・効果なし':'有効';
    row.append(node('div',status+'　'+(v.text??v.reason),v.active?'inv-ok':'inv-warn'));
    if(v.back&&o.slot===vault)row.append(node('small',items[current.kind].name+'は倉庫へ戻ります。'));
    if(v.back&&o.slot!==vault)row.append(node('small','交換先　'+items[current.kind].name+' → '+locationText(s,o)+'　'+(v.back.text??v.back.reason)));
    if(v.allowed){
      const action=button((current?'交換':'配置')+(v.active?'する':'する（効果なし）'),()=>issue('PlaceItem',{pieceId:o.id,destination:dest},d.name+'を配置しました'),!enabled,'inv-action');
      action.dataset.placeItem=o.kind;row.append(action);
    }
    root.append(row);
  }
  if(!choices.length)root.append(node('p','該当する品がありません。条件を変えるか「購入」で汎用品を補充できます。'));
}
