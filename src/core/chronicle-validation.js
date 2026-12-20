import { validateExpedition } from './expedition-validation.js';
import { isChronicle, knowledge, plans, tracks, spent, itemId, allItems, chronicleLock,
  competingMajors, districtCap, siteError, route, stepsFor, unmet } from './chronicle.js';

// Validate both the knowledge ledger and local construction constraints.
// No scan or migration is performed for a historical campaign.
export function validateChronicle(state) {
  const check = (ok, field) => { if (!ok) throw new Error('セーブデータが不正です: chronicle.'+field); };
  const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (!isChronicle(state)) {
    validateExpedition(state);
    check(!Object.hasOwn(state,'chronicle') && state.scenarioId !== 'chronicle','version');
    return;
  }
  const c = state.chronicle, k = state.kingdoms['kingdom-1'];
  check(state.turnOrder.length === 1 && k?.controllerType==='human' && state.cityDefenseVersion===1 &&
    !Object.hasOwn(state,'researchVersion') && !Object.hasOwn(k,'research') &&
    (state.frontier ? state.scenarioObjective?.type==='demon-king' : !state.scenarioObjective) && !state.crown,'rules');
  check(Array.isArray(c.completed) && record(c.goals) && record(c.pending) && record(c.sites),'shape');
  check(Number.isSafeInteger(c.reserve) && c.reserve>=0 && c.reserve<=9999, 'reserve');
  const done = new Set();
  for (const name of c.completed) {
    check(!done.has(name) && knowledge.get(name)?.needs.every(n=>done.has(n)),'prerequisite');
    done.add(name);
  }
  for (const [name, amount] of Object.entries(c.pending)) {
    const n = knowledge.get(name);
    check(n && !done.has(name) && Number.isFinite(amount) && amount>0 && amount<n.cost &&
      n.needs.every(p=>done.has(p)),'progress');
  }
  check(Object.keys(c.goals).length===3,'tracks');
  for (const t of Object.keys(tracks)) {
    const name = c.goals[t];
    check(name===null || (knowledge.get(name)?.track===t || plans.has(name)) && stepsFor(c,t,name).length>0,'goal');
  }
  check(spent(c,'T') <= k.progress.science+1e-9 && spent(c,'C') <= k.progress.culture+1e-9,'budget');
  check(Number.isFinite(c.manaSpent) && Math.abs(spent(c,'M')-c.manaSpent)<1e-9, 'mana');
  validateExpedition(state);
  const used = new Set();
  let shrines=0;
  for (const [cityId,sites] of Object.entries(c.sites)) {
    const city = state.cities[cityId];
    check(Object.hasOwn(state.cities,cityId) && record(sites) && Object.keys(sites).length<=districtCap(city),'slots');
    for (const [id,key] of Object.entries(sites)) {
      check(plans.get(id)?.kind==='district' && typeof key==='string' && !used.has(key) &&
        !siteError(state,city,id,key) && [city.production.currentItemId,...city.production.queue,...city.buildings].includes(id),'site');
      used.add(key);
      if (id==='神域') shrines++;
    }
  }
  check(shrines<=1,'shrine');
  for (const city of Object.values(state.cities)) {
    const p=city.production, orders=[p.currentItemId,...p.queue].filter(Boolean);
    check(!competingMajors([...city.buildings,...orders]),'specialization');
    for (const id of [...city.buildings,...orders]) check(!chronicleLock(state,city,id),'locked production');
    for (const id of Object.keys(p.progressByItem)) {
      const name=allItems[id].name;
      // An abandoned building retains its work even when another specialty
      // has since been completed. Active orders are validated above.
      check(!unmet(c,city,name).length,'progress prerequisites');
    }
  }
  for (const unit of Object.values(state.units)) {
    const name=allItems[unit.typeId].name;
    if (unit.typeId==='settler') continue;
    check(route(name,c.completed).length===0 && k.cityIds.some(id=>
      !chronicleLock(state,state.cities[id],itemId(name))),'locked unit');
  }
}
