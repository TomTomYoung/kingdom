import { packChronicle } from '../src/core/chronicle-save.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChronicleGameState, createSettlementGameState } from '../src/core/scenarios.js';
import { enableTurnFlow, pendingTurnTasks } from '../src/core/turn-tasks.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { command } from '../src/core/commands.js';
import { restoreGameState, serializeGameState } from '../src/core/game-state.js';
import { active, available, allItems, allUnits, chronicleLock, districtAt, itemId, knowledge,
  plans, route, siteError, spent, tracks, unmet } from '../src/core/chronicle.js';
import { forecastCity } from '../src/systems/yield-system.js';

const player = 'kingdom-1', cityId = 'city-1', town = s => s.cities[cityId], realm = s => s.kingdoms[player];
const execute = (s, type, payload) => RuleSystem.execute(s, command(type,player,s.currentTurn,payload,'test-'+s.commandLog.length));
function play(s, type, payload = {}) {
  const r = execute(s,type,payload);
  assert.ok(r.ok, type+' '+r.reason);
  return r.state;
}
function refuse(s, type, payload) {
  const copy = JSON.stringify(s), r = execute(s,type,payload);
  assert.equal(r.ok,false,type); assert.equal(s,r.state);
  assert.deepEqual(r.events,[]); assert.equal(JSON.stringify(s),copy);
}
function roundTrip(s) {
  const loaded = restoreGameState(serializeGameState(s));
  assert.deepEqual(loaded,s);
  return loaded;
}
const start = (make = createChronicleGameState) => play(enableTurnFlow(make(117)),'StartTurn');
const study = (s,track,goal) => play(s,'Study',{track,goal});
const advance = s => play(s,'AdvanceChronicle',{skipPending:true});
const hire = (s,itemId) => play(s,'PurchaseCityItem',{cityId,itemId,currency:'gold'});
const place = { cityId, itemId:'冒険者街', tileKey:'1,0,-1' };

test('chronicle graph has 3 independent trees, 103 edges and 337 reachable plans', () => {
  assert.equal(knowledge.size,90);
  assert.equal([...knowledge.values()].reduce((a,n)=>a+n.needs.length,0),103);
  for (const t of Object.keys(tracks)) for(let i=1;i<=10;i++) {
    assert.equal([...knowledge.values()].filter(n=>n.era===i && n.track===t).length,3);
  }
  for (const n of knowledge.values()) for(const prev of n.needs) {
    assert.equal(knowledge.get(prev).track,n.track);
    assert.ok(knowledge.get(prev).era<n.era);
  }
  const done = new Set(), path = new Set();
  function visit(name) {
    if (done.has(name)) return;
    assert.ok(!path.has(name),'cycle at '+name);
    path.add(name);
    const node = knowledge.get(name) ?? plans.get(name);
    assert.ok(node,'unknown '+name);
    node.needs.forEach(visit);
    path.delete(name); done.add(name);
  }
  const counts = {};
  for (const p of plans.values()) {
    assert.ok(!knowledge.has(p.name)); visit(p.name);
    counts[p.kind] = (counts[p.kind]??0)+1;
    assert.ok(allItems[itemId(p.name)]?.productionCost>0);
    if(p.kind==='unit') assert.ok(allUnits[itemId(p.name)]);
  }
  assert.deepEqual(counts,{unit:110,district:42,city:20,building:165});
  for(const [name,total] of Object.entries({迷宮開発区:[154,0,10],軍師:[0,0,154],魔導機兵:[831,282,0],神の化身:[0,1908,2055]})) {
    const steps = route(name).map(x=>knowledge.get(x));
    assert.deepEqual(['T','M','C'].map(t=>steps.reduce((v,n)=>v+(n.track===t?n.cost:0),0)),total);
  }
});

