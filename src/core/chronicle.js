import { vessels } from '../core/naval-data.js';
import { RULESET } from './ruleset.js';
import { discoveries, unlocks } from './chronicle-data.js';
import { Hex } from '../world/hex.js';

export const tracks = Object.freeze({ T: '研究', M: '魔力', C: '文化' });
export const resource = { T: '科学', M: '魔力', C: '文化' };
export const eras = ['部族', '古代文明', '帝国', '騎士', '大魔法', '火薬・魔導', '産業革命', '機械文明', '超文明', '神話'];
export const knowledge = new Map(discoveries.map(([name, track, era, cost, needs, notes]) =>
  [name, { name, track, era, cost, needs, notes }]));
export const plans = new Map(unlocks.map(([name, kind, era, needs, detail]) =>
  [name, { name, kind, era, needs, detail }]));
export const isChronicle = state => (state?.scenarioId === 'chronicle' || state?.unified?.version===1) && state.chronicle?.version === 1;

// The map, parties, cities and turn order are shared. Only the development
// ledger and the underground rooms belong to a single nation. The human
// ledger keeps its historical location so existing interface code and saves
// use the same representation. A view is transient and never stored.
export function developmentOf(s,id) {
  return s.unified?.others[id] ?? s.homeChronicle ?? s.chronicle;
}
export function nationView(s,id) {
  const chronicle=developmentOf(s,id);
  return s.chronicle===chronicle?s:{...s,chronicle,homeChronicle:s.homeChronicle??s.chronicle};
}
export function expeditionViews(s) {
  if (!s.unified) return [s];
  return s.turnOrder.filter(id=>s.kingdoms[id].cityIds.length && developmentOf(s,id).dungeon)
    .map(id=>nationView(s,id));
}
export const entranceOf = s => s.chronicle?.entrance ?? ruin;
export const isEntrance = (s,key) => !!s.chronicle && (s.unified
  ? s.turnOrder.some(id=>developmentOf(s,id).entrance===key) : key===ruin);
export const unlockedTechs = c => Object.values(RULESET.technologies)
  .filter(t=>c.completed.includes(t.name)).map(t=>t.id);

// Core IDs must stay stable for legacy commands, abilities, images and saves.
// The new entries use their canonical Japanese keys from the design catalogue.
const legacy = new Map(Object.values(RULESET.items).map(i => [i.name, i.itemId]));
export const itemId = name => legacy.get(name) ?? name;
export const themes = {
  food: '農業区 牧畜区 居住区 医療区 生体研究区 精霊区',
  production: '兵営区 要塞区 兵站区 騎兵区 工業区 軍需工業区 軍港区 魔導工業区 自動生産区 航空区',
  gold: '冒険者街 商業区 港湾区 歓楽街 諜報区 迷宮開発区',
  science: '学術区 参謀区 錬金区 人工知能区 古代文明復元区 次元研究区 時空研究区 天空都市区',
  mana: '魔法区 魔力採取区 召喚区 死霊区 竜騎区 結界区 転移区 神域',
  culture: '宗教区 文化区 行政区 娯楽区',
};
const speciality = new Map(Object.entries(themes).flatMap(([stat, list]) => list.split(' ').map(x => [x,stat])));
const cityYield = {
  井戸: 'food', 住宅: 'food', 貯水池: 'food', 食料備蓄庫: 'food', 診療所: 'science',
  共同墓地: 'mana', 公衆浴場: 'culture', 宿屋: 'gold', 酒場: 'gold', 役場: 'culture',
  警備隊詰所: 'production', 倉庫: 'gold', 厩舎: 'production', 集会所: 'culture', 避難所: 'production',
};

