import { executeAiStep, AI_TURN_COMMAND_LIMIT } from './ai-controller.js';

// Keep exactly the same command boundaries for a worker, time-sliced
// fallback and replay. A mid-turn save resumes the existing order count.
export function* continentRound(initial) {
  if (initial.scenarioId!=='continent') throw Error('大陸戦の手番ではありません');
  let state=initial;
  const turn=state.currentTurn;
  while (!state.gameResult && state.currentTurn===turn && state.kingdoms[state.activePlayerId].controllerType==='ai') {
    const owner=state.activePlayerId;
    let count=state.commandLog.filter(c=>c.playerId===owner && c.turn===turn).length;
    yield owner;
    do {
      const result=executeAiStep(state,{forceEnd:count>=AI_TURN_COMMAND_LIMIT});
      if (!result.ok) throw Error(result.reason);
      state=result.state;
      count++;
      yield null;
    } while (!state.gameResult && state.activePlayerId===owner && state.currentTurn===turn);
  }
  return state;
}
