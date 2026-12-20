import { enableFrontier } from '../systems/frontier.js';
import { createAiConquestGameState } from './scenarios.js';
import { enableTurnFlow } from './turn-tasks.js';
import { initializeUnitAbilities } from './abilities.js';
import { SeededRng } from './rng.js';
import { createParty } from '../models/party.js';
import { createUnit } from '../models/unit.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { calculateCityYields } from '../systems/yield-system.js';
import { LEVELS, LIMIT, SITES } from '../systems/crown.js';
import { Hex } from '../world/hex.js';

// Rotational symmetry preserves travel costs and starting yields. Generate
// clustered terrain separately from the combat and territory random streams.
function layOutFrontier(state) {
  const rng = new SeededRng(state.seed ^ 0x5f71409b);
  const { tiles } = state.world;
  const terrain = ['plains', 'grassland', 'grassland', 'forest', 'hills', 'arcane'];
  const mirror = ({ q, r }) => tiles[new Hex(-q, -r).key];
  for (const tile of Object.values(tiles)) {
    tile.cityId = tile.territoryCityId = tile.ownerId = null;
    if (tile.q > 0 || (!tile.q && tile.r > 0)) continue;
    const previous = tiles[new Hex(tile.q, tile.r - 1).key];
    const id = previous && previous.terrainId !== 'void' && rng.next() < .37 ? previous.terrainId : rng.pick(terrain);
    tile.terrainId = mirror(tile).terrainId = id;
  }
  if (state.crown.version === 1 || state.seed === 117) for (let q = -5; q <= 5; q++) tiles[new Hex(q, 0).key].terrainId = 'plains';
  for (const { key } of SITES) tiles[key].terrainId = 'arcane';
  for (const [index, city] of Object.values(state.cities).entries()) {
    const center = new Hex(index ? 5 : -5, 0);
    city.centerHex = center.key;
    for (const hex of Hex.range(center, 1)) {
      const tile = tiles[hex.key];
      tile.ownerId = city.ownerId; tile.territoryCityId = city.id;
      tile.terrainId = hex.r === 0 ? 'plains' : hex.r * (index ? -1 : 1) === 1 ? 'forest' : 'hills';
    }
    tiles[center.key].cityId = city.id;
    calculateCityYields(state, city);
  }
}

export function createCrownGameState(seed = 117, level = 'regent', version = 2) {
  if (![1,2].includes(version) || !Number.isSafeInteger(seed) || seed < 1 || seed > 999999 || !Object.hasOwn(LEVELS, level)) throw new Error('戦場または難易度が不正です');
  const state = enableTurnFlow(createAiConquestGameState(seed,{frontier:false}));
  state.scenarioId = 'crown';
  state.scenarioObjective.turnLimit = LIMIT;
  state.crown = { version, level, rounds: [] };
  layOutFrontier(state);
  // Opposite deployments remain equidistant from the gate. Preserve the tutorial front.
  const formation = version === 1 || seed === 117 ? 0 : new SeededRng(Math.imul(seed, 2654435761)).integer(6);
  const vanguard = [[3,0],[4,-1],[3,1],[4,0],[3,-1],[4,1]][formation];
  const wing = formation === 0 ? (seed % 2 ? [4,-2] : [2,2]) :
    [[4,-2],[3,2],[5,-2],[3,-2],[3,2],[4,-3]][formation];
  for (const [index, ownerId] of state.turnOrder.entries()) {
    const dir = index ? 1 : -1;
    const army = state.parties['party-' + (index + 1)];
    army.location = new Hex(vanguard[0] * dir, vanguard[1] * dir).key;
    army.unitIds.forEach(id => { state.units[id].location = army.location; });
    const id = 'party-' + state.nextIds.party++, location = new Hex(wing[0] * dir, wing[1] * dir).key;
    const k = state.kingdoms[ownerId];
    if (version === 2) { k.policy = 'commons'; k.policyTurn = 0; }
    k.stockpiles.mana = 10;
    const ids = ['warrior', 'archer'].map(type => {
      const uid = 'unit-' + state.nextIds.unit++, unit = createUnit(uid, ownerId, type, location);
      unit.partyId = id; state.units[uid] = unit; k.unitIds.push(uid);
      initializeUnitAbilities(state, unit);
      return uid;
    });
    state.parties[id] = createParty(id, ownerId, ids, location);
    updateDerivedCapabilities(k, state);
  }
  return enableFrontier(state);
}