// Pilot economy. Until individual skills are implemented, cohorts use role
// templates with the normal party/formation rules. No invented abilities.
function training({ name, era }) {
  if(name==='狩猟犬')return Object.freeze({...RULESET.unitTypes.warrior,scaleClass:'individual',
    maxHp:75,meleeStrength:16,defenseStrength:10,armor:0,evasion:.2,guardCapacity:0,guardRate:0});
  const guard = /盾兵|重装|近衛|騎士|守護者|ゴーレム|戦車|巨神兵/.test(name);
  const scholar = /術師|魔導|神官|僧侶|賢者|神託|精霊|魔神|天使/.test(name);
  const ranged = scholar || /弓|弩|銃|投石|狙撃|砲|狩人|機関|飛行|飛竜/.test(name);
  const support = /軍師|参謀|測量|技師|案内人|教官|調査員|医|薬草|語り部|兵站|救難|鑑定|巡礼/.test(name);
  const base = RULESET.unitTypes[ranged ? 'archer' : 'warrior'];
  const bonus = (era - 1) * 3;
  return Object.freeze({ ...base, meleeStrength: (support ? 9 : base.meleeStrength) + bonus,
    defenseStrength: (guard ? 24 : support ? 11 : base.defenseStrength) + bonus,
    magicStrength: scholar ? 18 + bonus : 0, rangedStrength: ranged ? 18 + bonus : 0,
    guardCapacity: guard ? 65 : 0, guardRate: guard ? 0.5 : 0, tauntStrength: guard ? 0.15 : 0 });
}
export const allItems = { ...RULESET.items };
export const allUnits = { ...RULESET.unitTypes };
for (const p of plans.values()) {
  if (legacy.has(p.name)) continue;
  const { name, era, kind } = p, unit = kind === 'unit', district = kind === 'district';
  const productionCost = (unit ? 10 : district ? 12 : 8) + era * (unit ? 5 : district ? 9 : 6);
  const item = { itemId: name, name, productionCost, category: unit ? 'unit' : 'building',
    purchaseOptions: district ? {} : { gold: productionCost * 4 } };
  if (unit) allUnits[name] = training(p);
  else {
    const stat = kind === 'city' ? cityYield[name] : speciality.get(district ? name : p.detail);
    if (!stat) throw new Error('Missing production yield: ' + name);
    item.yields = { [stat]: (stat === 'gold' ? 3 : 1) * (district ? 2 : 1 + Math.floor(era / 3)) };
  }
  allItems[name] = Object.freeze(item);
}
const productionItems=Object.freeze({...allItems}), landUnits=Object.freeze({...allUnits});
for (const [id,v] of Object.entries(vessels)) {
  allItems[id]=Object.freeze({itemId:id,name:id,category:'ship'});
  allUnits[id]=Object.freeze({...RULESET.unitTypes.archer,scaleClass:'construct',maxHp:v.hp,
    meleeStrength:0,rangedStrength:v.attack,range:v.range,defenseStrength:v.defense,armor:v.armor});
}
Object.freeze(allItems);
Object.freeze(allUnits);
export const itemsFor = state => isChronicle(state) ? productionItems : RULESET.items;
export const typesFor = state => state.world?.geographyVersion ? allUnits : isChronicle(state) ? landUnits : RULESET.unitTypes;

export function initialChronicle() {
  return { version: 1, completed: [], pending: {}, goals: { T:null, M:null, C:null },
    reserve: 0, manaSpent: 0, sites: {} };
}

// A target may be several discoveries away. Traverse in prerequisite order,
// deduplicating joins. Individual items are allowed to require multiple trees.
export function route(name, completed = []) {
  const seen = new Set(completed), result = [];
  function visit(key) {
    if (seen.has(key)) return;
    seen.add(key);
    const entry = knowledge.get(key) ?? plans.get(key);
    if (!entry) throw new Error('Unknown requirement: ' + key);
    entry.needs.forEach(visit);
    if (knowledge.has(key)) result.push(key);
  }
  visit(name);
  return result;
}
export function stepsFor(c,t,goal=c.goals[t]) {
  return goal ? route(goal,c.completed).filter(n=>knowledge.get(n).track===t) : [];
}
export const active = (c,t) => stepsFor(c,t)[0] ?? null;
export function spent(c,t) {
  return c.completed.reduce((sum,n) => sum + (knowledge.get(n).track === t ? knowledge.get(n).cost : 0),0)
    + Object.entries(c.pending).reduce((sum,[n,v]) => sum + (knowledge.get(n).track === t ? v : 0),0);
}
export function available(k,c,t) {
  if (t === 'M') return Math.max(0,k.stockpiles.mana - c.reserve);
  return Math.max(0,k.progress[t === 'T' ? 'science' : 'culture'] - spent(c,t));
}
export function chooseStudy(state, payload, events) {
  const { track, goal } = payload, c = developmentOf(state,state.activePlayerId);
  if (!isChronicle(state)) return '年代記専用の操作です';
  if (track === 'plan') {
    if (!plans.has(goal)) return '不明な解禁目標です';
    // Only change the tracks needed by the requested unit, district or building.
    const required = Object.keys(tracks).filter(t=>stepsFor(c,t,goal).length);
    if (!required.length || required.every(t=>c.goals[t]===goal)) return '必要な研究は習得済みか予約済みです';
    for (const t of required) c.goals[t]=goal;
  } else if (track === 'reserve') {
    if (!Number.isSafeInteger(goal) || goal < 0 || goal > 9999) return '最低備蓄は0〜9999です';
    c.reserve = goal;
  } else {
    if (typeof track !== 'string' || !Object.hasOwn(tracks,track) ||
        goal !== null && (knowledge.get(goal)?.track !== track || c.completed.includes(goal))) return '選択できない研究です';
    if (c.goals[track] === goal) return '同じ研究設定です';
    c.goals[track] = goal;
  }
  events.push({ type:'StudyChanged', track, goal, ...(state.unified?{kingdomId:state.activePlayerId}:{}) });
}
export const chronicleMana = c => c.completed.includes('魔力感知') ? 2 : 1;