test('simultaneous study, reserve, switching, pausing, saving and exact overflow', () => {
  let s = study(study(study(study(start(),'T','工学'),'C','狩猟団'),'M','魔力感知'),'reserve',50);
  assert.equal(active(s.chronicle,'T'),'文字');
  s = roundTrip(advance(s));
  assert.deepEqual(s.chronicle.completed,['狩猟団']);
  assert.equal(s.chronicle.manaSpent,0);
  assert.ok(realm(s).stockpiles.mana>0);
  const saved = s.chronicle.pending['文字'];
  assert.ok(saved>0);
  s = study(study(s,'T','農業'),'reserve',0);
  s = advance(s);
  assert.equal(s.chronicle.pending['文字'],saved);
  assert.ok(s.chronicle.completed.includes('魔力感知'));
  s = study(s,'T',null);
  const k = realm(s);
  k.progress.science += 100;
  s = roundTrip(advance(study(s,'T','工学')));
  assert.equal(s.chronicle.completed.at(-1),'文字');
  assert.equal(active(s.chronicle,'T'),'工学');
  assert.equal(available(realm(s),s.chronicle,'T'),realm(s).progress.science-spent(s.chronicle,'T'));
  assert.equal(advance(s).chronicle.goals.T,null);
});

test('all 90 discoveries can be earned, saved and reloaded including end-of-tree goals', () => {
  let s = start();
  realm(s).stockpiles.mana=10000; realm(s).progress.science=10000; realm(s).progress.culture=10000;
  for(let i=0;i<30;i++) {
    for (const t of Object.keys(tracks)) if (!s.chronicle.goals[t]) {
      const goal = [...knowledge.values()].reverse().find(n=>n.track===t&&!s.chronicle.completed.includes(n.name));
      s = study(s,t,goal.name);
    }
    s = advance(s);
    assert.equal(s.chronicle.completed.length,3*(i+1));
  }
  roundTrip(s);
  assert.ok(!pendingTurnTasks(s,player).some(task=>task.kind==='research'));
  assert.deepEqual(s.chronicle.pending,{});
  assert.equal(spent(s.chronicle,'M'),s.chronicle.manaSpent);
  refuse(s,'Study',{track:'T',goal:'文字'});
});

test('construction is local, reserves land, restores orders and enables actual recruitment', () => {
  let s = start();
  refuse(s,'StartDistrict',place);
  refuse(s,'SetCityProduction',{cityId,itemId:'warrior',queue:['archer']});
  s = advance(study(s,'C','狩猟団'));
  refuse(s,'SetCityProduction',{cityId,itemId:'冒険者街',queue:[]});
  refuse(s,'StartDistrict',{...place,tileKey:'0,0,0'});
  refuse(s,'StartDistrict',{...place,tileKey:'9,-9,0'});
  s = play(s,'SetCityProduction',{cityId,itemId:'warrior',queue:[]});
  s = roundTrip(play(s,'StartDistrict',place));
  assert.deepEqual(town(s).production.queue,['warrior']);
  assert.equal(districtAt(s,place.tileKey),'冒険者街');
  assert.ok(!forecastCity(s,town(s)).workedTiles.includes(place.tileKey));
  refuse(s,'StartDistrict',place);
  refuse(s,'PurchaseCityItem',{cityId,itemId:'冒険者ギルド',currency:'gold'});
  s = roundTrip(advance(s));
  assert.ok(town(s).buildings.includes('冒険者街'));
  assert.equal(town(s).production.currentItemId,'warrior');
  assert.deepEqual(unmet(s.chronicle,town(s),'洞窟案内人'),['冒険者ギルド']);
  s = hire(s,'冒険者ギルド');
  assert.ok(chronicleLock(s,{id:'other',buildings:[]},'洞窟案内人'));
  realm(s).stockpiles.gold+=100;
  s = roundTrip(hire(s,'洞窟案内人'));
  assert.ok(Object.values(s.units).some(u=>u.typeId==='洞窟案内人'));
  const bad=structuredClone(s);
  bad.chronicle.sites[cityId]['冒険者街']='0,0,0';
  assert.throws(()=>restoreGameState(JSON.stringify(bad)));
});

