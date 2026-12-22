import { developmentOf } from '../core/chronicle.js';
import { flagColor } from './atlas.js';
import { isActiveUnit, occupiesMapTile } from '../models/party.js';

export function renderContinent(root,state,focus) {
  root.replaceChildren();
  const element=(tag,text)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  };
  const known=state.book?.contacts??state.turnOrder;
  const living=known.filter(id=>state.kingdoms[id].cityIds.length);
  const turns=state.scenarioObjective.turnLimit;
  const size=Object.keys(state.world.tiles).length.toLocaleString('ja-JP');
  root.append(element('h2',(state.book?'遭遇した他国 '+(known.length-1):living.length+'か国が存続')+'　／　'+size+'マス'),
    element('p','全都市制圧か、魔王への最後の一撃で勝利。自由都市は制圧対象外。自国の最後の都市を失うと敗北です。第'+turns+'ターン終了で引き分けになります。'));
  const map=element('canvas','各国の位置');
  const mini=document.getElementById('minimap');
  map.width=mini.width;map.height=mini.height;
  map.getContext('2d').drawImage(mini,0,0);
  const guide=element('div','');
  guide.className='nation-guide';
  const legend=element('div','');
  legend.append(element('strong','各国の位置'),element('p','国名を押すと確認済みの都市や視界内の部隊へ移動します。'));
  guide.append(map,legend);
  root.append(guide);
  for (const id of known) {
    const k=state.kingdoms[id];
    const units=k.unitIds.map(uid=>state.units[uid]).filter(isActiveUnit);
    const parties=Object.values(state.parties).filter(p=>p.ownerId===id && occupiesMapTile(p));
    const button=element('button','');
    button.style.setProperty('--flag',flagColor(state,id,'kingdom-1'));
    if(state.viewer && id!==state.viewer) {
      const cities=Object.entries(state.book.cities).filter(([,cid])=>state.cities[cid]?.ownerId===id);
      const key=cities[0]?.[0]??parties[0]?.location;
      button.disabled=!key;
      button.append(element('strong',k.name),element('span',key?'視界内 '+cities.length+'都市　'+parties.length+'部隊':'現在は視界外'));
      if(key)button.onclick=()=>focus(key);
      root.append(button);continue;
    }
    button.disabled=!k.cityIds.length;
    button.append(element('strong',k.name+(id==='kingdom-1'?'（自国）':'')),
      element('span',button.disabled?'滅亡':k.cityIds.length+'都市　'+parties.length+'部隊　'+units.length+'人　HP '+units.reduce((n,u)=>n+u.currentHp,0)));
    if (!button.disabled) {
      const cities=k.cityIds.map(cid=>state.cities[cid]);
      button.append(element('small',cities.map(c=>c.name).join('・')+(state.unified?'　発展 '+developmentOf(state,id).completed.length+'/90':'　研究 '+k.research.completedTechnologyIds.length+'/3')));
      button.onclick=()=>focus(cities[0].centerHex);
    }
    root.append(button);
  }
}