export function settleStudies(state,k,events) {
  const c = developmentOf(state,k.id);
  k.stockpiles.mana += chronicleMana(c);
  for (const t of Object.keys(tracks)) {
    const name = active(c,t);
    if (!name) continue;
    const old = c.pending[name] ?? 0, cost = knowledge.get(name).cost;
    const amount = Math.min(available(k,c,t),cost-old);
    if (amount <= 0) continue;
    if (t === 'M') { k.stockpiles.mana -= amount; c.manaSpent += amount; }
    if (old+amount < cost) { c.pending[name] = old+amount; continue; }
    delete c.pending[name];
    c.completed.push(name);
    // Read-only compatibility index for existing wonder and terrain rules.
    if (state.unified && t==='T') k.research.completedTechnologyIds=unlockedTechs(c);
    if (!active(c,t)) c.goals[t] = null;
    events.push({type:'DiscoveryCompleted', kingdomId:k.id, name, track:t});
  }
}

export const districtCap = city => Math.min(8, Math.ceil(city.population/3));
export const districts = city => city.buildings.filter(id=>plans.get(id)?.kind==='district');
const majors = ['元素魔法院','白魔法院','黒魔法院'];
export const competingMajors = ids => ids.filter(id=>majors.includes(id)).length > 1;
export function unmet(c,city,name) {
  return (plans.get(name)?.needs ?? []).filter(id=>knowledge.has(id)
    ? !c.completed.includes(id) : !city?.buildings.includes(itemId(id)));
}
export function chronicleLock(state, city, id) {
  const item = allItems[id];
  if (!item || id === 'settler') return null;
  const c=developmentOf(state,city?.ownerId);
  const missing = unmet(c,city,item.name);
  if (missing.length) return '必要　' + missing.join('・');
  if (majors.includes(id) && city && competingMajors([...city.buildings.filter(b=>b!==id),id])) return '専門課程は一都市に一つです';
  if (plans.get(id)?.kind === 'district' && !c.sites[city?.id]?.[id]) return '発展図から建設地を選んでください';
  return null;
}
export const ruin = '2,-1,-1';
export function neighbors(state,key) {
  const h = Hex.fromKey(key);
  return Array.from({length:6},(_,i)=>state.world.tiles[h.neighbor(i).key]).filter(Boolean);
}
export function districtAt(state,key) {
  const city = state.world.tiles[key]?.territoryCityId;
  const sites = developmentOf(state,state.cities[city]?.ownerId)?.sites[city];
  return sites && Object.keys(sites).find(id=>sites[id]===key);
}
export function siteError(state,city,id,key) {
  const tile = state.world.tiles[key];
  if (state.frontier?.foes.some(x=>x.key===key)) return '敵を討伐してから建設してください';
  if (!tile || tile.territoryCityId !== city.id || tile.cityId || tile.terrainId==='void' || isEntrance(state,key) || state.realms?.sites[key] || state.realms?.zones?.[key]) return '都市の空き領土を選んでください';
  if (['港湾区','軍港区'].includes(id)) {
    const around=neighbors(state,key);
    if (state.world.geographyVersion) {
      if (!around.some(t=>t.water==='sea')) return '海に接する陸地が必要です';
    } else if (around.length===6) return '沿岸（地図の外縁）が必要です';
  }
  if (id==='迷宮開発区' && !neighbors(state,key).some(t=>isEntrance(state,t.key))) return '迷宮入口の隣が必要です';
  return null;
}
export function releaseSites(state,city) {
  const sites = developmentOf(state,city.ownerId)?.sites[city.id];
  if (sites) for (const id of Object.keys(sites)) {
    if (!city.buildings.includes(id) && ![city.production.currentItemId,...city.production.queue].includes(id)) delete sites[id];
  }
}
export function startDistrict(state,city,{itemId:id,tileKey:key},events) {
  if (!isChronicle(state) || !city || plans.get(id)?.kind!=='district') return '不明な区画です';
  const c=developmentOf(state,city.ownerId), sites=c.sites[city.id]??{};
  if (sites[id] || city.buildings.includes(id)) return 'この区画はすでに着工しています';
  if (id==='神域' && Object.values(c.sites).some(s=>s[id])) return '神域は一国に一つです';
  if (Object.keys(sites).length>=districtCap(city)) return '人口による区画上限です';
  const error=siteError(state,city,id,key);
  if (error || districtAt(state,key)) return error || '建設地が重複しています';
  if (city.priorityTiles) city.priorityTiles=city.priorityTiles.filter(k=>k!==key);
  sites[id]=key; c.sites[city.id]=sites;
  const lock=chronicleLock(state,city,id);
  if (lock) return lock;
  // Keep the old production plan after the district, including partial work.
  const p=city.production;
  if (p.currentItemId) p.queue.unshift(p.currentItemId);
  p.currentItemId=id;
  events.push({type:'ProductionSet',cityId:city.id,itemId:id,tileKey:key,queue:[...p.queue]});
}
