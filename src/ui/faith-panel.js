import { churches, doctrines, foundingCost, ofFaith, regional, ranked, leading, militaryFaith, support } from '../systems/faith.js';
import { forecastCity } from '../systems/yield-system.js';

const stats={gold:'金',food:'食料',production:'生産',science:'科学',culture:'文化',mana:'魔力',support:'人心',magic:'攻撃魔法',defense:'防御',melee:'近接',ranged:'遠隔'};
export const bonuses=values=>Object.entries(values).map(([k,v])=>stats[k]+(v>0?'＋':'−')+Math.abs(v)).join('　');
const yieldsOf=d=>bonuses({...d.income,...(d.support?{support:d.support}:{})});
function title(s,id) {
  if(!id)return 'なし';
  const r=s.faith.religions[id];
  if(!r)return '伝来した信仰';
  const name=doctrines[r.kind].name;
  if(r.origin==='folk')return name+'・土着';
  if(r.origin==='local')return name+'・'+(s.cities[r.birth]?.name??'民間')+'派';
  return name+'・'+(r.founder===s.viewer?'自国':s.kingdoms[r.founder]?.name??'伝来');
}

export function fieldInfo(s,tile) {
  const city=s.cities[tile.cityId];
  if(city)return city.name+'　'+ranked(s.faith.communities[city.id].shares).slice(0,3).map(([id,p])=>title(s,id)+' '+p+'%').join('　');
  return '土着信仰　'+ranked(regional(s,tile.key)).slice(0,2).map(([id,p])=>ofFaith(s,id).name+' '+p+'%').join('　');
}
export function paintFaith(ctx,s,tile,p,size,hexPath) {
  const c=s.faith.communities[tile.cityId];
  const [first]=ranked(c?.shares??regional(s,tile.key));
  if(!first)return;
  const [id,percent]=first,d=ofFaith(s,id);
  ctx.save();
  hexPath(ctx,p.x,p.y,size);
  ctx.globalAlpha=Math.min(.78,.18+percent*.022);ctx.fillStyle=d.color;ctx.fill();
  if(size>14&&!tile.cityId) {
    ctx.globalAlpha=1;
    ctx.font='bold '+Math.round(Math.min(17,size*.48))+'px sans-serif';
    ctx.textBaseline='middle';ctx.textAlign='center';
    ctx.lineWidth=3;ctx.strokeStyle='#142522';
    ctx.strokeText(d.symbol,p.x,p.y);ctx.fillText(d.symbol,p.x,p.y);
  }
  ctx.restore();
}

function node(tag,text,cls='') {
  const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;
}
function button(text,action,disabled=false) {
  const el=node('button',text);el.onclick=action;el.disabled=disabled;return el;
}
function picker(label,entries,value) {
  const el=node('select','');el.setAttribute('aria-label',label);
  for(const [id,name] of entries)el.add(new Option(name,id));
  if(entries.some(([id])=>id===value))el.value=value;
  return el;
}
function block(root,name) {
  const section=node('section','');
  section.append(node('h3',name));root.append(section);return section;
}

