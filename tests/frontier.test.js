import test from 'node:test';
import assert from 'node:assert/strict';
import { createCrownGameState } from '../src/core/crown-scenario.js';
import { createChronicleGameState, createAiConquestGameState, createSettlementGameState } from '../src/core/scenarios.js';
import { command } from '../src/core/commands.js';
import { enableTurnFlow, pendingTurnTasks } from '../src/core/turn-tasks.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { runAiTurn } from '../src/core/ai-controller.js';
import { restoreGameState, serializeGameState } from '../src/core/game-state.js';
import { prepareExpedition } from '../src/core/expedition-start.js';
import { neighbors, route, knowledge, ruin } from '../src/core/chronicle.js';
import { packChronicle } from '../src/core/chronicle-save.js';
import { enableLand } from '../src/systems/land-system.js';
import { advanceFrontier, frontierTarget, frontierEntryError, distance, inWaste, passage,
  soldiers, worldEra, wildNames, resistance, stages, stageHp } from '../src/systems/frontier.js';
import { forecastAssault } from '../src/systems/frontier-combat.js';
import { planMarch, validatePartyPath, getReachablePartyPaths } from '../src/systems/movement-system.js';
import { validateCitySite } from '../src/systems/founding-system.js';
import { validateSplitParty } from '../src/systems/party-reorganization.js';
import { Hex } from '../src/world/hex.js';

const player='kingdom-1', partyId='party-1', party=s=>s.parties[partyId];
const issue=(s,type,payload={})=>RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'q-'+s.commandLog.length));
function play(s,type,payload) {
  const r=issue(s,type,payload);
  assert.ok(r.ok,type+' '+r.reason);
  return r.state;
}
function deny(s,type,payload) {
  const before=structuredClone(s), r=issue(s,type,payload);
  assert.equal(r.ok,false,type);
  assert.equal(r.state,s);
  assert.deepEqual(s,before);
}
const start=initial=>play(enableTurnFlow(initial??createChronicleGameState()),'StartTurn');
const tick=s=>play(s,'AdvanceChronicle',{skipPending:true,turns:1});
function roundtrip(s) {
  const restored=restoreGameState(serializeGameState(packChronicle(s)));
  assert.deepEqual(restored,s);
  return restored;
}
function moveFixture(s,key) {
  party(s).location=key;
  for (const uid of party(s).unitIds) s.units[uid].location=key;
}
function finish(s) {
  for (const task of pendingTurnTasks(s)) s=play(s,'SkipTurnAction',{taskId:task.id});
  return play(s,'EndTurn');
}

test('the seed places two reachable sites within a full 19-hex ward, away from starts and the original cave',()=>{
  for (const make of [createChronicleGameState,createCrownGameState,createAiConquestGameState]) {
    const layouts=new Set();
    for (const seed of [1,3,11,21,45,117,682,999999]) {
      const s=make(seed), f=s.frontier;
      layouts.add(f.castle);
      assert.deepEqual(make(seed).frontier,f);
      assert.equal(distance(f.vault,f.castle),1);
      assert.ok(distance(f.castle,ruin)>2);
      const zone=Hex.range(Hex.fromKey(f.castle),2);
      for (const h of zone) {
        const t=s.world.tiles[h.key];
        assert.ok(t && t.terrainId!=='void' && !t.ownerId);
        assert.ok(!validateCitySite(s,player,h.key).ok);
      }
      if (s.chronicle) s.chronicle.completed=route('広域結界');
      for (const key of [f.vault,f.castle]) assert.ok(planMarch(s,party(s),key,{adjacent:true})?.prefix.length);
    }
    assert.ok(layouts.size>1);
  }
});

