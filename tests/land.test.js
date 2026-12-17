import test from 'node:test';
import { readFileSync } from 'node:fs';
import { landNotes } from '../src/ui/land-panel.js';
import assert from 'node:assert/strict';
import { createChronicleGameState,createTwoCityGameState,createSettlementGameState } from '../src/core/scenarios.js';
import { createCrownGameState } from '../src/core/crown-scenario.js';
import { enableTurnFlow } from '../src/core/turn-tasks.js';
import { restoreGameState,serializeGameState } from '../src/core/game-state.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { command } from '../src/core/commands.js';
import { ruin } from '../src/core/chronicle.js';
import { Hex } from '../src/world/hex.js';
import { relief,geology,vegetation,deposits,landYields,hasLand,symbol,validLand } from '../src/world/land.js';
import { symbolRows,yieldNames } from '../src/ui/yield-symbols.js';
import { adjacency,forecastCity,tileYields,emptyYields } from '../src/systems/yield-system.js';
import { enableLand } from '../src/systems/land-system.js';
import { SITES } from '../src/systems/crown.js';
import { tilePurchaseCost } from '../src/systems/territory-system.js';
import { planMarch,terrainMovementCost,validatePartyPath } from '../src/systems/movement-system.js';

const cityId='city-1', player='kingdom-1', center='0,0,0', vein='-1,0,1';
const city=s=>s.cities[cityId], realm=s=>s.kingdoms[player];
const save=s=>restoreGameState(serializeGameState(s));
const execute=(s,type,payload)=>RuleSystem.execute(s,command(type,player,s.currentTurn,payload,'land-'+s.commandLog.length));
function play(s,type,payload) {
  const result=execute(s,type,payload);
  assert.ok(result.ok,result.reason);
  return result.state;
}
const start=(s=createChronicleGameState())=>play(enableTurnFlow(s),'StartTurn');
const pin=(tileKey,priority=true)=>({cityId,tileKey,priority});
const work='SetWorkPriority';

test('terrain, substrate, plants, deposits and magic combine exactly once',()=>{
  const t={land:{relief:'hills',geology:'granite',vegetation:'conifer',deposit:'gem',ley:true},terrainId:'hills'};
  assert.ok(validLand(t));
  for (const id of ['forest','hills','arcane']) assert.ok(hasLand(t,id));
  assert.deepEqual(landYields(t),{food:0,production:3,gold:2,science:0,mana:2,religion:1,culture:0});
  t.land.vegetation='grass';
  assert.equal(landYields(t).production,2);
  assert.equal(landYields(t).food,1);
  assert.equal(hasLand(t,'forest'),false);
  assert.equal(terrainMovementCost(t),2);
});

test('generation is deterministic, has regional continuity, and leaves independent RNGs alone',()=>{
  const old=createChronicleGameState(117,{layers:false}), a=createChronicleGameState();
  assert.deepEqual(a.world,createChronicleGameState(117).world);
  assert.notDeepEqual(a.world.tiles,createChronicleGameState(118).world.tiles);
  assert.deepEqual(a.rng,old.rng); assert.deepEqual(a.world.rng,old.world.rng);
  const all=[];
  for(const seed of [1,2,117,3024,999999]) {
    const s=createChronicleGameState(seed);
    assert.deepEqual(save(s),s);
    let matched=0,total=0;
    for(const t of Object.values(s.world.tiles)) {
      if(t.terrainId==='void') { assert.equal(t.land,undefined);assert.equal(terrainMovementCost(t),null);continue; }
      assert.ok(validLand(t)); all.push(t.land);
      const other=s.world.tiles[Hex.fromKey(t.key).neighbor(0).key];
      if (other?.land) { total++; matched+=Number(other.land.geology===t.land.geology); }
    }
    assert.ok(matched>total/2);
    assert.ok(s.world.tiles[ruin].land.ley);
  }
  for(const [id,group] of Object.entries({relief,geology,vegetation,deposit:deposits}))
    assert.deepEqual(new Set(all.map(l=>l[id]).filter(Boolean)),new Set(Object.keys(group)));
  assert.ok(all.some(l=>l.deposit&&l.ley));
});

test('layered crown matches every opposite hex, including all holy sites',()=>{
  for(const seed of [117,3024,999999]) {
    const s=enableLand(createCrownGameState(seed));
    for(const t of Object.values(s.world.tiles)) assert.deepEqual(t.land,s.world.tiles[new Hex(-t.q,-t.r).key].land);
    for(const site of SITES) assert.ok(s.world.tiles[site.key].land.ley);
    assert.deepEqual(city(s).yieldSummary,s.cities['city-2'].yieldSummary);
    assert.deepEqual(save(s),s);
  }
});

