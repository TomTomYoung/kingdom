import { churches, doctrines, faithError, foundingCost, support, supported } from '../systems/faith.js';
import { command } from './commands.js';

export function faithOrder(s,commandId) {
  if(!s.faith)return null;
  const id=s.activePlayerId,k=s.kingdoms[id],n=s.faith.nations[id],turn=s.currentTurn;
  if(!k.cityIds.length||n.last===turn||k.progress.religion<3)return null;
  const send=(type,p)=>!faithError(s,id,type,p)?command(type,id,turn,p,commandId):null;
  const own=churches(s,id);
  if(own.length<2&&k.progress.religion>=foundingCost(s,id)){
    const kinds=Object.keys(doctrines);
    const kind=kinds[(s.turnOrder.indexOf(id)+3*own.length+(s.seed>>>4))%kinds.length];
    return send('FoundFaith',{cityId:k.cityIds[own.length%k.cityIds.length],kind});
  }
  if(!own.length)return null;
  const fid=n.patron??own[0].id;
  if(!supported(s,id,n.patron)){
    const candidate=own.find(r=>supported(s,id,r.id));
    if(candidate)return send('PatronFaith',{faithId:candidate.id});
  }
  if(k.progress.religion<4||own.length<2||turn%3)return null;
  const destinations=[...new Set([...Object.values(s.exploration.charts[id].cities),...k.cityIds])]
    .filter(cid=>s.cities[cid]&&support(s,cid,fid)<75);
  const score=cid=>support(s,cid,fid)+(k.cityIds.includes(cid)?15:0);
  for(const targetId of destinations.sort((a,b)=>score(a)-score(b))){
    const result=send('SpreadFaith',{faithId:fid,targetId});
    if(result)return result;
  }
  return null;
}