test('paths, split parties and attacks all respect the ward, including an injured escort and a retreat',()=>{
  const s=start(), f=s.frontier;
  const edge=neighbors(s,f.vault).find(t=>distance(t.key,f.castle)===2);
  const outside=neighbors(s,edge.key).find(t=>!inWaste(s,t.key));
  moveFixture(s,outside.key);
  assert.equal(validatePartyPath(s,party(s),[edge.key]).ok,false);
  assert.equal(planMarch(s,party(s),edge.key),null);
  assert.equal(getReachablePartyPaths(s,party(s)).has(edge.key),false);
  deny(s,'MoveParty',{partyId,path:[edge.key]});
  const u=s.units['unit-1'];
  u.meleeStrength=35;
  assert.ok(passage(s,party(s)));
  assert.ok(!validateSplitParty(s,player,partyId,['unit-2'],edge.key).ok);
  assert.ok(validatePartyPath(s,party(s),[edge.key]).ok);
  moveFixture(s,edge.key);
  u.currentHp=u.hp=49;
  deny(s,'AssaultFrontier',{partyId,tileKey:f.vault,ward:false});
  assert.ok(validatePartyPath(s,party(s),[outside.key]).ok);
  for (const tech of ['近代医学','広域結界']) {
    s.chronicle.completed=route(tech);
    assert.ok(!forecastAssault(s,party(s),f.vault).reason);
  }
});

test('field skirmishes consume one action, yield a single bounty and support interception',()=>{
  let s=start();
  while(s.currentTurn<4) s=tick(s);
  const x=s.frontier.foes[0];
  assert.equal(x.kind,'band');
  const at=neighbors(s,x.key).find(t=>!frontierEntryError(s,party(s),t.key) && t.terrainId!=='void');
  moveFixture(s,at.key);
  s=tick(tick(s));
  assert.equal(s.frontier.foes[0].key,x.key);
  assert.equal(validatePartyPath(s,party(s),[x.key]).ok,false);
  const payload={partyId,tileKey:x.key,ward:false};
  deny(s,'AssaultFrontier',{...payload,bonus:99});
  deny(s,'AssaultFrontier',{...payload,shortcut:true});
  const prediction=forecastAssault(s,party(s),x.key);
  const hp=s.units['unit-1'].hp;
  s=play(s,'AssaultFrontier',payload);
  assert.equal(s.units['unit-1'].hp,hp-prediction.loss);
  deny(s,'AssaultFrontier',payload);
  s=tick(s);
  const gold=s.kingdoms[player].stockpiles.gold;
  s=roundtrip(play(s,'AssaultFrontier',payload));
  assert.ok(!s.frontier.foes.some(t=>t.id===x.id));
  assert.equal(s.kingdoms[player].stockpiles.gold,gold+18);
  deny(s,'AssaultFrontier',payload);
});

test('den spawns beasts, raids cannot overdraw, destroying the den stops hatching',()=>{
  let s=start();
  while(s.currentTurn<7) s=tick(s);
  const nest=s.frontier.foes.find(x=>x.kind==='nest');
  const next=nest.next;
  let ignored=structuredClone(s);
  while(ignored.currentTurn<next) ignored=tick(ignored);
  assert.ok(ignored.frontier.foes.some(x=>x.kind==='beast'));
  moveFixture(s,neighbors(s,nest.key).find(t=>!frontierEntryError(s,party(s),t.key)&&t.terrainId!=='void').key);
  for(let n=0;n<6 && frontierTarget(s,nest.key);n++) {
    s=play(s,'AssaultFrontier',{partyId,tileKey:nest.key,ward:false});
    s=tick(s);
  }
  assert.ok(!frontierTarget(s,nest.key));
  while(s.currentTurn<=next) s=tick(s);
  assert.ok(!s.frontier.foes.some(x=>x.kind==='beast'));
  roundtrip(s);
  const raider=s.frontier.foes.find(x=>x.kind==='band');
  raider.next=s.currentTurn; raider.key='-1,0,1';
  s.kingdoms[player].stockpiles.gold=1;
  const events=[];
  advanceFrontier(s,events);
  assert.equal(events.find(e=>e.type==='FrontierRaided').gold,1);
  assert.equal(s.kingdoms[player].stockpiles.gold,0);
});