test('work orders change the forecast first, then settle the seven resources once',()=>{
  let s=start();
  const original=structuredClone(realm(s)), historical=structuredClone(city(s).lastYieldBreakdown);
  s=play(play(s,work,pin(center)),work,pin(vein));
  const projected=forecastCity(s,city(s));
  assert.deepEqual(projected.yieldSummary,{food:3,production:4,gold:2,science:2,mana:2,religion:1,culture:1});
  assert.deepEqual(city(s).lastYieldBreakdown,historical);
  assert.deepEqual(realm(s),original);
  assert.deepEqual(save(s),s);
  s=play(s,'AdvanceChronicle',{skipPending:true,turns:1});
  assert.deepEqual(city(s).yieldSummary,projected.yieldSummary);
  assert.equal(city(s).foodStorage,3);
  assert.equal(realm(s).stockpiles.mana,3); // includes 1 from the Chronicle
  assert.equal(realm(s).stockpiles.gold,102);
  assert.equal(realm(s).progress.religion,1);
  assert.equal(realm(s).progress.science,2);
  assert.equal(realm(s).progress.culture,1);
  assert.deepEqual(save(s),s);
  s=play(s,work,pin(center,false));
  assert.deepEqual(city(s).priorityTiles,[vein]);
  assert.equal(forecastCity(s,city(s)).workedTiles.length,2);
});

test('foreign cities, unclaimed land, duplicate pins, overbooking and malformed orders are atomic refusals',()=>{
  const s=play(play(start(),work,pin(center)),work,pin(vein)), old=JSON.stringify(s);
  for (const payload of [pin(center),pin('9,0,-9'),pin('1,0,-1'),pin('1,0,-1',false),pin(center,1),{...pin(vein,false),amount:100}]) {
    const r=execute(s,work,payload);
    assert.equal(r.ok,false); assert.equal(r.state,s);assert.deepEqual(r.events,[]);
  }
  assert.equal(JSON.stringify(s),old);
  assert.equal(execute(start(enableLand(createTwoCityGameState())),work,pin('4,-4,0')).ok,false);
  assert.equal(execute(start(enableLand(createCrownGameState())),work,{...pin('5,0,-5'),cityId:'city-2'}).ok,false);
});

test('one forested highland on a ley line can serve three districts until reserved',()=>{
  const s=start(), key='-1,1,0';
  for(const t of Object.values(s.world.tiles)) if(t.land) {
    t.land={relief:'plain',geology:'gravel',vegetation:'grass',deposit:null,ley:false};
    t.terrainId=symbol(t.land);
  }
  const tile=s.world.tiles[key];
  tile.land={relief:'hills',geology:'granite',vegetation:'conifer',deposit:null,ley:true};
  tile.terrainId=symbol(tile.land);
  assert.deepEqual(adjacency(s,'学術区',center),{science:1});
  assert.deepEqual(adjacency(s,'精霊区',center),{food:1,mana:1});
  assert.deepEqual(adjacency(s,'魔法区',center),{mana:3});
  s.chronicle.sites[cityId]={'冒険者街':key};
  assert.deepEqual(adjacency(s,'学術区',center),{science:0});
  assert.deepEqual(adjacency(s,'精霊区',center),{});
  assert.deepEqual(adjacency(s,'魔法区',center),{});
});

test('reserving a district releases its worker and blocks reassignment',()=>{
  const key='1,0,-1';
  let s=play(start(),'Study',{track:'C',goal:'狩猟団'});
  s=play(s,'AdvanceChronicle',{skipPending:true});
  s=play(s,work,pin(key));
  s=play(s,'StartDistrict',{cityId,itemId:'冒険者街',tileKey:key});
  assert.deepEqual(city(s).priorityTiles,[]);
  assert.ok(!forecastCity(s,city(s)).workedTiles.includes(key));
  assert.equal(execute(s,work,pin(key)).ok,false);
  assert.deepEqual(save(s),s);
});

test('wetland route and prices use actual substrate and vegetation, never the icon alone',()=>{
  const s=start(), party=s.parties['party-1'], key='1,-1,0', t=s.world.tiles[key];
  assert.equal(tilePurchaseCost(s,city(s),s.world.tiles[ruin]),40);
  assert.equal(planMarch(s,party,ruin).turns,1);
  t.land={relief:'valley',geology:'clay',vegetation:'reed',deposit:'fossil',ley:false};t.terrainId=symbol(t.land);
  assert.equal(terrainMovementCost(t),2);
  assert.equal(tilePurchaseCost(s,city(s),t),35);
  assert.equal(validatePartyPath(s,party,[key,ruin]).ok,false);
  s.world.tiles['1,0,-1'].land={...t.land};s.world.tiles['1,0,-1'].terrainId=t.terrainId;
  assert.equal(planMarch(s,party,ruin).turns,2);
});

