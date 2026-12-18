import { revised, policies } from './council.js';
// One entry per completed round. Scores, streaks and unspent seals are derived,
// so a save never has two conflicting balances for the same reward.
import { cancelPartyRest } from './party-care.js';
import { Hex } from '../world/hex.js';
import { participatingUnits } from './combat-attacks.js';
import { isActiveUnit } from '../models/party.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';

export const GOAL = 24, LIMIT = 30;
export const goalFor = state => revised(state) ? 36 : GOAL;
export const sealTurns = [4, 9, 14, 19, 24, 29];
export const LEVELS = { scout: '騎士', regent: '国王', sovereign: '覇王' };
export const SITES = [
  { key: '1,-3,2', name: '白銀の塔', stat: 'science', amount: 2, gift: '科学 +2', color: '#94e9ff' },
  { key: '0,0,0', name: '黄金の門', stat: 'gold', amount: 8, gift: '金貨 +8', color: '#ffda76' },
  { key: '-1,3,-2', name: '星詠の泉', stat: 'mana', amount: 4, gift: '魔力 +4', color: '#e6adff' },
];
export const FEATS = [
  { name: '第二の都', goal: '2都市を領有', test: (k) => k.cityIds.length >= 2 },
  { name: '学術の都', goal: '技術を2つ習得', test: (k) => k.research.completedTechnologyIds.length >= 2 },
  { name: '大建築', goal: '1都市に建物3棟', test: (k, s) => k.cityIds.some(id => s.cities[id].buildings.length >= 3) },
];
export const EDICTS = {
  treasury: { name: '臨時徴税', description: '金貨 +84。すぐに増援を購入できます。' },
  academy: { name: '賢者招集', description: '科学 +14、魔力 +10。科学は次の研究精算で配分します。' },
  relief: { name: '全軍救護', description: '生存する味方全員の HP を最大24回復します。' },
};
export const isCrown = state => state.scenarioId === 'crown';
export function garrison(state, key) {
  return Object.values(state.parties).find(p => p.status === 'active' && p.location === key && participatingUnits(state, p).length);
}

export function partyForce(state, party) {
  return participatingUnits(state, party).reduce((sum, unit) => sum + unit.currentHp, 0);
}

// A single scout cannot collect under an adjacent, stronger army. Both
// kingdoms use living soldiers' current HP and the same one-hex radius.
export function siteControl(state, site) {
  const holder = garrison(state, site.key)?.ownerId ?? null;
  const force = Object.fromEntries(state.turnOrder.map(id => [id, 0]));
  const center = Hex.fromKey(site.key);
  for (const party of Object.values(state.parties)) {
    if (party.status !== 'active' || center.distance(Hex.fromKey(party.location)) > 1) continue;
    force[party.ownerId] += partyForce(state, party);
  }
  // Dislodge even a surviving garrison by massing a full extra company around it.
  const opponent = state.turnOrder.find(id => id !== holder);
  if (revised(state) && holder && force[opponent] >= force[holder] + 80) {
    return { holder, force, contested: false, encircled: true, owner: opponent };
  }
  const contested = !!holder && state.turnOrder.some(id => id !== holder && force[id] >= force[holder]);
  return { holder, force, contested, owner: contested ? null : holder };
}

function emptyBoard(ids, state) {
  return {
    revised: revised(state), turn: 0,
    sides: Object.fromEntries(ids.map(id => [id, { score: 0, feats: [], seals: 0 }])),
    sites: SITES.map(() => ({ owner: null, streak: 0, points: 0 })),
  };
}

