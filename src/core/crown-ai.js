import { revised } from '../systems/council.js';
import { govern, campaign } from './crown-strategy.js';
import { SITES, crownBoard, garrison, reliefAmount, siteControl } from '../systems/crown.js';
import { attackParty, issueEdict, moveParty, setCityProduction, purchaseCityItem } from './commands.js';
import { validatePartyAttack } from '../systems/combat-system.js';
import { getReachablePartyPaths } from '../systems/movement-system.js';
import { participatingUnits } from '../systems/combat-attacks.js';
import { isCityDefended } from '../models/city-defense.js';
import { Hex } from '../world/hex.js';

const distance = (a, b) => Hex.fromKey(a).distance(Hex.fromKey(b));
const onSite = key => SITES.some(site => site.key === key);

// Knights rely on the existing siege strategy. Kings occupy two sites.
// Sovereigns contest all three, relieve threatened cities and focus fire.
// All three use identical resources, movement, damage and visibility.
export function crownTactics(state, playerId, commandId) {
  const { level } = state.crown;
  const smart = level === 'sovereign';
  const board = crownBoard(state);
  const k = state.kingdoms[playerId], enemy = state.turnOrder.find(id => id !== playerId);
  if (revised(state) && level !== 'scout') {
    const command = govern(state,k,enemy,commandId);
    if (command) return command;
  }
  if (board.sides[playerId].seals) {
    const healing = reliefAmount(state, playerId);
    const choice = revised(state) && level !== 'scout' ?
      healing >= (smart ? 60 : 100) ? 'relief' :
      k.research.completedTechnologyIds.length < 3 && (k.stockpiles.mana < 8 || k.stockpiles.gold >= 60) ? 'academy' : 'treasury'
      : smart && healing >= 48 ? 'relief' :
      smart && !board.sides[playerId].feats.includes(1) && k.research.completedTechnologyIds.length < 2 ? 'academy' : 'treasury';
    return issueEdict(playerId, state.currentTurn, choice, commandId);
  }
  if (level === 'scout') return null;
  const armies = Object.values(state.parties).filter(p => p.status === 'active');
  const enemies = armies.filter(p => p.ownerId === enemy);
  const available = armies.filter(p => p.ownerId === playerId && p.activationState === 'ready'
    && p.attacksRemaining > 0 && participatingUnits(state, p).length && !p.unitIds.some(id => state.units[id].typeId === 'settler'));
  const critical = new Set();
  if (smart || revised(state)) for (const site of SITES) {
    const { holder, force } = siteControl(state, site);
    if (!holder || !force[enemy]) continue;
    for (const p of available) {
      if (distance(p.location, site.key) !== 1) continue;
      const remaining = force[playerId] - participatingUnits(state,p).reduce((n,u) => n + u.currentHp, 0);
      if (force[playerId] >= force[enemy] && remaining <= force[enemy]) critical.add(p.id);
    }
  }
  const vacant = SITES.filter(site => !garrison(state, site.key));
  const held = SITES.filter(site => garrison(state, site.key)?.ownerId === playerId);
  const paths = new Map(available.map(p => [p, getReachablePartyPaths(state, p)]));
  const advance = (p, route) => moveParty(playerId, state.currentTurn, p.id, route.path, commandId);
  const homeDistance = key => Math.min(...k.cityIds.map(id => distance(key, state.cities[id].centerHex)));
  const inDanger = smart && enemies.some(p => homeDistance(p.location) <= 2);

  // Do not let a scoring opportunity distract from an immediately open city.
  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== enemy || isCityDefended(state, city)) continue;
    for (const [party, routes] of paths) if (routes.has(city.centerHex)) return advance(party, routes.get(city.centerHex));
  }
  if (revised(state)) {
    const order = campaign(state,k,board,enemy,paths,commandId);
    if (order) return order;
  }
  if (held.length < (smart ? 3 : 2)) {
    const choices = [];
    for (const [party, routes] of paths) {
      if (onSite(party.location)) continue;
      for (const site of vacant) if (routes.has(site.key)) {
        const threat = enemies.filter(e => distance(e.location, site.key) <= 2).length;
        const score = party.unitIds.length + threat * (smart ? 3 : -1) - routes.get(site.key).cost;
        choices.push({ party, route: routes.get(site.key), score });
      }
    }
    const best = choices.sort((a, b) => b.score - a.score)[0];
    if (best) return advance(best.party, best.route);
  }
  if (smart) {
    // Buy a mobile reserve before the slower settler programme. A deployed
    // reserve can later free the main force from a stalemate on the frontier.
    const home = state.cities[k.cityIds[0]];
    const purchases = state.commandLog.some(c => c.type === 'PurchaseCityItem' && c.playerId === playerId && c.turn === state.currentTurn);
    if (state.currentTurn <= 3 && !home.production.currentItemId) return setCityProduction(playerId, state.currentTurn, home.id, 'archer', [], commandId);
    if (state.currentTurn <= 2 && !purchases && k.stockpiles.gold >= 48 && !armies.some(p => p.location === home.centerHex)) {
      return purchaseCityItem(playerId, state.currentTurn, home.id, 'warrior', 'gold', commandId);
    }
    const plans = [];
    for (const party of available) for (const target of enemies) {
      const hp = target.unitIds.reduce((n, id) => n + state.units[id].currentHp, 0);
      const site = SITES.findIndex(s => s.key === target.location);
      const denial = site < 0 ? 0 : board.sites[site].streak % 3 === 2 ? 110 : 60;
      const priority = denial + (homeDistance(target.location) <= 2 ? 100 : 0) + (hp <= 40 ? 100 : 2000 / hp);
      for (const targeting of [{}, ...['left', 'center', 'right'].map(targetColumn => ({ attackId: 'pierce', targetColumn }))]) {
        const check = validatePartyAttack(state, party, target, 'ranged', targeting);
        if (!check.ok) continue;
        const score = priority + 18 * (check.targeting.targets.length - 1) + (check.targeting.primary.currentHp <= 32 ? 32 : 0);
        plans.push({ score, command: attackParty(playerId, state.currentTurn, party.id, target.id, 'ranged', commandId, targeting) });
      }
    }
    // Advance and fire in the same activation. A party cannot vacate its
    // scoring post solely to take a shot. Reinforce a close contest first.
    const relief = [];
    for (const [party, routes] of paths) {
      if (onSite(party.location) || critical.has(party.id) || !routes.size) continue;
      for (const site of SITES) {
        const holder = garrison(state, site.key);
        if (!holder || distance(party.location, site.key) <= 1) continue;
        const adjoin = [...routes].filter(([key]) => distance(key, site.key) === 1);
        if (!adjoin.length) continue;
        const friendly = holder.ownerId === playerId;
        if (friendly && !enemies.some(p => distance(p.location, site.key) <= 1)) continue;
        const { force } = siteControl(state, site);
        const strength = participatingUnits(state,party).reduce((n,u) => n + u.currentHp, 0);
        if (force[playerId] > force[enemy] || (!friendly && strength + force[playerId] < force[enemy] * .5)) continue;
        const score = (friendly ? 2 : 4) + party.unitIds.length;
        relief.push({ party, route: adjoin.sort((a,b) => a[1].cost - b[1].cost)[0][1], score });
      }
    }
    const support = relief.sort((a,b) => b.score - a.score)[0];
    if (support) return advance(support.party, support.route);
    const shot = plans.sort((a, b) => b.score - a.score).find(plan => {
      const p = state.parties[plan.command.payload.attackerPartyId];
      return critical.has(p.id) || plan.score >= 130 || onSite(p.location) || !p.movementRemaining || inDanger || !vacant.length
        || SITES.some(s => garrison(state,s.key)?.ownerId === enemy && distance(p.location,s.key) <= 1);
    });
    if (shot) return shot.command;
  }
  // Assign spare armies to separate fronts. Only move if strictly closer.
  // Holding a scoring tile never prevents firing, healing or using abilities.
  const assignments = [];
  for (const [party, routes] of paths) {
    if (onSite(party.location) || critical.has(party.id) || !routes.size) continue;
    const fronts = vacant.map(s => s.key);
    if (smart && !fronts.length) fronts.push(...SITES.filter(s => garrison(state,s.key)?.ownerId === enemy).map(s => s.key));
    const goals = inDanger ? enemies.filter(p => homeDistance(p.location) <= 2).map(p => p.location) :
      held.length < (smart ? 3 : 2) ? fronts : [];
    for (const target of goals) {
      const before = distance(party.location, target);
      for (const [key, route] of routes) {
        const after = distance(key, target);
        if (after >= before) continue;
        const crowded = available.some(p => p !== party && distance(p.location, target) <= after);
        const score = 4 * (before - after) - 2 * after - route.cost - (crowded ? 4 : 0);
        assignments.push({ party, route, score });
      }
    }
  }
  const best = assignments.sort((a, b) => b.score - a.score)[0];
  if (best) return advance(best.party, best.route);
  return null;
}

export const holdingSite = (state, party) => state.scenarioId === 'crown' && onSite(party.location);