test('old saves keep the original map, command gate and historical yields',()=>{
  for (const old of [createSettlementGameState(),createChronicleGameState(117,{layers:false})]) {
    const s=start(old);
    assert.equal(s.world.landVersion,undefined);
    assert.deepEqual(save(s),s);
    assert.equal(execute(s,work,pin(center)).ok,false);
    assert.throws(()=>enableLand(s));
  }
});

test('reject incomplete layers, unknown types, mismatched symbols, forged deposits and invalid pins',()=>{
  const base=start();
  for(const mutate of [
    s=>delete s.world.landVersion,s=>s.world.landVersion=2,s=>delete s.world.tiles[center].land,
    s=>s.world.tiles[center].land.relief='toString',s=>s.world.tiles[center].land.vegetation='reed',
    s=>s.world.tiles[center].land.geology='unknown',s=>s.world.tiles[center].land.deposit='iron',
    s=>s.world.tiles[center].terrainId='plains',s=>s.world.tiles[center].land.ley=1,
    s=>city(s).priorityTiles=[center,center],s=>city(s).priorityTiles=[ruin],s=>realm(s).progress.religion=-1,
    s=>s.world.tiles[ruin].land.ley=false
  ]) {
    const s=structuredClone(base);mutate(s);assert.throws(()=>save(s),/セーブデータ/);
  }
});

test('地形と地質の全項目に読み方と解説があり、資料と一致する', () => {
  const guide=readFileSync(new URL('../doc/LAND.md',import.meta.url),'utf8');
  const terms={...relief,...geology};
  assert.deepEqual(Object.keys(landNotes).sort(),Object.keys(terms).sort());
  for (const [id,{name}] of Object.entries(terms)) {
    assert.ok(landNotes[id].startsWith(name+'（'),name);
    assert.match(landNotes[id],/（[ぁ-んー]+）とは、.+。/);
    assert.ok(guide.includes(landNotes[id]),name);
  }
});

test('産出シンボルは新旧地図の全マスで作業時の値に一致し、セーブに影響しない',()=>{
  for (const s of [start(),start(createChronicleGameState(117,{layers:false}))]) {
    const before=serializeGameState(s);
    const kinds=new Set();
    for (const tile of Object.values(s.world.tiles)) {
      const y=tileYields(s,tile);
      assert.deepEqual(y,landYields(tile));
      assert.deepEqual(symbolRows(y,'off'),[]);
      for (const style of ['icons','numbers']) {
        const rows=symbolRows(y,style);
        assert.ok(rows.length<=2);
        if (tile.terrainId==='void') assert.deepEqual(rows,[]);
        const displayed=emptyYields();
        for (const {id,amount} of rows.flat()) {
          assert.ok(amount>0 && yieldNames[id]);
          if (style==='numbers') assert.equal(displayed[id],0);
          if (style==='icons' && y[id]<=4) assert.equal(amount,1);
          kinds.add(id); displayed[id]+=amount;
        }
        assert.deepEqual(displayed,y,tile.key);
      }
    }
    if (s.world.landVersion) assert.equal(kinds.size,7);
    assert.equal(serializeGameState(s),before);
  }
});

test('同じ資源の繰り返し、合計9点、2桁の区画収入を省略せず表示する',()=>{
  const y={food:2,production:2,gold:2,mana:2,religion:1};
  assert.equal(symbolRows(y,'icons').flat().length,9);
  assert.equal(symbolRows(y,'numbers').flat().length,5);
  assert.deepEqual(symbolRows({gold:13},'icons'),[[{id:'gold',amount:13}]]);
  assert.deepEqual(symbolRows({production:3},'icons').flat().map(x=>x.id),Array(3).fill('production'));
});

test('建設中は産出なし、完成後は区画と隣接効果の合計へ切り替わる',()=>{
  const s=start(), key='-1,1,0', tile=s.world.tiles[key];
  assert.ok(tileYields(s,tile).food>0);
  s.chronicle.sites[cityId]={'学術区':key};
  assert.deepEqual(tileYields(s,tile),emptyYields());
  city(s).buildings.push('学術区');
  assert.equal(tileYields(s,tile).science,3);
  const actual=()=>forecastCity(s,city(s)).lastYieldBreakdown.buildings.find(b=>b.buildingId==='学術区').yields;
  assert.deepEqual(tileYields(s,tile),actual());
  s.chronicle.sites[cityId]['魔法区']='-1,0,1';
  city(s).buildings.push('魔法区');
  assert.equal(tileYields(s,tile).science,5);
  assert.deepEqual(tileYields(s,tile),actual());
});
