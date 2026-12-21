import test from 'node:test';
import assert from 'node:assert/strict';
import { createKingdomGame } from '../src/core/continent.js';
import { restoreGameState } from '../src/core/game-state.js';
import { enableTurnFlow } from '../src/core/turn-tasks.js';
import { neighbors, siteError } from '../src/core/chronicle.js';
import { pathToward } from '../src/core/ai-controller.js';
import { enableLand } from '../src/systems/land-system.js';
import { inWaste } from '../src/systems/frontier.js';
import { siteAt } from '../src/systems/realm-catalog.js';
import { claimTileForCity } from '../src/systems/city-territory.js';
import { validateCitySite } from '../src/systems/founding-system.js';
import { terrainMovementCost, getReachablePartyPaths, planMarch, validatePartyPath } from '../src/systems/movement-system.js';
import { landName, landYields } from '../src/world/land.js';
import { Hex } from '../src/world/hex.js';

const start=(seed=117,options={})=>enableLand(enableTurnFlow(createKingdomGame(seed,options)));
function flood(s,starts,allowed) {
  const visited=new Set(starts);
  for(const t of visited) for(const next of neighbors(s,t.key))
    if(allowed(next)) visited.add(next);
  return visited;
}

test('connected coastline, inland rivers, fords and approaches across sizes, nations and atlas settings',()=>{
  for (const radius of [18,24]) for (const count of [4,6]) for (const atlas of ['classic','draw','all'])
  for (const seed of [117,288425,999999]) {
    const s=start(seed,{radius,count,atlas}), tiles=s.world.tiles, all=Object.values(tiles);
    for(const id of ['snow','tundra','desert','river','sea','ford'])
      assert.ok(all.some(t=>(t.land?.climate??t.water)===id),id);
    const sea=all.filter(t=>t.water==='sea');
    const connected=flood(s,sea.filter(t=>Math.max(Math.abs(t.q),Math.abs(t.r),Math.abs(t.s))===radius),t=>t.water==='sea');
    assert.equal(connected.size,sea.length);
    const network=flood(s,sea,t=>!!t.water);
    assert.equal(network.size,all.filter(t=>t.water).length);
    const startTile=tiles[s.cities['city-1'].centerHex];
    const walk=t=>terrainMovementCost(t)!==null;
    const accessible=t=>walk(t)&&!inWaste(s,t.key)&&!['sky','tide','frost'].includes(siteAt(s,t.key)?.id);
    for(const pass of [walk,accessible]) {
      const reached=flood(s,[startTile],pass);
      assert.equal(reached.size,all.filter(pass).length);
    }
    for(const c of Object.values(s.cities)) for(const h of Hex.range(Hex.fromKey(c.centerHex),2))
      assert.ok(tiles[h.key].land&&!tiles[h.key].land.climate);
    for(const key of [s.frontier.vault,s.frontier.castle,...Object.keys(s.realms.sites),...Object.keys(s.realms.zones??{})])
      assert.ok(tiles[key].land);
  }
});

test('arid and cold terrain change food and movement while preserving deposits and ley lines',()=>{
  const s=start(),all=Object.values(s.world.tiles);
  for (const t of all.filter(t=>t.land?.climate)) {
    const l=t.land, y=landYields(t);
    if (l.climate==='tundra') assert.equal(y.food,Number(['plain','valley'].includes(l.relief)));
    else {
      assert.equal(y.food,0);
      assert.equal(terrainMovementCost(t),2);
    }
    if (l.ley) assert.equal(y.mana>=2,true);
    if (l.deposit==='gem') assert.ok(y.gold>=2);
  }
  const pasture={land:{relief:'plain',geology:'shale',vegetation:'bare',deposit:null,ley:false}};
  assert.equal(landYields(pasture).food,1);
  assert.equal(landYields({land:{...pasture.land,climate:'desert'}}).food,0);
  assert.equal(landYields(pasture).food,1);
});

test('human and AI armies share the same blocked water and two-point ford',()=>{
  const s=start(), all=Object.values(s.world.tiles), p=s.parties['party-2'];
  p.activationState='ready';p.movementRemaining=2;
  for (const id of ['sea','river','ford']) {
    const t=all.find(t=>t.water===id && neighbors(s,t.key).some(x=>x.land&&!siteAt(s,x.key)));
    const bank=neighbors(s,t.key).find(x=>x.land&&!siteAt(s,x.key));
    p.location=bank.key;
    for (const u of p.unitIds) s.units[u].location=bank.key;
    const pass=id==='ford', goal=k=>k===t.key;
    assert.equal(terrainMovementCost(t),pass?2:null);
    assert.equal(validatePartyPath(s,p,[t.key]).ok,pass);
    assert.equal(getReachablePartyPaths(s,p).has(t.key),pass);
    assert.deepEqual(planMarch(s,p,t.key)?.prefix??null,pass?[t.key]:null);
    assert.deepEqual(pathToward(s,p,goal),pass?[t.key]:null);
    assert.equal(validateCitySite(s,p.ownerId,t.key).ok,false);
    assert.throws(()=>claimTileForCity(s,s.cities['city-2'],t));
    assert.ok(Object.values(landYields(t)).every(v=>v===0));
    assert.notEqual(landName(t),'虚無');
    if(pass) {
      p.movementRemaining=1;
      assert.equal(validatePartyPath(s,p,[t.key]).ok,false);
    }
  }
});

test('harbours prefer true sea frontage and keep the historical rim rule for earlier saves',()=>{
  const s=start(), city=s.cities['city-1'], all=Object.values(s.world.tiles);
  for (const water of ['sea','river']) {
    const t=all.find(x=>x.land&&!x.ownerId&&!siteAt(s,x.key)&&!inWaste(s,x.key)
      && neighbors(s,x.key).length===6 && neighbors(s,x.key).some(q=>q.water===water)
      && (water==='sea'||!neighbors(s,x.key).some(q=>q.water==='sea')));
    claimTileForCity(s,city,t);
    for (const id of ['軍港区','港湾区']) assert.equal(siteError(s,city,id,t.key)===null,water==='sea');
    delete s.world.geographyVersion;
    assert.match(siteError(s,city,'港湾区',t.key),/外縁/);
    s.world.geographyVersion=1;
  }
});

test('reproducible terrain, exact save round trip and rejection of mismatched water and climate',()=>{
  const s=start(117),all=Object.values(s.world.tiles);
  assert.deepEqual(start(117).world,s.world);
  assert.deepEqual(restoreGameState(JSON.stringify(s)),s);
  const river=all.find(t=>t.water==='river');
  river.terrainId='plains';
  assert.throws(()=>restoreGameState(JSON.stringify(s)),/water/);
  river.terrainId='void';
  all.find(t=>t.land?.climate).land.climate='unknown';
  assert.throws(()=>restoreGameState(JSON.stringify(s)),/land/);
});
