import test from 'node:test';
import assert from 'node:assert/strict';
import { createKingdomGame } from '../src/core/continent.js';
import { createInitialGameState } from '../src/core/game-state.js';
import { itemsFor, neighbors } from '../src/core/chronicle.js';
import { facilitySlot, grant } from '../src/systems/items.js';
import { buildingYields } from '../src/systems/yield-system.js';
import { productionEffect } from '../src/ui/production-effects.js';

const home=s=>s.cities['city-1'];
const effect=(s,id)=>productionEffect(s,home(s),id);
const text=(s,id)=>{
  const {summary,stats,details}=effect(s,id);
  return [summary,stats,...details].join(' ');
};

test('every order has an effect before production without changing the city, treasury, knowledge, inventory or RNG',()=>{
  for (const state of [createKingdomGame(117),createInitialGameState(117)]) {
    const before=JSON.stringify(state);
    for (const item of Object.values(itemsFor(state))) {
      const info=effect(state,item.itemId);
      assert.ok(info.brief && info.summary,item.itemId);
      assert.doesNotMatch(JSON.stringify(info),/undefined|NaN|null/);
      if (item.category==='unit') assert.match(info.stats,/HP \d+/);
      else if (item.itemId!=='walls') assert.match(info.summary,/毎ターン .*＋\d+/);
    }
    assert.equal(JSON.stringify(state),before);
  }
});

test('unit previews distinguish military, settler, scouting and dungeon actions and respect older ability rules',()=>{
  const s=createKingdomGame(117);
  assert.match(text(s,'settler'),/都市を建設.*非戦闘員.*4マス/);
  assert.match(text(s,'warrior'),/護衛.*50％.*治癒.*最大30.*魔力4/);
  assert.match(text(s,'archer'),/魔法力 18.*射程 2.*魔弾.*敵1体.*魔力波.*敵の一列/);
  assert.match(text(s,'ballista'),/射程 3.*城壁.*最大50％/);
  assert.match(text(s,'狩猟犬'),/視界が4マス.*1\.5倍.*ネズミ/);
  assert.match(text(s,'洞窟案内人'),/食料 \+2.*見通し \+1.*解除率 \+20ポイント/);
  const old=createInitialGameState(117);
  assert.doesNotMatch(text(old,'warrior'),/治癒/);
  assert.doesNotMatch(text(old,'archer'),/魔弾|魔力波/);
  assert.doesNotMatch(text(old,'ballista'),/城壁/);
});

test('building explanations separate permanent output, optional exhibits, defense, faith, prerequisites and expedition services',()=>{
  const s=createKingdomGame(117);
  assert.match(text(s,'granary'),/食料＋2.*人口/);
  assert.match(text(s,'workshop'),/生産＋2/);
  assert.match(text(s,'library'),/科学＋2.*王国年代記の原本/);
  assert.match(text(s,'walls'),/城壁耐久 60.*射程2マスの都市砲撃/);
  assert.match(text(s,'祭壇'),/信仰＋1.*開祖の遺品.*神殿/);
  assert.match(text(s,'冒険者ギルド'),/洞窟案内人を登用可能/);
  assert.match(text(s,'昇降機'),/深層への直行時に食料を消費しない/);
  assert.match(text(s,'軍港区'),/進水費用が金貨20/);
  assert.doesNotMatch(text(createInitialGameState(117),'monument'),/傑作|展示|世界遺産/);
  const c=home(s);
  c.buildings.push('monument');
  grant(s,c.ownerId,'dawn',[],'建設').slot=facilitySlot(c.id,'monument',0);
  assert.equal(buildingYields(s,c,'monument').culture,5);
  assert.match(text(s,'monument'),/毎ターン 文化＋2.*暁の建国.*展示で毎ターン文化＋3・金貨＋2/);
  s.realms.pool=['forge'];
  assert.doesNotMatch(text(s,'monument'),/世界遺産/);
  assert.match(text(s,'workshop'),/神殺しの大炉/);
});

test('district yield uses its reserved site and counts only completed neighbouring districts',()=>{
  const s=createKingdomGame(117),c=home(s);
  const around=neighbors(s,c.centerHex).filter(t=>t.territoryCityId===c.id);
  const other=neighbors(s,around[0].key).find(t=>t.territoryCityId===c.id && t.key!==c.centerHex);
  s.chronicle.sites[c.id]={'商業区':around[0].key,'冒険者街':other.key};
  assert.equal(effect(s,'商業区').brief,'金貨＋6');
  c.buildings.push('冒険者街');
  assert.equal(effect(s,'商業区').brief,'金貨＋9');
});
