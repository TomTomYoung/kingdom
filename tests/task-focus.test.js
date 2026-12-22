import test from 'node:test';
import assert from 'node:assert/strict';
import { currentAction, followAction, mapSelection, orderedPending, isMapTask } from '../src/ui/task-focus.js';
import { MapCamera } from '../src/ui/map-camera.js';
import { Hex } from '../src/world/hex.js';

const task = (kind, entityId, skipped = false) => ({ id: kind + ':' + entityId, kind, entityId, skipped });
const one = task('party', 'p1'), two = task('party', 'p2'), unit = task('unit', 'u');
const city = task('production', 'c1'), bombard = task('bombardment', 'c2');
const expedition = task('expedition', 'p3'), research = task('research', 'k');

test('ground units precede cities, skipped actions and off-map decisions never pull the camera', () => {
  const tasks = [one, task('party','p4',true), expedition, unit, city, bombard, research];
  assert.deepEqual(orderedPending(tasks), [one, unit, city, bombard, expedition, research]);
  assert.equal(orderedPending([task('party','p1',true), expedition, city])[0], city);
  assert.equal(isMapTask(research), false);
  assert.equal(mapSelection({}, expedition), null);
  assert.equal(mapSelection({}, undefined), null);
  assert.equal(currentAction([one, two, city], 'p2'), two);
  assert.equal(currentAction([one, city], 'c1'), one);
  assert.equal(currentAction([city, bombard], 'c2'), bombard);
});

test('task targets use the actual tile and select the corresponding leader, independent unit or city', () => {
  const state = {
    parties: { p1: { location:'1,0,-1', leaderUnitId:'leader' } },
    units: { u: { location:'0,1,-1' } },
    cities: { c1: { centerHex:'2,-1,-1' }, c2:{ centerHex:'2,0,-2' } }
  };
  assert.deepEqual(mapSelection(state, one), {kind:'party', partyId:'p1', unitId:'leader', key:'1,0,-1'});
  assert.deepEqual(mapSelection(state, unit), {kind:'unit', unitId:'u', key:'0,1,-1'});
  assert.deepEqual(mapSelection(state, city), {kind:'city', cityId:'c1', key:'2,-1,-1'});
  assert.deepEqual(mapSelection(state, bombard), {kind:'city', cityId:'c2', key:'2,0,-2'});
});

test('advance only when the acting entity finished, including a second city after bombardment', () => {
  const move = {type:'MoveParty', payload:{partyId:'p2'}};
  assert.equal(followAction([one,two,city], [two,city], move), false);
  assert.equal(followAction([one,two,city], [one,city], move), true);
  assert.equal(followAction([one,city], [city], {type:'AttackParty',payload:{attackerPartyId:'p1'}}), true);
  assert.equal(followAction([city,bombard], [city], {type:'BombardParty', payload:{cityId:'c2'}}), true);
  assert.equal(followAction([city,bombard], [bombard], {type:'SetCityProduction',payload:{cityId:'c1'}}), true);
  assert.equal(followAction([one,city], [city], {type:'SkipTurnAction'}), true);
  assert.equal(followAction([city], [one,city], {type:'ResumeTurnAction'}), true);
  assert.equal(followAction([city,research], [research], {type:'SkipTurnAction'}), false);
  assert.equal(followAction([one], [], move), false);
});

test('map task stays centered in the visible area at each zoom and at all four edges', () => {
  for (const [width,height,right,bottom,toolbar] of [[1440,640,0,0,0],[1440,640,440,0,0],[390,578,0,486,47]]) {
    for (const zoom of [1,2,3]) {
      const camera = new MapCamera();
      camera.zoom = zoom;
      for (const tile of [new Hex(-18,0,18),new Hex(18,0,-18),new Hex(-9,18,-9),new Hex(9,-18,9)]) {
        const insets = {right, bottom, toolbar};
        camera.centerInView(tile,18,width,height,insets);
        camera.clamp(18,width,height,insets);
        camera.clamp(18,width,height);
        const { x,y } = camera.project(tile,width,height);
        assert.ok(Math.abs(x - (width-right)/2) < 1e-6);
        assert.ok(Math.abs(y - (height-bottom+toolbar)/2) < 1e-6);
        assert.equal(camera.hexAt(x,y,width,height).key, tile.key);
        assert.equal(camera.zoom, zoom);
      }
    }
  }
});
