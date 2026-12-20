import test from 'node:test';
import assert from 'node:assert/strict';
import { createContinentGameState } from '../src/core/continent.js';
import { continentRound } from '../src/core/continent-round.js';
import { createAiConquestGameState,createChronicleGameState } from '../src/core/scenarios.js';
import { enableLand } from '../src/systems/land-system.js';
import { enableTurnFlow,pendingTurnTasks } from '../src/core/turn-tasks.js';
import { command } from '../src/core/commands.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { runAiTurn,executeAiStep } from '../src/core/ai-controller.js';
import { restoreGameState,serializeGameState } from '../src/core/game-state.js';
import { getCityTerritoryTiles } from '../src/systems/city-territory.js';
import { getTerritoryCandidates } from '../src/systems/territory-system.js';
import { distance,resistance } from '../src/systems/frontier.js';
import { planMarch } from '../src/systems/movement-system.js';
import { MapCamera,visibleTiles,HEX_SIZE } from '../src/ui/map-camera.js';
import { compressSave,decompressSave } from '../src/ui/large-save.js';
import { SearchQueue } from '../src/world/search.js';
import { prepareExpedition } from '../src/core/expedition-start.js';

const player='kingdom-1';
function play(s,type,payload={}) {
  const cmd=command(type,s.activePlayerId,s.currentTurn,payload,'human-'+s.commandLog.length);
  const r=RuleSystem.execute(s,cmd);
  assert.ok(r.ok,type+' '+r.reason);
  return r.state;
}
function begin(options) {
  return play(enableTurnFlow(enableLand(createContinentGameState(117,options))),'StartTurn');
}
function finish(s) {
  for(const t of pendingTurnTasks(s)) s=play(s,'SkipTurnAction',{taskId:t.id});
  return play(s,'EndTurn');
}
const restore=s=>restoreGameState(serializeGameState(s));
function round(s) {
  const iter=continentRound({...s,eventLog:[]}), owners=[];
  while(true) {
    const {value,done}=iter.next();
    if(done) return {state:{...value,eventLog:s.eventLog.concat(value.eventLog)},owners};
    if(value) owners.push(value);
  }
}

test('large fields have separate, equal starting economies and accessible objectives',()=>{
  for(const radius of [18,24]) for(const count of [4,6]) {
    const s=begin({radius,count});
    assert.equal(Object.keys(s.world.tiles).length,1+3*radius*(radius+1));
    assert.equal(s.turnOrder.length,count);
    assert.equal(resistance(s,player),600*(count-1));
    for (const [i,id] of s.turnOrder.entries()) {
      const c=s.cities[s.kingdoms[id].cityIds[0]];
      assert.deepEqual(c.yieldSummary,s.cities['city-1'].yieldSummary);
      assert.equal(getCityTerritoryTiles(s,c).length,7);
      assert.ok(distance(c.centerHex,s.frontier.castle)>=9);
      assert.ok(planMarch(s,s.parties['party-'+(i+1)],s.frontier.vault,{adjacent:true})?.prefix.length);
    }
    assert.deepEqual(restore(s),s);
  }
  assert.throws(()=>begin({count:7}));
  assert.throws(()=>begin({radius:10}));
  assert.equal(createAiConquestGameState().world.radius,10);
});

test('worker round matches single stepping, also after an AI command and a reload',()=>{
  const initial=finish(begin({radius:24,count:6}));
  const first=executeAiStep(initial);
  assert.ok(first.ok);
  let step=initial;
  while(step.activePlayerId!==player) {
    const result=runAiTurn(step);
    assert.ok(result.ok);
    step=result.state;
  }
  const {state,owners}=round(initial);
  assert.deepEqual(owners,initial.turnOrder.slice(1));
  assert.deepEqual(state,step);
  assert.deepEqual(round(restore(first.state)).state,step);
  assert.equal(state.currentTurn,2);
  assert.equal(state.eventLog.filter(e=>e.type==='TurnSettled').length,1);
  for (const id of owners) {
    const orders=state.commandLog.filter(c=>c.playerId===id);
    assert.ok(orders.some(c=>c.type==='MoveParty'));
    assert.ok(orders.some(c=>c.type==='SelectResearch'));
    assert.equal(orders.at(-1).type,'EndTurn');
  }
});

test('a conquered empire cannot act, obstruct the board or change the round boundary',()=>{
  const s=begin(), c=s.cities['city-4'], p=s.parties['party-1'];
  c.defense.hp=0;
  p.location=c.centerHex;
  for (const uid of p.unitIds) s.units[uid].location=p.location;
  const before=serializeGameState(s);
  const after=play(s,'CaptureCity',{cityId:c.id,partyId:p.id});
  assert.equal(serializeGameState(s),before);
  assert.equal(after.parties['party-4'].status,'defeated');
  assert.equal(after.gameResult,null);
  assert.equal(after.world.tiles[c.centerHex].ownerId,player);
  assert.equal(s.world.tiles[c.centerHex].ownerId,'kingdom-4');
  assert.equal(resistance(after,player),1200);
  const {state,owners}=round(finish(restore(after)));
  assert.deepEqual(owners,['kingdom-2','kingdom-3']);
  assert.equal(state.currentTurn,2);
  assert.equal(state.activePlayerId,player);
  assert.deepEqual(restore(state),state);
});

