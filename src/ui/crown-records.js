import { LEVELS, LIMIT, FEATS, crownHistory, isCrown } from '../systems/crown.js';

const keyFor = version => version === 2 ? 'kingdom-crown-honours-v2' : 'kingdom-crown-honours-v1';
export const HONOURS = {
  speed: ['疾風', '12ターン以内に勝利'],
  rally: ['大逆転', '名声で6点以上離されてから勝利'],
  all: ['三冠', '三聖域を同時に確保して勝利'],
  builder: ['黄金時代', '国家の偉業を全て達成して勝利'],
  conquest: ['征服王', '全都市を制圧して勝利'],
  sovereign: ['覇王越え', '難易度「覇王」で勝利'],
};

// Only a completed live match can advance local records. These cosmetic
// unlocks never enter the simulation, replay stream or game save.
export function readHonours(storage, version = 1) {
  const best = {}, medals = [];
  try {
    const data = JSON.parse(storage?.getItem(keyFor(version)) ?? '{}');
    for (const level of Object.keys(LEVELS)) {
      const record = data?.best?.[level];
      if (Number.isInteger(record?.turn) && record.turn >= 1 && record.turn <= LIMIT &&
          Number.isInteger(record.seed) && record.seed >= 1 && record.seed <= 999999) {
        best[level] = { turn: record.turn, seed: record.seed };
      }
    }
    if (Array.isArray(data?.medals)) for (const id of Object.keys(HONOURS)) if (data.medals.includes(id)) medals.push(id);
  } catch { /* Reading local records must never prevent a match. */ }
  return { best, medals };
}

export function recordVictory(state, records, storage) {
  if (!isCrown(state) || state.gameResult?.winnerId !== state.turnOrder[0]) return { records, gained: [], fastest: false };
  const { level, rounds } = state.crown, turn = state.gameResult.turn, hero = state.turnOrder[0];
  const earned = {
    speed: turn <= 12,
    rally: crownHistory(state).some(([you, them]) => them - you >= 6),
    all: rounds.some(r => r.owners.every(id => id === hero)),
    builder: rounds.flatMap(r => r.feats[hero]).length === FEATS.length,
    conquest: state.gameResult.reason === 'cities-controlled',
    sovereign: level === 'sovereign',
  };
  const gained = Object.keys(HONOURS).filter(id => earned[id] && !records.medals.includes(id));
  const fastest = !records.best[level] || records.best[level].turn > turn;
  if (!fastest && !gained.length) return { records, gained, fastest };
  const updated = { medals: [...records.medals, ...gained], best: { ...records.best } };
  if (fastest) updated.best[level] = { turn, seed: state.seed };
  let saved = false;
  try {
    if (storage) { storage.setItem(keyFor(state.crown.version), JSON.stringify(updated)); saved = true; }
  } catch { /* Keep the records for this session. */ }
  return { records: updated, gained, fastest, saved };
}
