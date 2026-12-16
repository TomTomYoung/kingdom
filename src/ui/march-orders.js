import { planMarch } from '../systems/movement-system.js';
import { mapIntel } from './atlas.js';

// A destination is a UI hint. Rebuild the route on the live board before
// every order, including after a previous party moved during the same click.
export function marchOrders(state, player, destinations) {
  if (!destinations.size || state.gameResult || state.activePlayerId !== player) return [];
  const { threats } = mapIntel(state,player,null,true);
  const orders = [];
  for (const [id,goal] of destinations) {
    const p = state.parties[id];
    if (!p || p.ownerId !== player || p.status !== 'active' || p.hasMoved || p.hasAttacked ||
        p.activationState !== 'ready' || p.location === goal || p.restOrder) continue;
    const path = planMarch(state,p,goal)?.prefix;
    if (!path?.length || threats.has(p.location) || path.some(key => threats.has(key))) continue;
    orders.push({id, path});
  }
  return orders;
}