test('each of the ten eras changes both enemy types, HP and scheduling independently of combat RNG',()=>{
  const s=start(), rng=structuredClone(s.rng);
  const names=new Set();
  let hp=0;
  for(let era=1;era<=10;era++){
    s.chronicle.completed=route([...knowledge.values()].find(n=>n.era===era).name);
    assert.equal(worldEra(s),era);
    s.currentTurn+=20;
    advanceFrontier(s,[]);
    s.currentTurn++;
    advanceFrontier(s,[]);
    for(const kind of ['band','nest']) {
      const foe=s.frontier.foes.find(x=>x.kind===kind && x.era===era);
      assert.ok(foe);
      const t=frontierTarget(s,foe.key);
      assert.equal(t.enemy,wildNames[kind][era-1]);
      names.add(t.enemy);
      if (kind==='band') {assert.ok(foe.hp>hp);hp=foe.hp;}
    }
    assert.ok(s.frontier.foes.length<=4+Math.ceil(era/2));
  }
  assert.deepEqual(s.rng,rng);
  assert.equal(names.size,20);
  const war=start(createAiConquestGameState());
  war.kingdoms['kingdom-2'].research.completedTechnologyIds=['writing'];
  assert.equal(worldEra(war),2);
  war.kingdoms['kingdom-2'].research.completedTechnologyIds.push('engineering');
  assert.equal(worldEra(war),3);
});

test('a siege preserves the original enemy budget and rejects a premature final battle, invalid orders and forged saves',()=>{
  let s=start(createAiConquestGameState());
  const f=s.frontier;
  assert.equal(resistance(s,player),600);
  s.cities['city-2'].defense.wallHp=60;
  assert.equal(resistance(s,player),660);
  s.cities['city-2'].defense.wallHp=0;
  moveFixture(s,neighbors(s,f.castle).find(t=>distance(t.key,f.vault)===1).key);
  const payload={partyId,tileKey:f.vault,ward:false};
  deny(s,'AssaultFrontier',{...payload,tileKey:f.castle});
  deny(s,'AssaultFrontier',{...payload,partyId:'party-2'});
  deny(s,'AssaultFrontier',{...payload,ward:true});
  deny(s,'AssaultFrontier',{...payload,ward:1});
  s=roundtrip(play(s,'AssaultFrontier',payload));
  assert.equal(s.frontier.siege.stage,1);
  assert.equal(s.frontier.siege.total,600);
  assert.equal(stages.reduce((sum,_,i)=>sum+stageHp(600,i),0),600);
  s.cities['city-2'].defense.wallHp=60;
  assert.equal(frontierTarget(s,f.vault).total,600);
  s.cities['city-2'].defense.wallHp=0;
  for (const patch of [{stage:4},{hp:0},{winnerId:player},{total:1}]) {
    const bad=structuredClone(s);
    Object.assign(bad.frontier.siege,patch);
    assert.throws(()=>restoreGameState(serializeGameState(bad)));
  }
});

test('parallel expedition checkpoints replay raids and field orders without changing the solo victory',()=>{
  let s=prepareExpedition(start(),true);
  const payload={partyId,tileKey:s.frontier.vault,ward:false};
  deny(s,'AssaultFrontier',payload);
  for(let i=0;i<10;i++)s=tick(s);
  assert.deepEqual(tick(roundtrip(s)),tick(s));
  const legacy=createChronicleGameState();
  delete legacy.scenarioObjective;delete legacy.frontier;delete legacy.gameResult;
  const old=roundtrip(start(legacy));
  assert.equal(tick(old).frontier,undefined);
  deny(old,'AssaultFrontier',payload);
  assert.equal(start(createSettlementGameState()).frontier,undefined);
});