test('district cancellations release sites, coast and dungeon have placement restrictions', () => {
  let s = advance(study(start(),'C','狩猟団'));
  assert.ok(siteError(s,town(s),'港湾区',place.tileKey));
  assert.ok(siteError(s,town(s),'迷宮開発区','-1,1,0'));
  assert.equal(siteError(s,town(s),'迷宮開発区',place.tileKey),null);
  s = play(s,'StartDistrict',place);
  s = play(s,'SetCityProduction',{cityId,itemId:null,queue:[]});
  assert.ok(!districtAt(s,place.tileKey));
  roundTrip(s);
});

test('legacy rules, invalid commands and corrupt saves cannot bypass chronicle gates', () => {
  const old=start(createSettlementGameState);
  refuse(old,'Study',{track:'T',goal:'文字'});
  refuse(old,'StartDistrict',place);
  refuse(old,'AdvanceChronicle',{skipPending:true});
  refuse(old,'SetCityProduction',{cityId,itemId:'井戸',queue:[]});
  roundTrip(old);
  const s=start();
  refuse(s,'Study',{track:'M',goal:'文字'});
  refuse(s,'Study',{track:'reserve',goal:-1});
  refuse(s,'Study',{track:'constructor',goal:null});
  refuse(s,'SelectResearch',{technologyId:'writing'});
  refuse(s,'AdvanceChronicle',{});
  for(const patch of [{completed:['工学']},{pending:{文字:11}},{pending:{魔力感知:4}},{reserve:-1},{version:2}]) {
    const bad=structuredClone(s); Object.assign(bad.chronicle,patch);
    assert.throws(()=>restoreGameState(JSON.stringify(bad)));
  }
});

test('one unlock plan follows every prerequisite fork and leaves unrelated work alone', () => {
  let s = study(study(start(),'M','魔力感知'),'plan','迷宮開発区');
  assert.deepEqual(s.chronicle.goals,{T:'迷宮開発区',M:'魔力感知',C:'迷宮開発区'});
  s = roundTrip(s);
  refuse(s,'Study',{track:'plan',goal:'迷宮開発区'});
  refuse(s,'Study',{track:'plan',goal:'文字'});
  realm(s).progress.science = 154;
  realm(s).progress.culture = 10;
  for(let i=0;i<6;i++) s = advance(s);
  assert.deepEqual(route('迷宮開発区',s.chronicle.completed),[]);
  assert.equal(spent(s.chronicle,'T'),154);
  assert.equal(spent(s.chronicle,'C'),10);
  assert.ok(!town(s).buildings.includes('迷宮開発区'));
  roundTrip(play(s,'StartDistrict',{...place,itemId:'迷宮開発区'}));
});

test('browser saves share repeated yield rows without losing history or changing replay state', () => {
  const short=start();
  assert.equal(packChronicle(short),short);
  let s=study(short,'reserve',9999);
  s=study(s,'M','魔力感知');
  for(let i=0;i<7;i++) s=advance(s);
  assert.ok(serializeGameState(packChronicle(s)).length<serializeGameState(s).length);
  for(let i=0;i<7;i++) s=advance(s);
  const original=serializeGameState(s);
  const packed=packChronicle(s);
  assert.ok(packed.chronicleYieldRows.length>0);
  assert.equal(serializeGameState(s),original);
  const stored=serializeGameState(packed);
  assert.ok(stored.length<original.length/2);
  const restored=restoreGameState(stored);
  assert.deepEqual(restored,s);
  assert.deepEqual(advance(restored),advance(s));
  const bad=JSON.parse(stored);
  bad.eventLog.find(e=>e.type==='YieldCollected').breakdown.tiles[0]=-1;
  assert.throws(()=>restoreGameState(JSON.stringify(bad)),/産出記録/);
});
