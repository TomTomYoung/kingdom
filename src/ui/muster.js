import { marchProfile } from '../systems/field-movement.js';
import { bindEffectPreview, productionEffect } from './production-effects.js';
import { allItems, itemsFor, chronicleLock } from '../core/chronicle.js';
import { productionForecast } from './production-queue.js';

const node=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if (text) el.textContent=text;
  if (cls) el.className=cls;
  return el;
};
const button=(text,id,fn,disabled=false)=>{
  const b=node('button',text);
  b.type='button'; b.id=id; b.disabled=disabled; b.onclick=fn;
  return b;
};
const when=turns=>turns?'約'+turns+'ターン後':'生産力不足';
const name=id=>allItems[id].name;

export class MusterPanel {
  constructor(root,issue) {
    this.root=root;
    this.issue=issue;
  }
  reset() { this.cityId=null; this.open=false; this.types=[]; this.selected='warrior'; }
  render(state,city,enabled) {
    const root=this.root;
    root.replaceChildren();
    root.hidden=!state.unified || !city;
    if (root.hidden || this.cityId!==city?.id) this.reset();
    if (root.hidden) return;
    const {muster,readyGroups=[]}=city.production;
    const cityId=this.cityId=city.id;
    const redraw=()=>this.render(state,city,enabled);
    const member=(i,type)=>{
      const label=node('span',(i===0?'隊長　':'隊員　')+name(type));
      label.append(node('small',productionEffect(state,city,type).summary));
      return label;
    };
    for (const group of readyGroups) root.append(node('p','空きマス待ち　'+group.map(name).join('・')+'　周囲3マスに空きができると出撃します。','hint'));
    if (muster) {
      this.types=[]; this.open=false;
      const {completed,types}=muster;
      const forecast=productionForecast(city,types.slice(completed),state);
      root.append(node('h3','部隊生産中　'+completed+' / '+types.length+'体完成'));
      for (const [i,type] of types.entries()) {
        const row=node('div',null,'muster-member');
        row.append(member(i,type),
          node('strong',i<completed?'完成・待機':i===completed?'生産中　'+forecast[0].progress+' / '+forecast[0].cost:'予約'));
        root.append(row);
      }
      const next=city.production.queue[types.length-completed-1];
      root.append(node('p',when(forecast.at(-1).turns)+'に全員で出撃します。'+(next?'その後は'+name(next)+'の生産に戻ります。':''),'hint'),
        button(completed?'打ち切って'+completed+'体を単独展開':'部隊生産を打ち切る','cancel-muster',()=>{
          this.issue('CancelMuster',{cityId},'部隊生産を打ち切りました。');
        },!enabled),node('p','打ち切ると完成した兵だけが個別に出撃します。未完成の生産力は兵種ごとに残ります。','hint'));
      return;
    }
    root.append(button(this.open?'部隊生産を閉じる':'部隊を生産','toggle-muster',()=>{this.open=!this.open; redraw();}));
    if (!this.open) {
      root.append(node('p','通常の生産・購入では1体ずつすぐに行動できます。部隊生産では全員そろってから出撃します。','hint'));
      return;
    }
    const choices=Object.values(itemsFor(state)).filter(i=>i.category==='unit' && !chronicleLock(state,city,i.itemId));
    const select=node('select');
    select.id='muster-type'; select.setAttribute('aria-label','部隊に加える兵種');
    for (const i of choices) select.add(new Option(i.name+' · '+productionEffect(state,city,i.itemId).brief+' · 生産 '+i.productionCost,i.itemId));
    if (choices.some(c=>c.itemId===this.selected)) select.value=this.selected;
    const preview=bindEffectPreview(select,state,city,id=>{this.selected=id;});
    const picker=node('div',null,'muster-member');
    const add=button('追加','muster-add',()=>{this.types.push(select.value);redraw();},this.types.length>=5 || !choices.length);
    add.setAttribute('aria-describedby',preview.id);
    picker.append(select,add);
    root.append(node('h3','部隊の編成　'+this.types.length+' / 5体'),picker,preview);
    for (const [i,id] of this.types.entries()) {
      const row=node('div',null,'muster-member');
      const remove=button('外す','muster-remove-'+i,()=>{this.types.splice(i,1);redraw();});
      remove.setAttribute('aria-label',(i+1)+'体目の'+name(id)+'を外す');
      row.append(member(i,id),remove);
      root.append(row);
    }
    if (state.unified?.orders && this.types.length) {
      const pace=marchProfile(this.types);
      root.append(node('p','基本移動力 '+pace.speed+(pace.carried?'　全員搭乗可':pace.capacity && pace.capacity<this.types.length?'　定員不足のため最も遅い兵に合わせます':''),'effect-summary'));
    }
    const eta=productionForecast(city,this.types,state).at(-1);
    root.append(node('p','2〜5体を生産順に追加してください。先頭が隊長です。同じ兵種も選べます。今の生産は出撃後に再開します。','hint'),
      button('部隊生産を開始'+(this.types.length>=2?'　'+when(eta.turns)+'に出撃':''),'start-muster',()=>{
        this.issue('StartMuster',{cityId,types:[...this.types]},'部隊生産を開始しました。');
      },!enabled || this.types.length<2));
  }
}