test('war 117: real AI, unmodified opening forces and a standard command stream can win by slaying the king',()=>{
  let s=start(enableLand(createCrownGameState(117,'regent')));
  function act(type,payload) { s=play(s,type,payload); }
  act('SetCityProduction',{cityId:'city-1',itemId:'walls',queue:['warrior','warrior']});
  act('SetPolicy',{choice:'scholars'});
  while(!s.gameResult && s.currentTurn<=30){
    const f=s.frontier,key=(f.siege?.stage??0)<3?f.vault:f.castle;
    const k=s.kingdoms[player], techs=k.research.completedTechnologyIds;
    if (!k.research.currentTechnologyId && !techs.includes('engineering'))
      act('SelectResearch',{technologyId:techs.includes('writing')?'engineering':'writing'});
    if (s.currentTurn===5) act('IssueEdict',{choice:'academy'});
    if (s.currentTurn===10) act('IssueEdict',{choice:'relief'});
    const wing=s.parties['party-3'];
    const side=planMarch(s,wing,'-1,3,-2');
    if (side?.prefix.length) act('MoveParty',{partyId:wing.id,path:side.prefix});
    if (distance(key,party(s).location)>1 && passage(s,party(s))) {
      const plan=planMarch(s,party(s),key,{adjacent:true});
      if (plan?.prefix.length) act('MoveParty',{partyId,path:plan.prefix});
    }
    const ward=s.kingdoms[player].stockpiles.mana>=6;
    const direct=forecastAssault(s,party(s),key,ward);
    const shortcut=key===f.vault && direct.damage<direct.target.hp;
    const r=forecastAssault(s,party(s),key,ward,shortcut);
    if (!r.reason && !r.fallen) act('AssaultFrontier',{partyId,tileKey:key,ward,shortcut});
    else if(!party(s).hasMoved && soldiers(s,party(s)).some(u=>u.currentHp<100)) act('RestParty',{partyId});
    if(s.gameResult)break;
    const result=runAiTurn(finish(s));
    assert.ok(result.ok,result.reason);
    s=result.state;
    if (s.currentTurn===8) s=roundtrip(s);
  }
  assert.deepEqual(roundtrip(s).gameResult,{outcome:'victory',winnerId:player,reason:'demon-king',turn:12});
  assert.equal(s.frontier.siege.hp,0);
  assert.equal(s.eventLog.filter(e=>e.type==='ScenarioFinished').length,1);
  assert.equal(s.kingdoms['kingdom-2'].cityIds.length>0,true);
  deny(s,'EndTurn',{});
  const forged=structuredClone(s);
  forged.gameResult.winnerId='kingdom-2';
  assert.throws(()=>restoreGameState(serializeGameState(forged)));
});
test('年代記の初期資源から研究、生産、踏破、休養を経て討伐で決着できる',()=>{
  let s=start();
  s=play(s,'Study',{track:'M',goal:'広域結界'});
  s=play(s,'SetCityProduction',{cityId:'city-1',itemId:'warrior',queue:['warrior','warrior']});
  while (!s.chronicle.completed.includes('広域結界') && s.currentTurn<240) {
    s=play(s,'AdvanceChronicle',{skipPending:true});
  }
  assert.ok(s.chronicle.completed.includes('広域結界'));
  s=play(s,'ReinforceParty',{partyId,unitIds:['unit-3','unit-4','unit-5']});
  s=tick(roundtrip(s));
  const startTurn=s.currentTurn;
  while(!s.gameResult && s.currentTurn<startTurn+250) {
    const f=s.frontier, tileKey=(f.siege?.stage??0)<3?f.vault:f.castle;
    if (distance(tileKey,party(s).location)>1) {
      const plan=planMarch(s,party(s),tileKey,{adjacent:true});
      assert.ok(plan?.prefix.length);
      s=play(s,'MoveParty',{partyId,path:plan.prefix});
    }
    const ward=s.kingdoms[player].stockpiles.mana>=6;
    const r=forecastAssault(s,party(s),tileKey,ward);
    if (!r.reason&&!r.fallen) s=play(s,'AssaultFrontier',{partyId,tileKey,ward});
    else if (!party(s).hasMoved) s=play(s,'RestParty',{partyId});
    if (!s.gameResult) s=tick(s);
  }
  assert.equal(roundtrip(s).gameResult?.reason,'demon-king');
  assert.equal(s.frontier.siege.total,5940);
  assert.equal(s.gameResult.winnerId,player);
});
