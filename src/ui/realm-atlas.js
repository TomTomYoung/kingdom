import { ports,landmarks,wonders,classic,rewardText } from '../systems/realm-catalog.js';
import { RULESET } from '../core/ruleset.js';

const groups={
  all:['すべて',null,'名前のほか、徴兵する兵種や「魔力」「工学」などの効果・条件でも検索できます。'],
  port:['自由都市',ports,'人心6で使節を派遣。支持が単独首位になると徴兵や交易ができます。'],
  landmark:['自然遺産',landmarks,'初回発見は各国1回。複数国が同じ区域にいると、そのターンの駐留収入はありません。'],
  wonder:['世界遺産',wonders,'各遺産は世界に一つ。建設には都市の生産力の半分を使います。']
};
const icons={
  port:'M9 45V23h8V12h5v5h6v-5h5v5h6v-5h5v11h6v22H35v-9a5 5 0 0 0-10 0v9zM5 45h49M29 12V3l11 3-11 3',
  landmark:'M4 42l13-22 5 8L34 8l20 34zM24 24l6-3 5 4 3-5 6 4M10 48h33m-14 5h20',
  wonder:'M6 21L30 7l24 14zM10 25h40M8 44h44M5 49h50M15 26v17m10 0V26m10 0v17m10 0V26'
};
const $=id=>document.querySelector(id);
const find=$('input[type=search]'), fresh=$('input[type=checkbox]'), root=$('#entries');
let group=Object.hasOwn(groups,location.hash.slice(1))?location.hash.slice(1):'all';
const data=[];
for (const [kind,[label,records]] of Object.entries(groups)) {
  const button=document.createElement('button');
  button.textContent=label;
  button.dataset.kind=kind;
  button.onclick=()=>{group=kind; location.hash=kind; render();};
  $('nav').append(button);
  if (!records) continue;
  for (const [id,v] of Object.entries(records)) {
    const isNew=!classic.some(ids=>ids.includes(id));
    const pairs=kind==='port'?[
      ['徴兵',v.units.map(x=>RULESET.items[x].name).join('・')],['毎ターン',rewardText(v.income)],['交易',rewardText(v.trade)]
    ]:kind==='landmark'?[
      ['範囲',(v.size??1)+'マス'],['初回',rewardText(v.find)],['駐留',rewardText(v.income)]
    ]:[['研究',RULESET.technologies[v.tech].name],['必要生産力',v.cost],['立地・条件',v.condition??'研究のみ']];
    const note=v.service?v.corps+'　'+v.service:v.effect??v.bonus??(kind==='wonder'?'毎ターン '+rewardText(v.income):'');
    const item=document.createElement('article');
    item.className=kind; item.id='entry-'+id;
    // Static catalogue only. Query text and URL parameters never enter markup.
    item.innerHTML='<div><svg aria-hidden="true" viewBox="0 0 60 60"><path fill="var(--tint)" d="M30 0 57 15v30L30 60 3 45V15z"/><path d="'+icons[kind]+'" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg><div><small>'+
      label+'　'+String(data.length+1).padStart(2,'0')+(isNew?'　／　新規':'')+'</small><h2>'+v.name+'</h2></div></div><dl>'+
      pairs.map(([key,value])=>'<dt>'+key+'</dt><dd>'+value+'</dd>').join('')+'</dl>'+(note?'<p>'+note+'</p>':'');
    data.push({kind,isNew,item,text:item.textContent.normalize('NFKC').toLowerCase()});
  }
}
function render(){
  const terms=find.value.trim().normalize('NFKC').toLowerCase().split(/\s+/);
  const rows=data.filter(r=>(r.kind===group || group==='all') && (!fresh.checked || r.isNew) && terms.every(q=>r.text.includes(q)));
  for (const btn of $('nav').children) btn.setAttribute('aria-pressed',String(btn.dataset.kind===group));
  root.replaceChildren(...rows.map(r=>r.item));
  $('output').textContent=rows.length+' 件';
  $('#hint').textContent=rows.length?groups[group][2]:'該当する項目がありません。検索語や分類を変えてください。';
}
find.oninput=fresh.onchange=render;
window.addEventListener('hashchange',()=>{group=Object.hasOwn(groups,location.hash.slice(1))?location.hash.slice(1):'all';render();});
render();
