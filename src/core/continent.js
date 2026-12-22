import { enableItems } from '../systems/items.js';
import { enableFaith } from '../systems/faith.js';
import { enableExploration } from '../systems/exploration.js';
import { initialChronicle } from './chronicle.js';
import { siteAt } from '../systems/realm-catalog.js';
import { distance, inWaste, enableFrontier } from '../systems/frontier.js';
import { enableRealms } from '../systems/realms.js';
import { createInitialGameState, addKingdom } from './game-state.js';
import { initializeUnitAbilities } from './abilities.js';
import { createUnit } from '../models/unit.js';
import { createParty } from '../models/party.js';
import { initializeCityDefense } from '../models/city-defense.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { calculateCityYields } from '../systems/yield-system.js';
import { shapeContinent } from '../world/watershed.js';
import { Hex } from '../world/hex.js';

const nations = [
  ['黎明王国','暁都'], ['夕映王国','黄昏都'], ['白嶺公国','雪冠城'],
  ['翡翠連邦','翠河府'], ['紅砂帝国','赤砂城'], ['紺碧同盟','蒼海都'],
];

export function capitals(radius, count) {
  if (![18,24].includes(radius) || ![4,6].includes(count)) throw Error('大陸の設定が不正です');
  const r=radius===18?11:15, h=Math.floor(r/2);
  const starts=count===6 ? [[-r,0],[0,-r],[r,-r],[r,0],[0,r],[-r,r]]
    : [[-r,0],[h,-r],[r,0],[-h,r]];
  return starts.map(([q,t])=>new Hex(q,t));
}

function deploy(s,ownerId,location) {
  const partyId='party-'+s.nextIds.party++;
  const ids=['warrior','warrior','archer','archer','ballista'].map(type=>{
    const id='unit-'+s.nextIds.unit++;
    const u=createUnit(id,ownerId,type,location);
    u.partyId=partyId;
    s.units[id]=u;
    s.kingdoms[ownerId].unitIds.push(id);
    initializeUnitAbilities(s,u);
    return id;
  });
  const p=createParty(partyId,ownerId,ids,location);
  p.formation={'front-center':ids[0],'front-left':ids[1],'middle-center':ids[2],'rear-left':ids[3],'rear-right':ids[4]};
  p.guardOrders[ids[1]]={targetUnitId:ids[0],mode:'share'};
  s.parties[partyId]=p;
}

// Independent starts. Never resize or reseed a game in progress.
export function createContinentGameState(seed=117,{radius=18,count=4,atlas='draw'}={}) {
  if (!['classic','draw','all'].includes(atlas)) throw Error('自由都市と遺産の設定が不正です');
  const starts=capitals(radius,count);
  if (!Number.isSafeInteger(seed)||seed<1||seed>999999) throw Error('地図番号が不正です');
  const s=createInitialGameState(seed,{radius});
  s.scenarioId='continent';
  s.cityDefenseVersion=3;
  s.activeAbilityVersion=3;
  s.aiInfrastructureVersion=s.aiExpansionVersion=1;
  const tiles=s.world.tiles;
  for (const tile of Object.values(tiles)) tile.cityId=tile.territoryCityId=tile.ownerId=null;
  for (const [i,center] of starts.entries()) {
    const id='kingdom-'+(i+1), cityId='city-'+(i+1), [name,cityName]=nations[i];
    if (i) {
      addKingdom(s,{id,name,cityId,cityName,centerHex:center.key,controllerType:'ai'});
      s.kingdoms[id].aiPolicy='reinforcements';
    } else {
      const city=s.cities[cityId];
      city.centerHex=center.key;
      city.name=cityName;
      initializeCityDefense(s,city);
    }
    for (const [n,hex] of Hex.range(center,1).entries()) {
      const tile=tiles[hex.key];
      tile.ownerId=id;
      tile.territoryCityId=cityId;
      tile.terrainId=['grassland','forest','plains','plains','grassland','hills','arcane'][n];
    }
    tiles[center.key].cityId=cityId;
    const start=Hex.range(center,1).find(h=>h.distance(new Hex(0,0))<center.distance(new Hex(0,0)));
    deploy(s,id,start.key);
    calculateCityYields(s,s.cities[cityId]);
    updateDerivedCapabilities(s.kingdoms[id],s);
  }
  s.scenarioObjective={type:'control-cities',participantIds:[...s.turnOrder],turnLimit:120};
  s.gameResult=null;
  return enableRealms(enableFrontier(s),atlas);
}

// One ruleset for all new games. Choose the entrance after the atlas has
// placed its multi-hex landmarks. It is always two steps from its capital.
export function createKingdomGame(seed=117,settings={}) {
  const s=createContinentGameState(seed,{atlas:'all',...settings});
  s.unified={version:1,others:{},orders:1};
  for (const id of s.turnOrder) {
    const k=s.kingdoms[id], center=s.cities[k.cityIds[0]].centerHex;
    const tile=Hex.range(Hex.fromKey(center),2).map(h=>s.world.tiles[h.key])
      .find(t=>t && distance(center,t.key)===2 && t.terrainId!=='void' && !siteAt(s,t.key) && !inWaste(s,t.key));
    if (!tile) throw Error('迷宮入口の配置に失敗しました');
    tile.terrainId='arcane';
    const c={...initialChronicle(),ownerId:id,entrance:tile.key};
    if (id===s.turnOrder[0]) s.chronicle=c;
    else s.unified.others[id]=c;
  }
  shapeContinent(s);
  enableExploration(s);
  enableFaith(s);
  enableItems(s);
  return s;
}