const earned = score => Math.min(3, Math.floor(score / 6));
function addRound(board, round) {
  board.turn++;
  const previous = Object.fromEntries(Object.entries(board.sides).map(([id, side]) => [id, side.score]));
  board.sites = round.owners.map((owner, i) => {
    const previous = board.sites[i];
    const streak = !owner ? 0 : owner === previous.owner ? previous.streak + 1 : 1;
    const points = !owner ? 0 : streak % 3 === 0 ? (board.revised ? 2 : 3) : 1;
    if (owner) board.sides[owner].score += points;
    return { owner, streak, points };
  });
  for (const [id, side] of Object.entries(board.sides)) {
    side.feats.push(...round.feats[id]);
    side.score += round.feats[id].length * 3;
    if (board.revised) {
      if (sealTurns.includes(board.turn)) side.seals++;
      side.prosperity = round.prosperity?.includes(id) ? (side.prosperity ?? 0) + 1 : 0;
    } else side.seals += earned(side.score) - earned(previous[id]);
  }
  if (board.revised) for (const [id, side] of Object.entries(board.sides)) {
    const other = Object.keys(board.sides).find(key => key !== id);
    if (!side.rallied && board.sides[other].score - side.score >= 6) {
      side.seals++; side.rallied = true;
    }
  }
  return board;
}

export function crownHistory(state) {
  const board = emptyBoard(state.turnOrder, state);
  return state.crown.rounds.map(round => {
    addRound(board, round);
    return state.turnOrder.map(id => board.sides[id].score);
  });
}

export function crownBreakdown(state) {
  const board = emptyBoard(state.turnOrder, state);
  const rows = SITES.map(site => ({ name: site.name, points: [0, 0] }));
  for (const round of state.crown.rounds) {
    addRound(board, round);
    board.sites.forEach(({ owner, points }, index) => {
      if (owner) rows[index].points[state.turnOrder.indexOf(owner)] += points;
    });
  }
  const points = state.turnOrder.map((id, side) => board.sides[id].score - rows.reduce((sum, row) => sum + row.points[side], 0));
  return [...rows, { name: '国家の偉業', points }];
}

export function crownBoard(state) {
  const board = state.crown.rounds.reduce(addRound, emptyBoard(state.turnOrder, state));
  for (const cmd of state.commandLog) if (cmd.type === 'IssueEdict') board.sides[cmd.playerId].seals--;
  return board;
}

export function prosperityNeeds(state, id) {
  const k = state.kingdoms[id];
  return [k.cityIds.length >= 2, k.research.completedTechnologyIds.length >= 3,
    k.cityIds.some(key => state.cities[key].buildings.length >= 3), k.stockpiles.popularSupport >= 30];
}

export function forecastCrown(state) {
  const board = crownBoard(state);
  const controls = SITES.map(site => siteControl(state, site));
  const owners = controls.map(control => control.owner);
  const feats = {};
  for (const [id, side] of Object.entries(board.sides)) {
    feats[id] = FEATS.flatMap((feat, i) => !side.feats.includes(i) && feat.test(state.kingdoms[id], state) ? [i] : []);
  }
  const round = { owners, feats };
  if (revised(state)) round.prosperity = state.turnOrder.filter(id => prosperityNeeds(state, id).every(Boolean));
  const next = addRound(structuredClone(board), round);
  return { board, round, next, controls };
}

// Only the last player's committed EndTurn settles sites. Conquest can end
// a game earlier. Both sides score simultaneously, including the final round.
export function settleCrown(state, events) {
  const { board, round, next } = forecastCrown(state);
  state.crown.rounds.push(round);
  next.sites.forEach(({ owner, streak, points }, i) => {
    if (!owner) return;
    const site = SITES[i], k = state.kingdoms[owner];
    (site.stat === 'science' ? k.progress : k.stockpiles)[site.stat] += site.amount;
    events.push({ type: 'SiteHeld', kingdomId: owner, site: i, streak, points, turn: state.currentTurn });
  });
  for (const [id, side] of Object.entries(next.sides)) {
    const prior = board.sides[id];
    for (const feat of round.feats[id]) events.push({ type: 'CrownFeat', kingdomId: id, feat, points: 3, turn: state.currentTurn });
    if (side.rallied && !prior.rallied) events.push({type:'Rallied', kingdomId:id, turn:state.currentTurn});
    if (side.prosperity === 1) events.push({type:'ProsperityReady', kingdomId:id, turn:state.currentTurn});
    if (side.seals > prior.seals) {
      events.push({ type: 'SealEarned', kingdomId: id, amount: side.seals - prior.seals, turn: state.currentTurn });
    }
    updateDerivedCapabilities(state.kingdoms[id], state);
  }
}

