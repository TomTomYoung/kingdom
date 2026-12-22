import { evacuateRecruits } from './deployment.js';
import { developmentOf, plans } from '../core/chronicle.js';
import { createCity } from '../models/city.js';
import { changeTile } from '../world/snapshot.js';
import { getCityTerritoryTiles } from './city-territory.js';
import { occupiesMapTile } from '../models/party.js';
import { distance } from './frontier.js';
import { hasWonder } from './realm-catalog.js';
import { initializeCityDefense } from '../models/city-defense.js';
import { calculateCityYields } from './yield-system.js';

// An occupied city is at risk only while its owner still has a capital.
// A world wonder remains attached to a capturable city throughout the game.
export function policeCities(s,events) {
  const r=s.realms;
  if (r?.version!==2) return;
  for (const id of Object.keys(r.unrest)) {
    const c=s.cities[id], k=s.kingdoms[c.ownerId];
    const garrison=Object.values(s.parties).some(p=>occupiesMapTile(p) && p.ownerId===k.id && distance(p.location,c.centerHex)<=1);
    const safe=garrison || k.cityIds.length===1 || k.stockpiles.popularSupport>=10 ||
      hasWonder(s,k.id,'temple') || Object.values(r.built).includes(id);
    r.unrest[id]=safe?0:r.unrest[id]+1;
    if (r.unrest[id]<5) continue;
    const key=c.centerHex;
    evacuateRecruits(s,c);
    k.cityIds=k.cityIds.filter(cid=>cid!==id);
    for (const t of getCityTerritoryTiles(s,c)) changeTile(s.world,t,{ownerId:null,territoryCityId:null,cityId:null});
    r.sites[key]={kind:'port',id:'bastion',title:c.name+'自治市',origin:id,votes:{},envoys:{},trades:{},available:s.currentTurn};
    const old=r.separated[id]={key,name:c.name,population:c.population,buildings:[...c.buildings]};
    if (s.unified) {
      const sites=developmentOf(s,k.id).sites;
      old.plots=Object.fromEntries(Object.entries(sites[id]??{}).filter(([name])=>c.buildings.includes(name)));
      delete sites[id];
    }
    for (const x of s.frontier.foes) if (x.lure===id) delete x.lure;
    delete r.unrest[id]; delete r.projects[id]; delete s.cities[id];
    events.push({type:'CitySeceded',cityId:id,kingdomId:k.id,tileKey:key});
  }
}

export function annex(s,k,t) {
  const r=s.realms, id=t.origin, old=r.separated[id];
  const city=s.cities[id]=createCity(k.id,old.key,id,old.name);
  city.population=old.population;
  city.buildings=old.buildings;
  k.cityIds.push(id);
  changeTile(s.world,s.world.tiles[old.key],{cityId:id,territoryCityId:id,ownerId:k.id});
  if (s.unified) {
    // Reclaim the original plots only if still free. A neighbouring city
    // may lawfully have acquired a former plot during independence.
    const plots=developmentOf(s,k.id).sites[id]={};
    for (const [name,key] of Object.entries(old.plots??{})) {
      const t=s.world.tiles[key];
      if (!t.ownerId && !t.cityId && !r.sites[key] && !s.frontier.foes.some(x=>x.key===key)) {
        changeTile(s.world,t,{ownerId:k.id,territoryCityId:id});
        plots[name]=key;
      }
    }
    city.buildings=city.buildings.filter(name=>plans.get(name)?.kind!=='district'||plots[name])
      .filter(name=>plans.get(name)?.kind!=='building'||plots[plans.get(name).detail]);
  }
  initializeCityDefense(s,city);
  calculateCityYields(s,city);
  delete r.separated[id]; delete r.sites[old.key];
}
