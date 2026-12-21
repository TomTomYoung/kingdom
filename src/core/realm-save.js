import { ports, landmarks, wonders } from '../systems/realms.js';
import { inWaste } from '../systems/frontier.js';

const dict=v=>v && typeof v==='object' && !Array.isArray(v);
const range=(n,max,min=1)=>Number.isSafeInteger(n) && n>=min && n<=max;
function requireValid(ok,field) {
  if (!ok) throw Error('セーブデータが不正です: realms.'+field);
}

export function validateRealms(s) {
  const leases=Object.values(s.parties).filter(p=>Object.hasOwn(p,'levy'));
  if (!Object.hasOwn(s,'realms')) {
    requireValid(!leases.length && !s.commandLog.some(c=>['FreeCity','Wonder'].includes(c.type)),'version');
    return;
  }
  const r=s.realms, turn=s.currentTurn;
  requireValid(s.scenarioId==='continent' && r?.version===1 && dict(r.sites) && dict(r.built) && dict(r.projects),'version');
  const names=new Set(), known=id=>typeof id==='string' && Object.hasOwn(s.kingdoms,id);
  for (const [key,t] of Object.entries(r.sites)) {
    const tile=s.world.tiles[key];
    requireValid(tile?.key===key && !tile.ownerId && !tile.cityId && tile.terrainId!=='void' &&
      !inWaste(s,key) && !s.frontier.foes.some(f=>f.key===key),'location');
    const catalog=t?.kind==='port'?ports:t?.kind==='landmark'?landmarks:null;
    requireValid(catalog && typeof t.id==='string' && Object.hasOwn(catalog,t.id) && !names.has(t.id),'site');
    names.add(t.id);
    if (t.kind==='port') {
      requireValid(range(t.available,turn+10),'available');
      for (const field of ['votes','envoys','trades']) {
        requireValid(dict(t[field]) && Object.entries(t[field]).every(([id,n])=>
          known(id) && range(n,turn+(field==='trades'?5:0))),field);
      }
      requireValid(Object.keys(t.votes).every(id=>t.envoys[id]>=t.votes[id]) &&
        [...Object.keys(t.envoys),...Object.keys(t.trades)].every(id=>t.votes[id]),'votes');
    } else requireValid(Array.isArray(t.seen) && t.seen.every(known) && new Set(t.seen).size===t.seen.length,'seen');
  }
  requireValid(names.size===Object.keys(ports).length+Object.keys(landmarks).length,'sites');
  const contracts=new Set();
  for (const party of leases) {
    const l=party.levy, t=r.sites[l?.tileKey];
    requireValid(typeof l?.tileKey==='string' && t?.kind==='port' && !contracts.has(l.tileKey) &&
      range(l.start,turn) && range(l.until,turn+8,turn+1) && [6,8].includes(l.until-l.start) &&
      t.available===l.until+2 && t.votes[party.ownerId] && party.unitIds.length===ports[t.id].units.length &&
      party.unitIds.every((id,i)=>s.units[id].typeId===ports[t.id].units[i]),'levy');
    contracts.add(l.tileKey);
  }
  for (const [key,t] of Object.entries(r.sites)) if (t.kind==='port' && t.available>turn+2)
    requireValid(contracts.has(key),'contract');
  for (const [id,cid] of Object.entries(r.built))
    requireValid(Object.hasOwn(wonders,id) && typeof cid==='string' && Object.hasOwn(s.cities,cid),'built');
  const active=new Set();
  for (const [cid,p] of Object.entries(r.projects)) {
    const owner=s.cities[cid]?.ownerId;
    requireValid(known(owner) && typeof p?.id==='string' && Object.hasOwn(wonders,p.id) && !r.built[p.id] &&
      !active.has(owner+'/'+p.id) && s.kingdoms[owner].research.completedTechnologyIds.includes(wonders[p.id].tech) &&
      range(p.start,turn) && range(p.work,wonders[p.id].cost-1,0),'projects');
    active.add(owner+'/'+p.id);
  }
}