export function crownOutcome(state) {
  const [a, b] = state.turnOrder, { sides } = crownBoard(state);
  const x = sides[a].score, y = sides[b].score;
  const deadline = state.crown.rounds.length >= LIMIT;
  const thriving = [a,b].filter(id => sides[id].prosperity >= 2);
  if (thriving.length) {
    const winnerId = thriving.length === 1 ? thriving[0] : x === y ? null : x > y ? a : b;
    return { outcome: winnerId ? 'victory' : 'draw', winnerId, reason: 'prosperity', turn: state.currentTurn };
  }
  if (!deadline && (Math.max(x, y) < goalFor(state) || x === y)) return null;
  return { outcome: x === y ? 'draw' : 'victory', winnerId: x === y ? null : x > y ? a : b,
    reason: 'renown', turn: state.currentTurn };
}

export function reliefAmount(state, playerId) {
  return state.kingdoms[playerId].unitIds.map(id => state.units[id]).filter(isActiveUnit)
    .reduce((sum, unit) => sum + Math.min(24, unit.maxHp - unit.currentHp), 0);
}

export function issueEdict(state, playerId, choice, events) {
  if (!isCrown(state) || !Object.hasOwn(EDICTS, choice)) return 'この王令は使えません';
  if (crownBoard(state).sides[playerId].seals < 1) return '王印がありません';
  const k = state.kingdoms[playerId];
  if (choice === 'treasury') k.stockpiles.gold += 84;
  if (choice === 'academy') { k.progress.science += 14; k.stockpiles.mana += 10; }
  if (choice === 'relief') {
    if (!reliefAmount(state, playerId)) return '負傷者がいません';
    for (const unit of k.unitIds.map(id => state.units[id]).filter(isActiveUnit)) {
      const hp = Math.min(24, unit.maxHp - unit.currentHp);
      if (!hp) continue;
      unit.hp = unit.currentHp += hp;
      events.push({ type: 'EdictRecovery', unitId: unit.id, hp });
    }
    for (const party of Object.values(state.parties)) {
      if (party.ownerId !== playerId || !party.restOrder) continue;
      if (revised(state) && party.morale < 100) continue;
      if (!party.unitIds.map(id => state.units[id]).some(u => isActiveUnit(u) && u.currentHp < u.maxHp)) {
        cancelPartyRest(party, events, '全軍救護で全快したため');
      }
    }
  }
  updateDerivedCapabilities(k, state);
  events.push({ type: 'EdictIssued', kingdomId: playerId, choice });
  return null;
}

