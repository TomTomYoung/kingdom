// A headless matchup sweep. The only fixture changes are the controller
// for kingdom-1 and the active side's policy. Rules and resources are shared.
import assert from 'node:assert/strict';
import { createCrownGameState } from '../../src/core/crown-scenario.js';
import { RuleSystem } from '../../src/core/rule-system.js';
import { HumanController } from '../../src/core/human-controller.js';
import { restoreGameState, serializeGameState } from '../../src/core/game-state.js';
import { runAiTurn } from '../../src/core/ai-controller.js';
import { crownHistory, LEVELS } from '../../src/systems/crown.js';

const seeds = [117, 333, 699, 240, 1007, 2481, 774, 329, 395, 3024];
const summary = {};
for (const first of ['regent','sovereign']) for (const second of Object.keys(LEVELS)) {
  const tally = summary[first + '/' + second] = { first: 0, second: 0, draw: 0 };
  for (const seed of seeds) {
    let s = createCrownGameState(seed, second);
    const [a] = s.turnOrder;
    Object.assign(s.kingdoms[a], { controllerType: 'ai', aiPolicy: 'reinforcements' });
    s = RuleSystem.execute(s, new HumanController(a).startTurn(s)).state;
    while (!s.gameResult) {
      s.crown.level = s.activePlayerId === a ? first : second;
      const result = runAiTurn(s);
      assert.ok(result.ok, result.reason);
      assert.ok(result.commands.length > 0 && result.commands.length < 128);
      s = restoreGameState(serializeGameState(result.state));
    }
    const winner = !s.gameResult.winnerId ? 'draw' : s.gameResult.winnerId === a ? 'first' : 'second';
    tally[winner]++;
    console.log(first, second, seed, s.currentTurn, winner, s.gameResult.reason, crownHistory(s).at(-1));
  }
}
console.log(JSON.stringify(summary, null, 2));
