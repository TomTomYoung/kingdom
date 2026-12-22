import { enableFieldOrders } from '../systems/field-movement.js';
import { RuleSystem } from './rule-system.js';
import { migrateAndValidateSave } from './save-validation.js';
import { initializeDungeon } from '../systems/sorties.js';

// Rebuild the interleaved command stream, including AI orders generated
// inside EndTurn / AdvanceChronicle. Do not apply derived events as commands.
// Use only the pre-survey (or separately validated v1) initial conditions.
export function verifySortieReplay(state) {
  // A worker receives only the current turn's events. Derive the global
  // offset from the merged log rather than a worker-local array length.
  const d=state.unified ? {...state.unified.origin,eventOffset:state.eventLog.findIndex(e=>e.type==='DungeonDiscovered')} : state.chronicle.dungeon;
  const check=value=>{if(!value)throw Error('セーブデータが不正です: chronicle.dungeon の履歴');};
  try {
    for(const [n,log] of [[d.commandOffset,state.commandLog],[d.eventOffset,state.eventLog]])
      check(Number.isSafeInteger(n)&&n>=0&&n<=log.length);
    let copy=JSON.parse(d.checkpoint);
    const old=copy.chronicle.dungeon;
    check((!old||old.version===1)&&copy.seed===state.seed&&copy.turnFlowVersion===1);
    copy.commandLog=state.commandLog.slice(0,d.commandOffset);
    copy.eventLog=state.eventLog.slice(0,d.eventOffset);
    migrateAndValidateSave(copy);
    if(old)initializeDungeon(copy);
    else check(state.commandLog[d.commandOffset]?.type==='Expedition'&&state.commandLog[d.commandOffset].payload.action==='survey');
    let cursor=d.eventOffset;
    for(const cmd of state.commandLog.slice(d.commandOffset)){
      if (state.unified && copy.commandLog.length===d.ordersOffset) enableFieldOrders(copy);
      const legacyTraining=state.unified && copy.commandLog.length<(d.deploymentOffset??Infinity);
      const result=RuleSystem.execute(copy,cmd,{legacyTraining});
      check(result.ok);
      copy=result.state;
      for(const e of copy.eventLog.slice(copy.eventLog.length-result.events.length))
        check(JSON.stringify(e)===JSON.stringify(state.eventLog[cursor++]));
      // The campaign has no rules that read past events. Avoid repeatedly
      // cloning large terrain-yield logs on long playthroughs.
      copy.eventLog=[];
      if(!state.unified)copy.commandLog=[];
    }
    if (state.unified && copy.commandLog.length===d.ordersOffset) enableFieldOrders(copy);
    check(cursor===state.eventLog.length);
    const canonical=s=>JSON.stringify({...s,commandLog:[],eventLog:[]});
    check(canonical(copy)===canonical(state));
  } catch {
    check(false);
  }
}
