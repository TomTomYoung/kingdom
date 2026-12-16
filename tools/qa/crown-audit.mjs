// Fixed sample for comparing opening initiative and victory routes across editions.
// node tools/qa/crown-audit.mjs [--legacy] [--reverse] [--part=0..7]
import assert from 'node:assert/strict';
import { createCrownGameState } from '../../src/core/crown-scenario.js';
import { RuleSystem } from '../../src/core/rule-system.js';
import { HumanController } from '../../src/core/human-controller.js';
import { runAiTurn } from '../../src/core/ai-controller.js';
import { crownHistory, crownBreakdown, crownBoard } from '../../src/systems/crown.js';

const version = process.argv.includes('--legacy') ? 1 : 2;
const reverse = process.argv.includes('--reverse');
const part = process.argv.find(arg => arg.startsWith('--part='))?.split('=')[1];
const spread = [
  80004, 460837, 214881, 787425, 578274, 553239, 659069, 832264, 959988, 761871,
  520694, 892442, 499806, 166109, 647207, 262810, 64962, 634018, 937693, 701133,
  53244, 486370, 527789, 896258, 323520, 814954, 602953, 431206, 760336, 952371,
  329323, 34351, 673618, 689681, 864744, 452245, 605111, 457805, 145005, 870444,
  636737, 362491, 138312, 154767, 459395, 508430, 202761, 573073, 728569, 909054,
  799852, 750921, 592853, 791604, 437086, 56551, 114810, 109166, 489314, 241754,
  634171, 226027, 544154, 768589, 844619, 403230, 106605, 380739, 861796, 43239,
  47100, 594213, 53529, 799738, 459236, 640402, 178820, 307799, 860640, 781713,
  966823, 392292, 145691, 805061, 17952, 369096, 170757, 156179, 450050, 466793,
  185647, 466706, 897641, 868988, 799259, 493854, 468022, 406494, 559800, 226998,
];
const seeds = reverse ? spread : [...spread, ...Array.from({length:100}, (_,i) => i+10001)];
if (part !== undefined) assert.ok(Number.isInteger(+part) && +part >= 0 && +part * 25 < seeds.length);
for (const seed of part === undefined ? seeds : seeds.slice(part*25,part*25+25)) {
  for (const level of ['regent','sovereign']) {
    let s = createCrownGameState(seed,level,version);
    if (reverse) {
      s.turnOrder.reverse();
      s.activePlayerId = s.turnTasks.playerId = s.turnOrder[0];
    }
    Object.assign(s.kingdoms['kingdom-1'],{controllerType:'ai', aiPolicy:'reinforcements'});
    const start = RuleSystem.execute(s,new HumanController(s.activePlayerId).startTurn(s));
    assert.ok(start.ok,start.reason);
    s = start.state;
    for (let i=0; !s.gameResult && i<60; i++) {
      const result = runAiTurn(s);
      assert.ok(result.ok,result.reason);
      s = result.state;
    }
    assert.ok(s.gameResult);
    const win = s.turnOrder.indexOf(s.gameResult.winnerId);
    const prior = crownHistory(s).slice(0, -1);
    const gap = prior.some(([a,b]) => Math.abs(a-b) >= 6);
    const comeback = win >= 0 && prior.some(h => h[1-win] - h[win] >= 6);
    const board = crownBoard(s);
    console.log(JSON.stringify({version, reverse, seed, level, win, turn:s.currentTurn, reason:s.gameResult.reason,
      gap, comeback, gate:crownBreakdown(s)[1].points,
      builders:s.turnOrder.filter(id => board.sides[id].feats.includes(2)).length,
      engineers:s.turnOrder.filter(id => s.kingdoms[id].research.completedTechnologyIds.includes('engineering')).length}));
  }
}
