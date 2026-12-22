import { vessels } from '../core/naval-data.js';
import { climates, relief, geology, vegetation, deposits, landYields } from '../world/land.js';
import { allItems, allUnits, plans, eras } from '../core/chronicle.js';
import { landPreview, depositIcon } from './land-art.js';
import { portrait } from './unit-art.js';
import { amounts, landNotes } from './land-panel.js';

const groups={climate:{none:{name:'温帯'},...climates},relief,geology,vegetation,deposit:{none:{name:'なし'},...deposits}};
const headings={climate:'気候',relief:'地形',geology:'地質',vegetation:'植生',deposit:'鉱床'};
const ids=Object.keys(allUnits);
const generation=id=>vessels[id]?.era??plans.get(allItems[id].name)?.era??0;

function el(tag,cls='',text='') {
  const node=document.createElement(tag);
  node.className=cls;node.textContent=text;
  return node;
}
function button(text,action,cls='') {
  const node=el('button',cls,text);
  node.type='button';node.onclick=action;
  return node;
}
function pressed(node,on) {node.setAttribute('aria-pressed',String(on));}

// A private draft only. No references to the live land descriptor survive a
// change in the guide, and comparing hexes keeps the coordinate seed fixed.
export function openGuide(tile,selected,showUnits=false) {
  const sheet=el('dialog','field-guide');
  sheet.setAttribute('aria-label','王国図鑑');
  const bar=el('div','guide-bar'),detail=el('div','guide-detail'),list=el('div','guide-list');
  const landTab=button('景観',landPage),unitTab=button('兵種 '+ids.length,unitPage);
  bar.append(el('strong','','王国図鑑'),landTab,unitTab,button('閉じる',()=>sheet.close()));
  sheet.append(bar,detail,list);
  sheet.addEventListener('keydown',e=>e.stopPropagation());
  sheet.onclose=()=>sheet.remove();
  document.body.append(sheet);
  const initial=tile?.land??{relief:'hills',geology:'basalt',vegetation:'mixed',deposit:'copper',ley:false};
  const draft={q:tile?.q??0,r:tile?.r??0,land:{...initial}};
  let unit=ids.includes(selected)?selected:'settler';
  function reset(units){
    pressed(landTab,!units);pressed(unitTab,units);
    list.replaceChildren();list.scrollTop=0;
  }
  function change(land,key,id) {
    if (key==='vegetation') delete land.climate;
    if (key==='climate') {
      if (!id) {delete land.climate;land.vegetation=initial.climate?'grass':initial.vegetation;return;}
      land.vegetation=id==='tundra'?'scrub':'bare';
    }
    land[key]=id;
  }
  function landPage(){
    reset(false);
    const choices=[];
    for(const [key,group] of Object.entries(groups)){
      const row=el('div','guide-row');
      list.append(el('h3','',headings[key]),row);
      for(const [value,{name}] of Object.entries(group)){
        const id=value==='none'?null:value;
        const btn=button(name,()=>{change(draft.land,key,id);refresh();},'guide-choice');
        btn.dataset[key]=value;
        choices.push({btn,key,id});
        row.append(btn);
      }
      if(key==='deposit'){
        const ley=button('霊脈',()=>{draft.land.ley=!draft.land.ley;refresh();},'guide-choice');
        ley.dataset.ley='true';row.append(ley);choices.push({btn:ley,key:'ley',id:true});
      }
    }
    const restore=button(tile?.land?'選択マスに戻す':'初期状態に戻す',()=>{draft.land={...initial};refresh();});
    function refresh(){
      const l=draft.land;
      const title=[climates[l.climate],relief[l.relief],geology[l.geology],vegetation[l.vegetation]].filter(Boolean).map(x=>x.name).join('・');
      const extra=[deposits[l.deposit]?.name,l.ley?'霊脈':''].filter(Boolean).join('・');
      const text=el('div','guide-caption');
      text.append(el('h2','',title),el('b','',extra),el('p','','自然産出　'+amounts(landYields(draft))),restore);
      if(l.climate)text.append(el('p','',climates[l.climate].note));
      detail.replaceChildren(landPreview(draft),text,el('p','guide-note',landNotes[l.relief]),el('p','guide-note',landNotes[l.geology]));
      for(const {btn,key,id} of choices){
        const sample={...l}; change(sample,key,id);
        // All examples on a row vary just the named layer. Expose the
        // substrate even when both large resource emblems are selected.
        if(key!=='ley'&&key!=='deposit'){sample.deposit=null;sample.ley=false;}
        btn.querySelector('canvas')?.remove();
        if(key==='deposit'||key==='ley'){
          if(id)btn.prepend(depositIcon(key==='ley'?'ley':id));
        }else btn.prepend(landPreview({...draft,land:sample}));
        pressed(btn,(l[key]??null)===id);
      }
    }
    refresh();
  }
  function unitPage(){
    reset(true);
    const choices=new Map();
    function select(id){
      unit=id;
      const u=allUnits[id],i=generation(id),text=el('div','guide-caption');
      text.append(el('b','',i?'第'+i+'世代　'+eras[i-1]:'開拓'),
        el('h2','',allItems[id].name),
        el('p','','近接 '+u.meleeStrength+'　遠隔 '+u.rangedStrength+'　魔法 '+u.magicStrength),
        el('p','','防御 '+u.defenseStrength+'　装甲 '+u.armor+'　抵抗 '+u.resistance));
      const ship=vessels[id];
      if(ship)text.append(el('p','',ship.role+'　移動 '+ship.speed+'　射程 '+ship.range+'　基本費用 '+ship.gold+'金貨'),
        el('p','','「橋・海軍」から進水。必要研究　'+[...new Set(['測量と造船',ship.tech])].join('・')));
      if(id==='狩猟犬') text.append(el('p','guide-note',plans.get(id).detail));
      detail.replaceChildren(portrait(id),text);
      for(const [key,btn] of choices)pressed(btn,id===key);
    }
    for(let n=0;n<=eras.length;n++){
      const row=el('div','guide-row guide-units');
      list.append(el('h3','',n?'第'+n+'世代　'+eras[n-1]:'開拓'),row);
      for(const id of ids.filter(x=>generation(x)===n)){
        const btn=button(allItems[id].name,()=>select(id),'guide-choice');
        btn.prepend(portrait(id));btn.dataset.sprite=id;
        choices.set(id,btn);row.append(btn);
      }
    }
    select(unit);
    if(sheet.open)choices.get(unit).scrollIntoView({block:'nearest'});
  }
  sheet.showModal();
  if(showUnits)unitPage();else landPage();
}
