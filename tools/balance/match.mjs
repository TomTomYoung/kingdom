import assert from 'node:assert/strict';
import { createContinentGameState } from '../../src/core/continent.js';
import { enableLand } from '../../src/systems/land-system.js';
import { enableTurnFlow } from '../../src/core/turn-tasks.js';
import { RuleSystem } from '../../src/core/rule-system.js';
import { command } from '../../src/core/commands.js';
import { AIController, AI_TURN_COMMAND_LIMIT } from '../../src/core/ai-controller.js';
import { RULESET } from '../../src/core/ruleset.js';
import { isActiveUnit } from '../../src/models/party.js';
import { stages, stageHp } from '../../src/systems/frontier.js';
import { compressSave, packedSave } from '../../src/ui/large-save.js';
import { choose, profiles } from './policies.mjs';

export function start(seed, radius, count, limit) {
  const s = enableTurnFlow(enableLand(createContinentGameState(seed, {radius, count})));
  Object.assign(s.kingdoms['kingdom-1'], {controllerType:'ai', aiPolicy:'reinforcements'});
  s.scenarioObjective.turnLimit = limit;
  return step(s, command('StartTurn', s.activePlayerId, 1, {}, 'start')).state;
}

// The UI ends on the loss of seat 1. In a tournament the first surviving
// seat must be at index 0 when the engine wraps the next round. Keep the
// immutable participant list, defeated countries, armies and all logs.
export function step(s, order) {
  assert.ok(order, 'No AI decision');
  const r = RuleSystem.execute(s, order);
  assert.ok(r.ok, JSON.stringify({order, reason:r.reason}));
  const next = r.state;
  if (!next.kingdoms[next.turnOrder[0]].cityIds.length) {
    next.turnOrder = next.turnOrder.filter(id => next.kingdoms[id].cityIds.length);
    next.activePlayerIndex = next.turnOrder.indexOf(next.activePlayerId);
    assert.ok(next.activePlayerIndex >= 0);
  }
  assert.notEqual(next.gameResult?.reason, 'cities-lost');
  return r;
}

const sum = values => values.reduce((a,b) => a+b, 0);

function census(s, k, prev, events) {
  const troops = k.unitIds.map(id => s.units[id]).filter(u =>
    isActiveUnit(u) && !RULESET.unitTypes[u.typeId].civilian);
  const income = events.filter(e => e.type === 'YieldCollected' && k.cityIds.includes(e.cityId));
  const yieldOf = key => sum(income.map(e => e.breakdown.total[key]));
  const delta = key => k.stockpiles[key] - prev.stockpiles[key];
  return {
    cities:k.cityIds.length, population:sum(k.cityIds.map(id => s.cities[id].population)),
    power:k.derived.militaryPower, troops:troops.length, hp:sum(troops.map(u=>u.currentHp)),
    gold:k.stockpiles.gold, mana:k.stockpiles.mana, netGold:delta('gold'), netMana:delta('mana'),
    food:yieldOf('food'), production:yieldOf('production'), goldYield:yieldOf('gold'),
    manaYield:yieldOf('mana'), science:k.progress.science,
    tech:k.research.completedTechnologyIds.length,
  };
}

async function bytes(s) {
  const json = JSON.stringify(s), envelope = await compressSave(json);
  assert.ok(packedSave(envelope), 'CompressionStream is required');
  return {json:Buffer.byteLength(json), stored:Buffer.byteLength(envelope)};
}

