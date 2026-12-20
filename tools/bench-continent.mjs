// node tools/bench-continent.mjs [reference checkout]
// Both engines receive identical initial states constructed by this checkout.
// Old engines need not know how to load continent saves.
import assert from 'node:assert/strict';
import { resolve,sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createContinentGameState } from '../src/core/continent.js';
import { enableLand } from '../src/systems/land-system.js';
import { enableTurnFlow } from '../src/core/turn-tasks.js';
import { compressSave } from '../src/ui/large-save.js';

async function measure(root,initial) {
  const load=file=>import(new URL('src/core/'+file+'.js',root));
  const {RuleSystem}=await load('rule-system');
  const {command}=await load('commands');
  const {pendingTurnTasks}=await load('turn-tasks');
  const {runAiTurn}=await load('ai-controller');
  let s=structuredClone(initial);
  function act(type,payload={}) {
    const r=RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'bench-'+s.commandLog.length));
    assert.ok(r.ok,r.reason);
    s=r.state;
  }
  act('StartTurn');
  const samples=[];
  for (let i=0;i<8;i++) {
    assert.equal(s.activePlayerId,'kingdom-1');
    for (const task of pendingTurnTasks(s)) act('SkipTurnAction',{taskId:task.id});
    act('EndTurn');
    const start=performance.now();
    while(s.activePlayerId!=='kingdom-1') {
      assert.ok(!s.gameResult);
      const result=runAiTurn(s);
      assert.ok(result.ok && result.commands.length,result.reason);
      s=result.state;
    }
    samples.push(performance.now()-start);
  }
  const json=JSON.stringify(s);
  console.log(root.pathname,{
    cells:Object.keys(s.world.tiles).length, nations:s.turnOrder.length,
    orders:s.commandLog.length, turns:samples.length,
    meanAI:Math.round(samples.reduce((a,b)=>a+b)/samples.length),
    peakAI:Math.round(Math.max(...samples)), jsonBytes:Buffer.byteLength(json),
    storedBytes:Buffer.byteLength(await compressSave(json))
  });
  return json;
}

for (const [radius,count] of [[18,4],[24,6]]) {
  const initial=enableTurnFlow(enableLand(createContinentGameState(117,{radius,count})));
  const reference=process.argv[2] && await measure(pathToFileURL(resolve(process.argv[2])+sep),initial);
  const result=await measure(new URL('../',import.meta.url),initial);
  if (reference) {
    assert.ok(reference===result,'Command or world history changed');
    console.log('Byte-identical final saves');
  }
}
