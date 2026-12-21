import { allItems, plans } from './chronicle.js';
import { ports, landmarks, wonders, classic, buildingPool, sizes } from '../systems/realms.js';
import { Hex } from '../world/hex.js';
import { inWaste } from '../systems/frontier.js';

const dict=v=>v && typeof v==='object' && !Array.isArray(v);
const range=(n,max,min=1)=>Number.isSafeInteger(n) && n>=min && n<=max;
function requireValid(ok,field) {
  if (!ok) throw Error('セーブデータが不正です: realms.'+field);
}

export function validateRealms(s) {
  const leases=Object.values(s.parties).filter(p=>Object.hasOwn(p,'levy'));
  if (!Object.hasOwn(s,'realms')) {
    requireValid(!leases.length && !s.commandLog.some(c=>['FreeCity','Wonder','RealmAction'].includes(c.type)),'version');
    return;
  }
  const r=s.realms, turn=s.currentTurn;
  requireValid(s.scenarioId==='continent' && [1,2].includes(r?.version) && dict(r.sites) && dict(r.built) && dict(r.projects),'version');
  const names=new Set(), known=id=>typeof id==='string' && Object.hasOwn(s.kingdoms,id);
  const expanded=r.version===2, zones=new Set();
  const [nPorts,nLands,nBuild]=expanded?sizes(s.world.radius,r.all):[6,6,6];
  let n=0;
  if (expanded) {
    requireValid(typeof r.all==='boolean' && dict(r.zones) && dict(r.effects) && dict(r.unrest) && dict(r.separated),'atlas');
    requireValid(Array.isArray(r.pool) && r.pool.length===nBuild && new Set(r.pool).size===nBuild &&
      r.pool.every(id=>typeof id==='string' && Object.hasOwn(wonders,id)),'pool');
    requireValid(s.turnOrder.every(id=>dict(r.effects[id]) && Object.entries(r.effects[id]).every(([key,v])=>
      ['guide','horses','intel','debt','gate','lure','strike'].includes(key) && range(v,key==='debt'?72:turn+5,0))),'effects');
    requireValid(Object.entries(r.unrest).every(([id,v])=>s.cities[id]?.id===id && range(v,4,0)),'unrest');
    for (const [id,c] of Object.entries(r.separated)) requireValid(/^city-\d+$/.test(id) && !s.cities[id] &&
      r.sites[c?.key]?.origin===id && typeof c.name==='string' && range(c.population,100000) &&
      Array.isArray(c.buildings) && (s.unified
        ? c.buildings.every(x=>allItems[x]?.category==='building') && dict(c.plots) &&
          Object.entries(c.plots).every(([name,key])=>plans.get(name)?.kind==='district' && c.buildings.includes(name) && s.world.tiles[key]?.terrainId && s.world.tiles[key].terrainId!=='void')
        : c.buildings.every(x=>['library','monument','walls','granary','workshop'].includes(x))),'autonomy');
  } else requireValid(!r.zones && !r.pool && !r.effects && !r.separated && !s.commandLog.some(c=>c.type==='RealmAction'),'legacy');
  for (const [key,t] of Object.entries(r.sites)) {
    const tile=s.world.tiles[key];
    requireValid(tile?.key===key && !tile.ownerId && !tile.cityId && tile.terrainId!=='void' &&
      !inWaste(s,key) && !s.frontier.foes.some(f=>f.key===key),'location');
    const catalog=t?.kind==='port'?ports:t?.kind==='landmark'?landmarks:null;
    requireValid(catalog && typeof t.id==='string' && Object.hasOwn(catalog,t.id) && !names.has(t.origin??t.id),'site');
    if (t.origin) requireValid(expanded && t.id==='bastion' && r.separated[t.origin]?.key===key &&
      t.title===r.separated[t.origin].name+'自治市','origin');
    else {
      if (!expanded) requireValid(classic[t.kind==='port'?0:1].includes(t.id),'legacy');
      names.add(t.id);
      if (t.kind==='port') n++;
    }
    if (expanded && t.kind==='landmark') {
      requireValid(Array.isArray(t.area) && t.area[0]===key && t.area.length===(catalog[t.id].size??1),'footprint');
      for (const cell of t.area) {
        const tile=s.world.tiles[cell];
        requireValid(!zones.has(cell) && tile?.key===cell && tile.terrainId!=='void' && !tile.ownerId && !tile.cityId &&
          !inWaste(s,cell) && !s.frontier.foes.some(f=>f.key===cell) && r.zones[cell]===key && (cell===key || !r.sites[cell]),'zones');
        if (cell!==key) requireValid(t.area.slice(0,t.area.indexOf(cell)).some(a=>Hex.fromKey(a).distance(Hex.fromKey(cell))===1),'adjacency');
        zones.add(cell);
      }
      if (t.id==='giants') requireValid(dict(t.steps) && Object.entries(t.steps).every(([id,a])=>known(id) &&
        Array.isArray(a) && a.every(key=>t.area.includes(key)) && new Set(a).size===a.length),'steps');
      if (t.id==='titan') requireValid(range(t.heat,3,0),'heat');
    }
    if (t.kind==='port') {
      requireValid(range(t.available,turn+(expanded?12:10)),'available');
      if (t.nextDeal!==undefined) requireValid(expanded && range(t.nextDeal,turn+5),'deal');
      if (t.protector!==undefined) requireValid(expanded && known(t.protector) && t.votes?.[t.protector],'protector');
      if (t.ban!==undefined) requireValid(expanded && dict(t.ban) && Object.entries(t.ban).every(([id,n])=>known(id) && range(n,turn+6)),'ban');
      for (const field of ['votes','envoys','trades']) {
        requireValid(dict(t[field]) && Object.entries(t[field]).every(([id,n])=>
          known(id) && range(n,turn+(field==='trades'?5:0))),field);
      }
      requireValid(Object.keys(t.votes).every(id=>t.envoys[id]>=t.votes[id]) &&
        [...Object.keys(t.envoys),...Object.keys(t.trades)].every(id=>t.votes[id]),'votes');
    } else requireValid(Array.isArray(t.seen) && t.seen.every(known) && new Set(t.seen).size===t.seen.length,'seen');
  }
  requireValid(n===nPorts && names.size===nPorts+nLands && (!expanded || zones.size===Object.keys(r.zones).length),'sites');
  const contracts=new Set();
  for (const party of leases) {
    const l=party.levy, t=r.sites[l?.tileKey];
    requireValid(typeof l?.tileKey==='string' && t?.kind==='port' && !contracts.has(l.tileKey) &&
      range(l.start,turn) && range(l.until,turn+(l.extended?10:8),turn+1) && [6,8].includes(l.until-l.start-(l.extended?2:0)) &&
      (!l.extended || expanded && t.id==='lion' && l.extended===true) && (!l.guide || expanded && l.guide===true) &&
      (!l.rival || expanded && known(l.rival) && l.rival!==party.ownerId) &&
      t.available===l.until+2 && t.votes[party.ownerId] && party.unitIds.length===ports[t.id].units.length &&
      party.unitIds.every((id,i)=>s.units[id].typeId===ports[t.id].units[i]),'levy');
    contracts.add(l.tileKey);
  }
  for (const [key,t] of Object.entries(r.sites)) if (t.kind==='port' && t.available>turn+2)
    requireValid(contracts.has(key),'contract');
  for (const [id,cid] of Object.entries(r.built))
    requireValid(buildingPool(s).includes(id) && typeof cid==='string' && Object.hasOwn(s.cities,cid),'built');
  const active=new Set();
  for (const [cid,p] of Object.entries(r.projects)) {
    const owner=s.cities[cid]?.ownerId;
    requireValid(known(owner) && typeof p?.id==='string' && buildingPool(s).includes(p.id) && !r.built[p.id] &&
      !active.has(owner+'/'+p.id) && s.kingdoms[owner].research.completedTechnologyIds.includes(wonders[p.id].tech) &&
      range(p.start,turn) && range(p.work,wonders[p.id].cost-(expanded?0:1),0),'projects');
    active.add(owner+'/'+p.id);
  }
}
