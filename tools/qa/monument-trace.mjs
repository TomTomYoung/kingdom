// node tools/qa/monument-trace.mjs > ../altchan-pages/assets/kingdom-data.js
import assert from 'node:assert/strict';
import { createInitialGameState } from '../../src/core/game-state.js';
import { HumanController } from '../../src/core/human-controller.js';
import { getCityTerritoryTiles } from '../../src/systems/city-territory.js';
import { RuleSystem } from '../../src/core/rule-system.js';
import { enableTurnFlow, pendingTurnTasks } from '../../src/core/turn-tasks.js';

const player = new HumanController('kingdom-1');
const initial = enableTurnFlow(createInitialGameState(117, { startingParty: true }));
function trace(buy) {
  let state = structuredClone(initial);
  const run = command => {
    const result = RuleSystem.execute(state, command);
    assert.ok(result.ok, result.reason);
    state = result.state;
  };
  run(player.startTurn(state));
  run(buy ? player.purchaseItem(state, 'city-1', 'monument') : player.setProduction(state, 'city-1', 'monument'));
  run(player.selectResearch(state, 'writing'));
  const rows = [];
  for (let turn = 0; turn <= 12; turn++) {
    if (turn) {
      for (const task of pendingTurnTasks(state)) run(player.skipTurnAction(state, task.id));
      run(player.endTurn(state));
      assert.equal(state.lastSettledTurn, turn);
    }
    const city = state.cities['city-1'], realm = state.kingdoms['kingdom-1'];
    rows.push({
      turn, built: city.buildings.includes('monument'), gold: realm.stockpiles.gold,
      work: city.production.progressByItem.monument ?? 0, population: city.population,
      culture: realm.progress.culture, border: city.localCultureProgress,
      land: getCityTerritoryTiles(state, city).map(tile => tile.key),
      science: realm.progress.science, writing: realm.research.completedTechnologyIds.includes('writing')
    });
  }
  return rows;
}
const runs = { produce: trace(false), buy: trace(true) };
for (const [route, turn, gold, culture] of [['produce', 5, 110, 10], ['buy', 3, 26, 12]]) {
  const first = runs[route].find(row => row.land.length >= 8);
  assert.deepEqual([first.turn, first.gold, first.culture], [turn, gold, culture]);
  assert.equal(first.built, true);
}
console.log('export const runs = ' + JSON.stringify(runs, null, 2) + ';');
