import { setPolicy, purchaseCityItem, setCityProduction, moveParty, attackCity } from './commands.js';
import { RULESET } from './ruleset.js';
import { itemResearchError } from '../systems/research-system.js';
import { isCityDefended } from '../models/city-defense.js';
import { validateCityAttack } from '../systems/city-siege.js';
import { Hex } from '../world/hex.js';
import { isActiveUnit } from '../models/party.js';
import { SITES } from '../systems/crown.js';

const distance = (a,b) => Hex.fromKey(a).distance(Hex.fromKey(b));
const onSite = key => SITES.some(s => s.key === key);

// Choose a plan from visible conditions. All payments, checks and limits are
// enforced through the same commands as the player's. No peek at combat RNG.
export function govern(state, k, enemy, id) {
  const { currentTurn:t } = state;
  const home = state.cities[k.cityIds[0]];
  const stock = k.stockpiles;
  const scholars = k.research.completedTechnologyIds.length < 3;
  const danger = Object.values(state.parties).some(p=>p.status==='active' && p.ownerId===enemy && distance(p.location,home.centerHex)<=2);
  const builder = k.cityIds.length > 1 || state.seed % 3 === 0 && state.crown.level === 'regent';
  if (k.policyTurn !== t) {
    const policy = stock.popularSupport <= 22 || (builder && stock.popularSupport < 32 && !scholars) ? 'commons' :
      danger || (t < 4 && !builder) ? 'levy' : scholars && (builder || t <= 9) ? 'scholars' :
      stock.gold < 82 ? 'market' : stock.popularSupport < 40 ? 'commons' : 'levy';
    if (k.policy !== policy) return setPolicy(k.id, t, policy, id);
  }
  const bought = state.commandLog.some(c=>c.playerId === k.id && c.turn === t && c.type === 'PurchaseCityItem');
  const idle = !home.production.currentItemId;
  const todo = ['library','workshop','granary','monument'].find(key =>
    !home.buildings.includes(key) && ![home.production.currentItemId,...home.production.queue].includes(key)
    && !itemResearchError(state,k.id,key));
  if (todo && home.buildings.length < 3 && !danger && t >= 4 && (builder || t >= 9)) {
    if (!bought && stock.gold >= RULESET.items[todo].purchaseOptions.gold + 10)
      return purchaseCityItem(k.id,t,home.id,todo,'gold',id);
    if (idle && (builder || home.buildings.length < 1)) return setCityProduction(k.id,t,home.id,todo,[],id);
  }
  // Do not queue another settler before funding the centre of government.
  if (idle && builder && k.cityIds.length >= 2 && home.buildings.length >= 3 && !danger) {
    const military = k.unitIds.filter(i=>isActiveUnit(state.units[i]) && state.units[i].typeId!=='settler');
    if (military.length < 12) return setCityProduction(k.id,t,home.id,'archer',[],id);
  }
  return null;
}

export function campaign(state, k, board, enemy, paths, id) {
  const t = state.currentTurn, them = board.sides[enemy], us = board.sides[k.id];
  const cities = state.kingdoms[enemy].cityIds.map(i=>state.cities[i]);
  const siege = them.prosperity || them.score >= us.score + 6 || state.seed % 5 === 0;
  for (const [p,routes] of paths) {
    const troops = p.unitIds.filter(i=>isActiveUnit(state.units[i]));
    const targets = cities.toSorted((a,b)=>Number(isCityDefended(state,a))-Number(isCityDefended(state,b)) ||
      distance(a.centerHex,p.location)-distance(b.centerHex,p.location));
    const target = targets[0];
    const d = distance(p.location, target.centerHex);
    if (d > 3 && (!siege || troops.length < 3)) continue;
    if (d <= 3 && isCityDefended(state,target)) {
      for (const kind of ['ranged','melee']) if (validateCityAttack(state,k.id,p.id,target.id,kind).ok)
        return attackCity(k.id,t,p.id,target.id,kind,id);
    }
    if (!routes.size || !siege && d > 2 || onSite(p.location) && us.score > them.score && !them.prosperity) continue;
    const best = [...routes].filter(([key])=>distance(key,target.centerHex)<d).sort(([a,ra],[b,rb])=>
      distance(a,target.centerHex)-distance(b,target.centerHex) || ra.cost-rb.cost)[0];
    if (best) return moveParty(k.id,t,p.id,best[1].path,id);
  }
  return null;
}
