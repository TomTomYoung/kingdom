import { vessels, bridgePrice, atSea } from '../core/naval-data.js';
import { developmentOf, neighbors, route, knowledge } from '../core/chronicle.js';
import { distance } from '../systems/frontier.js';
import { launchSites, launchCost, launchError, bridgeError } from '../systems/maritime.js';
import { occupiesMapTile } from '../models/party.js';
import { portrait } from './unit-art.js';

const pos=key=>'('+key.split(',').slice(0,2).join(', ')+')';
function node(tag,text) {
  const e=document.createElement(tag);
  if (text) e.textContent=text;
  return e;
}
function button(text,fn,reason) {
  const b=node('button',text);
  b.disabled=!!reason; b.title=reason||text;b.onclick=fn;
  return b;
}

export function maritimePanel(s,id,selectedKey,partyId,{send,focus,select,canAct}) {
  const sheet=node('dialog');
  sheet.className='sea-panel';
  sheet.setAttribute('aria-label','橋・海軍');
  document.body.append(sheet);
  sheet.onclose=()=>sheet.remove();
  sheet.onkeydown=e=>e.stopPropagation();
  const close=()=>sheet.close();
  const lead=node('header'), k=s.kingdoms[id], c=developmentOf(s,id);
  lead.append(node('h2','橋・海軍'),node('b','金貨 '+k.stockpiles.gold),button('閉じる',close));
  sheet.append(lead);
  const issue=(type,payload,msg)=>{close();send(type,payload,msg);};
  const find=key=>{close();focus(key);};
  const locked=canAct?'':'自国の手番に操作できます';
  const forces=Object.values(s.parties).filter(p=>p.ownerId===id&&occupiesMapTile(p));
  const chosen=forces.find(p=>p.id===partyId);
  const origin=chosen?.location??selectedKey??s.cities[k.cityIds[0]]?.centerHex??'0,0,0';
  const prefer=key=>key===selectedKey?-2:distance(key,origin);
  function goal(section,name) {
    if (c.completed.includes(name)) return;
    const steps=route(name,c.completed), total=steps.reduce((a,b)=>a+knowledge.get(b).cost-(c.pending[b]??0),0);
    const active=c.goals.T && route(c.goals.T,c.completed).includes(name);
    section.append(node('p','研究順　'+steps.join(' → ')),
      button(active?'研究中　残り科学 '+total:'研究目標を「'+name+'」に設定　科学 '+total,
        ()=>issue('Study',{track:'T',goal:name},name+'を研究目標にしました'),active||locked));
  }
  function picker(section,items,label,update) {
    const row=node('div'), select=node('select');
    row.className='sea-address';
    select.setAttribute('aria-label',label);
    for(const x of items)select.add(new Option(x.title));
    const current=()=>items[select.selectedIndex];
    row.append(select,button('地図で見る',()=>find(current().tileKey)));
    select.onchange=()=>update(current());
    section.append(row);
    update(current());
  }
  const bridge=node('section');
  bridge.append(node('h3','川に橋を架ける　金貨 '+bridgePrice),
    node('p','「工学」を習得し、戦闘部隊を川に隣接する陸地に置きます。架橋するとその部隊の手番が終了します。完成した橋はどの国でも移動力1で渡れます。'));
  goal(bridge,'工学');
  const spots=[];
  for(const p of forces) for(const t of neighbors(s,p.location)) {
    if(t.water!=='river'||!s.world.tiles[p.location].land)continue;
    const data={partyId:p.id,tileKey:t.key}, problem=bridgeError(s,id,data);
    spots.push({data,tileKey:t.key,problem,title:'第'+p.id.slice(6)+'隊 → 川 '+pos(t.key)});
  }
  spots.sort((a,b)=>Number(!!a.problem)-Number(!!b.problem)||prefer(a.tileKey)-prefer(b.tileKey));
  if (!spots.length) bridge.append(node('small','現在、川に隣接している部隊はいません。'));
  else {
    const controls=node('div');
    picker(bridge,spots,'架橋地点',x=>{
      const reason=locked||x.problem;
      controls.replaceChildren(button('橋を架ける',()=>issue('BuildBridge',x.data,'橋が完成しました'),reason));
      if(reason)controls.append(node('small',reason));
    });
    bridge.append(controls);
  }
  const sea=node('section');
  sea.append(node('h3','輸送船で海を渡る'),node('p','「測量と造船」の習得後、陸上部隊を選んで海に移動すると自動で乗船します。乗船と上陸は各2、海上移動は1。輸送中は攻撃できません。'));
  goal(sea,'測量と造船');
  if (chosen && !atSea(s,chosen)) {
    const coast=Object.values(s.world.tiles).filter(t=>t.land&&(!t.ownerId||t.ownerId===id)&&neighbors(s,t.key).some(a=>a.water==='sea'));
    coast.sort((a,b)=>distance(a.key,origin)-distance(b.key,origin));
    if(coast.length)sea.append(button('選択部隊から最寄りの海岸を表示',()=>find(coast[0].key)));
  }
  const yard=node('section'), cards=node('div');
  cards.className='fleet-list';
  yard.append(node('h3','軍艦を建造する'),node('p','自国の海岸か、戦闘部隊を置いた未所有の海岸から進水できます。1地点で毎ターン1隻。未所有地では建造部隊の手番を使います。港湾区で金貨10、軍港区で20を割引。新造艦は次の手番から行動します。'));
  const sites=launchSites(s,id).map(data=>({...data,title:(data.partyId?'第'+data.partyId.slice(6)+'隊':'自領')+' '+pos(data.bankKey)+' → 海 '+pos(data.tileKey)}));
  sites.sort((a,b)=>Math.min(prefer(a.tileKey),prefer(a.bankKey))-Math.min(prefer(b.tileKey),prefer(b.bankKey)));
  function ships(site) {
    cards.replaceChildren();
    for(const [ship,v] of Object.entries(vessels)) {
      const article=node('article'), details=node('div'), price=site?launchCost(s,s.world.tiles[site.bankKey],ship):v.gold;
      const {bankKey,tileKey,partyId:crew}=site??{};
      const data={bankKey,tileKey,ship,...(crew?{partyId:crew}:{})};
      const missing=['測量と造船',v.tech].find(x=>!c.completed.includes(x));
      const reason=locked||(missing?'要研究　'+missing:!site?'進水地点がありません':launchError(s,id,data));
      details.append(node('b',ship+'　'+v.role),node('p','移動 '+v.speed+'　射程 '+v.range+'　遠隔 '+v.attack+'　防御 '+v.defense));
      if(reason) details.append(node('small',reason));
      const build=button('建造　金貨 '+price,()=>issue('LaunchShip',data,ship+'が進水しました'),reason);
      build.dataset.ship=ship;
      article.append(portrait(ship),details,build);
      cards.append(article);
    }
  }
  if (sites.length) picker(yard,sites,'軍艦の進水地点',ships); else ships();
  yard.append(cards);
  const fleet=node('section');
  fleet.append(node('h3','海上の部隊'));
  for (const p of forces.filter(p=>atSea(s,p))) {
    const u=s.units[p.leaderUnitId];
    fleet.append(button((vessels[u.typeId]?u.typeId:'輸送船')+'　第'+p.id.slice(6)+'隊 '+pos(p.location),()=>{close();select(p.id);}));
  }
  sheet.append(bridge,sea,yard);
  if(fleet.childElementCount>1)sheet.append(fleet);
  sheet.showModal();
}