export function validateCrownSave(state) {
  const fail = () => { throw new Error('セーブデータが不正です: crown'); };
  const orders = state.commandLog.filter(cmd => cmd.type === 'SetPolicy');
  if (!revised(state) && (orders.length || Object.values(state.kingdoms).some(k => Object.hasOwn(k,'policy') || Object.hasOwn(k,'policyTurn')))) fail();
  const uses = state.commandLog.filter(cmd => cmd.type === 'IssueEdict');
  if (!isCrown(state)) {
    if (Object.hasOwn(state, 'crown') || uses.length) fail();
    return;
  }
  const c = state.crown, ids = state.turnOrder;
  if (![1,2].includes(c?.version) || typeof c.level !== 'string' || !Object.hasOwn(LEVELS, c.level)
    || !Number.isInteger(state.seed) || state.seed < 1 || state.seed > 999999
    || state.activeAbilityVersion !== 3 || state.aiExpansionVersion !== 1 || state.aiInfrastructureVersion !== 1
    || !Array.isArray(c.rounds) || state.turnFlowVersion !== 1 || state.cityDefenseVersion !== 3 || state.researchVersion !== 1
    || state.scenarioObjective?.type !== 'control-cities' || state.scenarioObjective.turnLimit !== LIMIT
    || ids.length !== 2 || ids[0] !== 'kingdom-1' || ids[1] !== 'kingdom-2'
    || state.kingdoms[ids[1]].controllerType !== 'ai' || state.kingdoms[ids[1]].aiPolicy !== 'reinforcements'
    || SITES.some(site => !state.world.tiles[site.key] || state.world.tiles[site.key].cityId || state.world.tiles[site.key].terrainId === 'void')
    || c.rounds.length !== state.currentTurn - (['renown','prosperity'].includes(state.gameResult?.reason) ? 0 : 1)) fail();
  if (revised(state)) {
    for (const id of ids) {
      let policy = 'commons', turn = 0;
      for (const cmd of orders.filter(o => o.playerId === id)) {
        if (cmd.turn <= turn || typeof cmd.payload.choice !== 'string' || !Object.hasOwn(policies,cmd.payload.choice)
          || Object.keys(cmd.payload).length !== 1 || policy === cmd.payload.choice) fail();
        turn = cmd.turn; policy = cmd.payload.choice;
      }
      if (state.kingdoms[id].policy !== policy || state.kingdoms[id].policyTurn !== turn) fail();
    }
  }
  const board = emptyBoard(ids, state);
  const prosperity = state.eventLog.filter(e => e.type === 'ProsperityReady');
  let ready = 0;
  const awards = state.eventLog.filter(e => e.type === 'SiteHeld' || e.type === 'CrownFeat');
  const issued = state.eventLog.filter(e => e.type === 'EdictIssued');
  if (issued.length !== uses.length || issued.some((e,i) => e.turn !== uses[i].turn || e.kingdomId !== uses[i].playerId
    || e.choice !== uses[i].payload.choice)) fail();
  let index = 0;
  for (let turn = 1; turn <= state.currentTurn; turn++) {
    for (const cmd of uses.filter(cmd => cmd.turn === turn)) {
      if (typeof cmd.payload.choice !== 'string' || !Object.hasOwn(EDICTS, cmd.payload.choice) || --board.sides[cmd.playerId].seals < 0) fail();
    }
    const round = c.rounds[turn - 1];
    if (turn > c.rounds.length) break;
    if (!Array.isArray(round?.owners) || round.owners.length !== SITES.length
      || round.owners.some(id => id !== null && !ids.includes(id)) || !round.feats) fail();
    for (const id of ids) {
      const feats = round.feats[id];
      if (!Array.isArray(feats) || new Set(feats).size !== feats.length
        || feats.some(i => !Number.isInteger(i) || !FEATS[i] || board.sides[id].feats.includes(i))) fail();
    }
    if (revised(state)) {
      const list = round.prosperity;
      if (!Array.isArray(list) || new Set(list).size !== list.length || list.some(id => !ids.includes(id))) fail();
      if (turn === state.currentTurn && ids.some(id => list.includes(id) !== prosperityNeeds(state,id).every(Boolean))) fail();
    } else if (Object.hasOwn(round,'prosperity')) fail();
    addRound(board, round);
    for (const id of ids) if (board.sides[id].prosperity === 1) {
      const e = prosperity[ready++];
      if (e?.turn !== turn || e.kingdomId !== id) fail();
    }
    if (revised(state) && ids.some(id => board.sides[id].prosperity &&
      (board.sides[id].feats.length < 3 || turn < state.currentTurn && board.sides[id].prosperity >= 2))) fail();
    board.sites.forEach(({owner, streak, points}, site) => {
      if (!owner) return;
      const e = awards[index++];
      if (e?.type !== 'SiteHeld' || e.kingdomId !== owner || e.site !== site || e.streak !== streak || e.points !== points || e.turn !== turn) fail();
    });
    for (const id of ids) for (const feat of round.feats[id]) {
      const e = awards[index++];
      if (e?.type !== 'CrownFeat' || e.kingdomId !== id || e.feat !== feat || e.points !== 3 || e.turn !== turn) fail();
    }
    const [x, y] = ids.map(id => board.sides[id].score);
    if (turn < state.currentTurn && x !== y && Math.max(x, y) >= goalFor(state)) fail();
  }
  if (ready !== prosperity.length || awards.length !== index) fail();
}