test('large maps share unchanged land and isolate purchases including the ownership index',()=>{
  const a=begin(), city=a.cities['city-1'],tile=getTerritoryCandidates(a,city)[0];
  const b=play(a,'SelectResearch',{technologyId:'writing'});
  assert.equal(a.world.tiles,b.world.tiles);
  const c=play(b,'PurchaseTile',{cityId:city.id,tileKey:tile.key});
  assert.notEqual(b.world.tiles,c.world.tiles);
  assert.equal(b.world.tiles[city.centerHex],c.world.tiles[city.centerHex]);
  assert.equal(getCityTerritoryTiles(a,city).length,7);
  assert.equal(getCityTerritoryTiles(c,city).length,8);
  assert.equal(b.world.tiles[tile.key].ownerId,null);
  assert.equal(c.world.tiles[tile.key].ownerId,player);
  assert.deepEqual(restore(c),c);
});

test('continent saves reject mismatched participants, missing tiles and changed rules',()=>{
  const s=begin();
  for(const corrupt of [
    x=>{x.kingdoms['kingdom-2'].controllerType='human';},
    x=>{x.scenarioObjective.participantIds.pop();},
    x=>{delete x.world.tiles['0,0,0'];},
    x=>{x.world.radius=24;},
    x=>{x.scenarioObjective.turnLimit=10;},
    x=>{delete x.frontier;},
  ]) {
    const clone=structuredClone(s); corrupt(clone);
    assert.throws(()=>restore(clone));
  }
});

test('large chronicle expedition replay and compressed continental saves round-trip',async()=>{
  const solo=prepareExpedition(play(enableTurnFlow(createChronicleGameState(117,{radius:18})),'StartTurn'),true);
  assert.equal(distance('0,0,0',solo.frontier.castle),15);
  for (const s of [solo,begin({radius:24,count:6})]) {
    const json=serializeGameState(s);
    const packed=await compressSave(json);
    assert.ok(packed.length<json.length/2);
    assert.equal(await decompressSave(json),json);
    assert.deepEqual(restoreGameState(await decompressSave(packed)),s);
    await assert.rejects(()=>decompressSave(packed.slice(0,-12)));
  }
});

test('visible hexes match a full scan at all zoom levels including edge views',()=>{
  const camera=new MapCamera();
  for (const world of [createAiConquestGameState().world,createContinentGameState(2,{radius:24}).world]) {
    for (const [w,h] of [[390,430],[1440,737],[810,480]]) for (const zoom of [1,2,3]) {
      for (const [x,y] of [[0,0],[13,-125],[-1470,18],[990,1035],[-170,-1247]]) {
        Object.assign(camera,{x,y,zoom});
        const pad=2*HEX_SIZE*zoom;
        const all=Object.values(world.tiles).filter(t=>{
          const p=camera.project(t,w,h);
          return p.x> -pad && p.x<w+pad && p.y> -pad && p.y<h+pad;
        });
        assert.deepEqual(visibleTiles(world,camera,w,h),all);
      }
    }
  }
});

test('stable search heap retains the historical order for equal costs',()=>{
  const cmp=(a,b)=>a.cost-b.cost, queue=new SearchQueue(cmp);
  const values=Array.from({length:300},(_,id)=>({id,cost:id*41%13}));
  for(const v of values) queue.push(v);
  assert.deepEqual(values.map(()=>queue.pop()),values.sort(cmp));
  assert.equal(queue.length,0);
});

test('loss of last human city ends play even with three surviving empires',()=>{
  const s=finish(begin());
  const target=s.cities['city-1'], army=s.parties['party-2'];
  target.defense.hp=0;
  army.location=target.centerHex;
  for(const uid of army.unitIds) s.units[uid].location=army.location;
  const lost=play(s,'CaptureCity',{partyId:army.id,cityId:target.id});
  assert.deepEqual(restore(lost).gameResult,{outcome:'defeat',reason:'cities-lost',winnerId:null,turn:1});
  assert.equal(lost.phase,'GAME_OVER');
  assert.equal(lost.eventLog.filter(e=>e.type==='ScenarioFinished').length,1);
});

test('closing the last live AI turn respects 120 rounds even after conquest',()=>{
  const s=begin();
  const army=s.parties['party-1'], target=s.cities['city-4'];
  target.defense.hp=0;
  army.location=target.centerHex;
  for(const uid of army.unitIds) s.units[uid].location=army.location;
  const captured=play(s,'CaptureCity',{partyId:army.id,cityId:target.id});
  captured.currentTurn=captured.lastProcessedTurn=captured.turnTasks.turn=120;
  captured.lastSettledTurn=119;
  const end=finish(finish(finish(captured)));
  assert.equal(end.activePlayerId,'kingdom-3');
  assert.equal(restore(end).gameResult.reason,'turn-limit');
});