export function renderFaith(root,s,{canAct,issue,map,showing}) {
  root.replaceChildren();
  if(!s.faith)return;
  const f=s.faith,id=s.viewer,k=s.kingdoms[id],n=f.nations[id],patron=militaryFaith(s,id);
  const gold=k.progress.religion,own=churches(s,id);
  const busy=!canAct||n.last===s.currentTurn||!!s.exploration.pending||!k.cityIds.length;
  const cities=k.cityIds.map(cid=>s.cities[cid]);
  const income=cities.reduce((sum,c)=>sum+forecastCity(s,c).yieldSummary.religion,0);
  const head=block(root,'信仰 '+gold+'　／　次の精算 ＋'+income);
  head.append(node('b','国教　'+title(s,n.patron)),
    node('p',patron?'軍の補正　'+bonuses(ofFaith(s,patron).army):n.patron?'支持が25%を下回り、軍の補正は停止中です。':'国教を定めると、支持が続く間は軍に補正がつきます。'),
    node('small',n.last===s.currentTurn?'このターンの宗教指示は完了しました。':'毎ターン1回、創始・布教・国教変更から選べます。'),
    button(showing?'絵地図に戻す':'信仰分布を地図で見る',map));
  if(showing)head.append(node('small','色と文字は各地で最も強い土着信仰です。都市では最多の宗教を示します。'),
    node('small',Object.values(doctrines).map(d=>d.symbol+' '+d.name).join('　')));
  const choices=Object.entries(doctrines).filter(([kind])=>!own.some(r=>r.kind===kind));
  if(choices.length&&cities.length) {
    const cost=foundingCost(s,id),box=block(root,'創始　'+(own.length+1)+'宗教目');
    const source=picker('創始する都市',cities.map(c=>[c.id,c.name]));
    const kind=picker('教義',choices.map(([key,d])=>[key,d.name]));
    const preview=node('p','');
    kind.onchange=()=>{
      const d=doctrines[kind.value];
      preview.textContent='都市　'+yieldsOf(d)+'\n国教　'+bonuses(d.army);
      preview.style.borderColor=d.color;
    };
    kind.onchange();
    const b=button('創始する　信仰 '+cost,()=>issue('FoundFaith',{kind:kind.value,cityId:source.value},'新しい宗教が生まれました。'),busy||gold<cost);
    b.id='faith-found';
    box.append(source,kind,preview,b,node('small','創始都市の支持＋55ポイント。以前の宗教も残り、国教は別に選べます。'));
  }
  const known=Object.keys(f.religions);
  const best=fid=>Math.max(0,...cities.map(c=>support(s,c.id,fid)));
  const eligible=known.filter(fid=>best(fid)>=10);
  const send=block(root,'布教・国教の変更');
  if(eligible.length) {
    const chosen=picker('布教する宗教',eligible.map(fid=>[fid,title(s,fid)]),eligible.includes(n.patron)?n.patron:eligible.sort((a,b)=>best(b)-best(a))[0]);
    const targets=new Map(cities.map(c=>[c.id,c.name+'（自国）']));
    for(const [key,cid] of Object.entries(s.book.cities))if(!targets.has(cid))
      targets.set(cid,s.cities[cid]?.name??'発見済み都市（'+key.split(',').slice(0,2).join(', ')+'）');
    const target=picker('布教先',[...targets]);
    const spread=button('布教する　信仰 4',()=>issue('SpreadFaith',{faithId:chosen.value,targetId:target.value},'布教しました。'));
    const adopt=button('国教にする　信仰 3',()=>issue('PatronFaith',{faithId:chosen.value},'国教を定めました。'));
    const info=node('p','');
    chosen.onchange=target.onchange=()=>{
      const fid=chosen.value,d=ofFaith(s,fid);
      info.textContent='国内最高 '+best(fid)+'%　／　都市 '+yieldsOf(d)+'\n国教　'+bonuses(d.army);
      info.style.borderColor=d.color;
      spread.disabled=busy||gold<4||support(s,target.value,fid)>=100;
      adopt.disabled=busy||gold<3||best(fid)<25||fid===n.patron;
    };
    chosen.onchange();
    send.append(chosen,info,target,spread,adopt);
  }
  if(n.patron)send.append(button('国教を解除　信仰 3',()=>issue('PatronFaith',{faithId:'none'},'国教を解除しました。'),busy||gold<3));
  send.append(node('small','自国のいずれかの都市で支持10%以上なら布教、25%以上なら国教にできます。布教は自国＋24、発見した他国の都市＋16ポイントです。'));
  for(const c of Object.values(s.cities)){
    const shares=f.communities[c.id].shares,lead=leading(s,c.id);
    const box=block(root,c.name+'　／　'+s.kingdoms[c.ownerId].name);
    const bar=node('div','','faith-bar');
    box.append(bar);
    for(const [fid,p] of ranked(shares)){
      const d=ofFaith(s,fid),line=node('div',title(s,fid)+'　'+p+'%','faith-row');
      line.style.borderColor=d.color;
      const part=node('span','');part.style.width=p+'%';part.style.background=d.color;
      bar.append(part);box.append(line);
    }
    box.append(node('small','無所属 '+shares.none+'%'),node('b',lead?'主流　'+title(s,lead)+'\n'+yieldsOf(ofFaith(s,lead)):'主流なし　単独首位で35%以上が条件です。'));
  }
  const history=block(root,'信仰の歩み');
  const events=s.eventLog.filter(e=>e.type.startsWith('Faith')).slice(-8).reverse();
  for(const e of events) {
    const where=s.cities[e.cityId]?.name;
    const action=e.type==='FaithBorn'?(e.origin==='local'?'自然発生':'創始'):e.type==='FaithSpread'?'布教':e.type==='FaithChanged'?'主流の変化':'国教の変更';
    history.append(node('small','T'+e.turn+'　'+(where?where+'・':'')+action+'　'+title(s,e.faithId)));
  }
  history.append(node('p','都市ごとに信仰＋1。霊脈の作業、宗教区、祭壇、神殿、大聖堂、聖廟でも各＋1。人口と信仰が育つと、都市ごとに新しい信仰が自然発生します。近くの都市からも国境を越えて信仰が伝わります。'));
}