export async function simulate({seed, radius, lineup, limits=[120]}) {
  assert.ok([4,6].includes(lineup.length) && lineup.every(p=>profiles.includes(p)), 'Invalid lineup');
  assert.ok(limits.length && limits.every((x,i)=>Number.isInteger(x) && x>0 && x<=1000 &&
    (!i || x>limits[i-1])), 'Limits must increase from 1 to 1000');
  let s = start(seed, radius, lineup.length, limits.at(-1));
  const ids = s.scenarioObjective.participantIds;
  const seats = Object.fromEntries(ids.map((id,i)=>[id,{
    policy:lineup[i], out:null, techTurns:{}, captures:0, damage:0, hits:0, stages:Array(stages.length).fill(0),
  }]));
  const rounds = [], attacks = [], results = {};
  let forced = 0;
  while (!s.gameResult) {
    const turn = s.currentTurn, opening = s.kingdoms, events = [], actors = [];
    let last, order, orders = 0;
    const t = performance.now();
    do {
      const id = s.activePlayerId;
      assert.ok(s.kingdoms[id].cityIds.length && !actors.includes(id), 'Eliminated or repeated turn');
      actors.push(id);
      const ai = new AIController(id);
      let n = 0;
      do {
        last = s;
        if (n === AI_TURN_COMMAND_LIMIT) forced++;
        assert.ok(n < AI_TURN_COMMAND_LIMIT*2, 'Cannot finish turn');
        order = n++ < AI_TURN_COMMAND_LIMIT ? choose(s, seats[id].policy, ai)
          : ai.nextCommand(s, {forceEnd:true});
        const r = step(s, order);
        s = r.state;
        events.push(...r.events);
        orders++;
      } while (!s.gameResult && s.currentTurn===turn && s.activePlayerId===id);
    } while (!s.gameResult && s.currentTurn===turn);
    const ms = +(performance.now()-t).toFixed(3);
    assert.ok(s.gameResult || s.currentTurn===turn+1 && s.lastSettledTurn===turn);
    for (const e of events) {
      if (e.type==='KingdomEliminated') seats[e.kingdomId].out = turn;
      if (e.type==='CityCaptured') seats[e.ownerId].captures++;
      if (e.type==='TechnologyCompleted') seats[e.kingdomId].techTurns[e.technologyId] = turn;
      if (e.type==='FrontierAssault' && e.total) {
        const k = seats[e.kingdomId];
        k.damage += e.damage;
        k.stages[e.stage] += e.damage;
        k.hits++;
        attacks.push({turn, id:e.kingdomId, stage:e.stage, damage:e.damage, left:e.hp,
          ward:e.ward, shortcut:e.shortcut, repelled:e.repelled});
      }
    }
    const row = {turn, ms, orders, actors:actors.length, settled:s.lastSettledTurn===turn,
      siege:s.frontier.siege, countries:ids.map(id=>census(s,s.kingdoms[id],opening[id],events))};
    // Replay only the last EndTurn on a fork for earlier deadlines. The
    // normal branch keeps every order and RNG state for continued play.
    if (limits.includes(turn) && !s.gameResult) {
      assert.equal(order.type, 'EndTurn');
      const fork = step({...last, scenarioObjective:{...last.scenarioObjective,turnLimit:turn}}, order).state;
      assert.equal(fork.gameResult.reason, 'turn-limit');
      results[turn] = fork.gameResult;
      row.cutoffBytes = await bytes(fork);
    }
    if (s.gameResult || turn%30===0) row.bytes = await bytes(s);
    rounds.push(row);
  }
  for (const limit of limits) results[limit] ??= s.gameResult;
  const siege = s.frontier.siege, total = siege?.total ?? 0;
  const left = !siege ? 0 : siege.hp + sum(stages.map((_,i)=>i>siege.stage ? stageHp(total,i) : 0));
  assert.equal(sum(Object.values(seats).map(k=>k.damage)), total-left);
  assert.equal(s.eventLog.filter(e=>e.type==='ScenarioFinished').length, 1);
  const realms={};
  for (const e of s.eventLog) {
    const action=e.type==='FreeCityOrder'?e.action:e.type;
    if (['envoy','levy','trade','LandmarkFound','WonderStarted','WonderLost','WonderBuilt','LevyReturned'].includes(action))
      realms[action]=(realms[action]??0)+1;
  }
  return {node:process.version, seed, radius, realms, cells:Object.keys(s.world.tiles).length, lineup,
    limits, results, seats, total, left, attacks, forced, rounds};
}
