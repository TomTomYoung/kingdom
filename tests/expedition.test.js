import test from 'node:test';
import assert from 'node:assert/strict';
import { createChronicleGameState, createSettlementGameState } from '../src/core/scenarios.js';
import { enableTurnFlow } from '../src/core/turn-tasks.js';
import { command } from '../src/core/commands.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { resolveLegacyExpedition } from '../src/systems/expedition.js';
import { migrateAndValidateSave } from '../src/core/save-validation.js';
import { expandChronicle } from '../src/core/chronicle-save.js';
import { prepareExpedition } from '../src/core/expedition-start.js';
import { restoreGameState, serializeGameState } from '../src/core/game-state.js';
import { packChronicle } from '../src/core/chronicle-save.js';
import { ruin, plans, route, spent, available } from '../src/core/chronicle.js';
import { benefits, delivery, duel, floorLimit, frontier, liquidation } from '../src/systems/expedition.js';
import { floorRooms, depths, roles, services, expeditionEffect } from '../src/systems/expedition-data.js';
import { expeditionBuffer } from '../src/audio/expedition.js';
import { soundForResult } from '../src/ui/audio.js';
import { MapEffects } from '../src/ui/feedback.js';
import { createUnit } from '../src/models/unit.js';

const player='kingdom-1', partyId='party-1', town=s=>s.cities['city-1'];
const party=s=>s.parties[partyId], bank=s=>s.kingdoms[player], run=s=>s.chronicle.dungeon.run;
function execute(s,type,payload={}) {
  return historical(s,command(type,player,s.currentTurn,payload,'e'+s.commandLog.length));
}
// Generate historical save fixtures with v1 rules, which are no longer
// reachable through the live RuleSystem. Also exercise their v2 conversion.
function historical(s,cmd) {
  if(cmd.type!=='Expedition'){
    if(s.chronicle?.dungeon?.run)return {ok:false,state:s,events:[]};
    return RuleSystem.execute(s,cmd);
  }
  const copy=structuredClone(s),events=[];
  const reason=resolveLegacyExpedition(copy,player,cmd.payload,events);
  if(reason)return {ok:false,state:s,events:[],reason};
  copy.commandLog.push(cmd);
  copy.eventLog.push(...events.map(e=>({turn:s.currentTurn,...e})));
  return {ok:true,state:copy,events};
}
function play(s,type,payload) {
  const result=execute(s,type,payload);
  assert.ok(result.ok,type+' '+JSON.stringify(payload)+' '+result.reason);
  return result.state;
}
function deny(s,type,payload) {
  const copy=JSON.stringify(s), r=execute(s,type,payload);
  assert.ok(!r.ok); assert.equal(r.state,s); assert.deepEqual(r.events,[]); assert.equal(JSON.stringify(s),copy);
}
function save(s) {
  const json=serializeGameState(packChronicle(s));
  const converted=restoreGameState(json);
  if(s.chronicle?.dungeon){
    assert.equal(converted.chronicle.dungeon.version,2);
    assert.deepEqual(restoreGameState(JSON.stringify(converted)),converted);
  }
  const restored=JSON.parse(json);
  expandChronicle(restored);migrateAndValidateSave(restored);
  assert.deepEqual(restored,s);
  return restored;
}
const order=(action,target)=>target==null?{partyId,action}:{partyId,action,target};
const act=(s,action,target)=>play(s,'Expedition',order(action,target));
const no=(s,action,target)=>deny(s,'Expedition',order(action,target));
const turn=s=>play(s,'AdvanceChronicle',{turns:1,skipPending:true});
const start=(factory=createChronicleGameState)=>play(enableTurnFlow(factory(117)),'StartTurn');
const historicOpening=()=>prepareExpedition(start()).commandLog.slice(1).reduce((s,cmd)=>historical(s,cmd).state,start());
const opening=historicOpening();
const fresh=()=>structuredClone(opening);
function walk(s,...rooms) {
  for (const i of rooms) s=act(s,'explore',i);
  return s;
}
function win(s) {
  for(let i=0;i<25&&run(s).encounter;i++) s=act(s,'attack');
  assert.equal(run(s).encounter,null);
  return s;
}
function unlock(s,name) {
  for(const key of route(name,s.chronicle.completed)) s.chronicle.completed.push(key);
  bank(s).progress.science=Math.max(bank(s).progress.science,spent(s.chronicle,'T'));
  bank(s).progress.culture=Math.max(bank(s).progress.culture,spent(s.chronicle,'C'));
  s.chronicle.manaSpent=spent(s.chronicle,'M');
}
function service(s,name) {
  unlock(s,name);
  for (const key of plans.get(name).needs) if (plans.has(key)&&!town(s).buildings.includes(key)) service(s,key);
  if (name==='迷宮開発区') s.chronicle.sites['city-1'][name]='1,-1,0';
  town(s).buildings.push(name);
}
function atGate() {
  let s=start();
  for (const cmd of opening.commandLog.slice(1,-1)) s=historical(s,cmd).state;
  return s;
}
function cripple(s) {
  for (const id of party(s).unitIds) s.units[id].hp=s.units[id].currentHp=2;
  return s;
}
function stranded(s) {
  const wounded=act(walk(act(cripple(s),'enter',1),1,3,6,7),'attack');
  assert.equal(run(wounded).encounter.kind,'keeper'); // Guide takes over from the warrior.
  const r=act(wounded,'attack');
  assert.equal(run(r).encounter.kind,'stranded');
  return save(r);
}

test('E01 natural opening uses the original recruit, morning and movement commands',()=>{
  const s=save(fresh());
  assert.equal(s.currentTurn,17);
  assert.equal(party(s).location,ruin);
  assert.equal(party(s).unitIds.length,3);
  assert.equal(s.units['unit-3'].typeId,'洞窟案内人');
  assert.equal(run(s).food,8); assert.equal(benefits(s,party(s)).slots,5);
  assert.equal(bank(s).stockpiles.gold,121);
  assert.deepEqual(historicOpening(),s);
});
test('E02 no legacy expedition or remote discovery, no injected rewards',()=>{
  const old=save(start(createSettlementGameState));
  no(old,'survey'); deny(old,'AdvanceChronicle',{skipPending:true,turns:1});
  const s=save(start());
  no(s,'survey'); unlock(s,'狩猟団'); no(s,'survey');
  const g=atGate();
  no(g,'survey'); no(g,'enter',2); no(g,'enter',0);
  deny(g,'Expedition',{partyId:'constructor',action:'enter',target:1});
  deny(g,'Expedition',{...order('enter',1),gold:999});
  deny(g,'AdvanceChronicle',{skipPending:true,turns:2});
});
test('E03 historical v1 fixture locks the ground, party and turn until extraction',()=>{
  const s=fresh();
  deny(s,'AdvanceChronicle',{skipPending:true,turns:1});
  deny(s,'EndTurn',{}); deny(s,'MoveParty',{partyId,path:['1,-1,0']});
  deny(s,'Study',{track:'T',goal:'文字'});
  deny(s,'Expedition',{partyId:'party-2',action:'return'});
  no(s,'enter',1);no(s,'survey');no(s,'rescue');
  const home=save(act(s,'return'));
  no(home,'return');no(home,'enter',1);
  assert.equal(run(act(turn(home),'enter',1)).floor,1);
});
test('E04 frontier only, no repeated loot or free travel past encounters',()=>{
  const s=fresh();
  assert.deepEqual(frontier(run(s)),[1,2]);
  no(s,'explore',7); no(s,'explore','1'); no(s,'explore',1.25);
  const t=walk(s,1); no(t,'explore',1);
  assert.equal(run(t).food,7);assert.equal(run(t).cargo.length,1);
  const enemy=walk(t,4);
  no(enemy,'explore',6);no(enemy,'return');no(enemy,'disarm');no(enemy,'camp');
});
test('E05 first relic and boss yield four accounts once, without local territory income',()=>{
  const s=fresh(), r=win(walk(win(walk(s,1,3,4)),6,7));
  assert.deepEqual(bank(s),bank(r));assert.equal(r.chronicle.dungeon.cleared,1);
  no(r,'descend');no(r,'analyze');
  const h=save(act(r,'return'));
  const e=h.eventLog.at(-1);
  assert.deepEqual([e.gold,e.science,e.mana,e.culture],[32,6,4,15]);
  assert.deepEqual(h.chronicle.dungeon.relics,[1]);
  for (const key of ['mana','gold']) assert.equal(bank(h).stockpiles[key]-bank(s).stockpiles[key],e[key]);
  for (const key of ['culture','science']) assert.equal(bank(h).progress[key]-bank(s).progress[key],e[key]);
  assert.equal(town(h).localCultureProgress,town(s).localCultureProgress);
  assert.equal(available(bank(h),h.chronicle,'T')-available(bank(s),s.chronicle,'T'),6);
  no(h,'return');
});
test('E06 combat forecast is pure and guard reduces a charged hit after save/load',()=>{
  const s=act(walk(fresh(),1,3,6,7),'attack'), before=structuredClone(s.rng);
  const b=benefits(s,party(s));
  assert.ok(run(s).encounter.heavy);
  const normal=duel(s,party(s),run(s),b,false), guarded=duel(s,party(s),run(s),b,true);
  assert.ok(normal.loss>guarded.loss && normal.damage>guarded.damage);
  assert.deepEqual(s.rng,before);
  assert.deepEqual(act(save(s),'guard'),act(s,'guard'));
  assert.deepEqual(s.rng.territory,opening.rng.territory);
  assert.deepEqual(s.rng.combat,opening.rng.combat);
  assert.notEqual(s.rng.expedition.state,opening.rng.expedition.state);
});
test('E07 bypass costs food, disarming has deterministic success and failure',()=>{
  const s=save(walk(fresh(),2));
  const a=act(s,'avoid');assert.equal(run(a).food,6);assert.deepEqual(a.rng,s.rng);
  const outcomes=new Set();
  for (const value of [1,12345]) {
    const g=atGate();g.rng.expedition.state=value;
    const t=save(walk(act(g,'enter',1),2)), d=act(t,'disarm');
    const ok=d.eventLog.findLast(e=>e.type==='TrapDisarmed').success;
    outcomes.add(ok);
    assert.equal(run(d).cargo.length,Number(ok));assert.equal(d.units['unit-1'].hp,ok?100:81);
    assert.deepEqual(act(save(t),'disarm'),d);
  }
  assert.equal(outcomes.size,2);
});
test('E08 withdrawal sacrifices the latter half of the unshipped cargo',()=>{
  const s=walk(fresh(),1,3,6,7);
  const h=save(act(s,'flee'));
  assert.deepEqual(h.eventLog.at(-1).items,[{floor:1,kind:'cache'}]);
  assert.deepEqual(h.chronicle.dungeon.relics,[]);assert.equal(h.chronicle.dungeon.cleared,0);
});
test('E09 distress locks combat, paid rescue recovers the team and half the cargo',()=>{
  const s=stranded(atGate());
  no(s,'attack');no(s,'flee');no(s,'return');
  const h=save(act(s,'rescue'));
  assert.equal(h.units['unit-1'].hp,31);
  assert.equal(bank(h).stockpiles.gold-bank(s).stockpiles.gold,18-12);
});
test('E10 free personnel evacuation cannot deadlock an empty treasury',()=>{
  const g=atGate();bank(g).stockpiles.gold=0;
  const s=stranded(g);no(s,'rescue');
  const h=save(act(s,'evacuate'));
  assert.equal(bank(h).stockpiles.gold,0); assert.equal(h.units['unit-1'].hp,6);
  assert.equal(run(h),null);
});
test('E11 built rescue service saves every item and charges nothing',()=>{
  const g=atGate();service(g,'救助隊本部');
  const h=save(act(stranded(g),'rescue'));
  assert.equal(h.eventLog.at(-1).fee,0);
  assert.equal(h.eventLog.at(-1).items.length,3);
});
test('E12 capacity forces a real exchange, dropping the original item',()=>{
  const r=save(walk(win(walk(fresh(),1,3,4)),6,8));
  const s=save(win(walk(r,7)));
  assert.equal(run(s).pending.kind,'keeper');no(s,'return');no(s,'replace',5);
  assert.equal(run(act(s,'leave')).cargo.length,5);
  const h=save(act(act(s,'replace',0),'return'));
  assert.ok(!h.eventLog.at(-1).items.some(x=>x.kind==='cache'));
  assert.equal(h.eventLog.at(-1).items[0].kind,'keeper');
});
test('E13 shipping protects a parcel and camp heals only once per expedition',()=>{
  const g=atGate(); service(g,'地下宿営地');
  let s=walk(act(cripple(g),'enter',1),1);
  s=act(s,'camp');no(s,'camp');assert.equal(s.units['unit-1'].hp,37);
  s=save(act(s,'ship',0));no(s,'ship',0);
  assert.equal(run(s).secured.length,1);
  const h=save(act(walk(s,2),'flee'));
  assert.equal(h.eventLog.at(-1).gold,18);
});
test('E14 research permits analysis, only the chosen treatment is paid',()=>{
  const g=atGate();service(g,'遺物研究所'); service(g,'鑑定屋');
  const s=save(walk(act(g,'enter',1),1,3,6));
  const a=save(act(s,'analyze')), b=save(act(s,'return'));
  assert.equal(bank(a).progress.science-bank(b).progress.science,12);
  assert.equal(bank(b).progress.culture-bank(a).progress.culture,8);
  assert.equal(a.eventLog.at(-1).gold,26);
});
test('E15 unlock next depth via the highest acquired era and the previous guardian',()=>{
  const g=atGate();unlock(g,'工学');
  assert.equal(floorLimit(g.chronicle),1);
  const s=win(walk(act(g,'enter',1),1,3,6,7));
  assert.equal(floorLimit(s.chronicle),2);
  const t=save(act(s,'descend'));
  assert.equal(run(t).food,3); assert.equal(run(t).floor,2);
  assert.deepEqual(run(t).visited,[0]);assert.equal(run(t).cargo.length,4);
  no(t,'descend');
  const h=turn(act(t,'return'));no(h,'enter',3);
  assert.equal(run(act(h,'enter',2)).floor,2);
});
test('E16 provisions cannot become negative, and exhausted parties can return',()=>{
  const g=atGate();unlock(g,'工学');
  let s=win(walk(act(g,'enter',1),1,3,6,7));
  s=act(s,'descend');
  s=walk(s,2,5); // cache and tablet
  if (run(s).pending) s=act(s,'leave');
  s=walk(s,1);assert.equal(run(s).food,0);no(s,'avoid');
  s=act(s,'disarm');if(run(s).pending) s=act(s,'leave');
  no(s,'explore',4);save(act(s,'return'));
});
test('E17 reject fabricated room, reward, RNG, HP and inconsistent save suffixes',()=>{
  const r=walk(fresh(),1,3,6,7);
  for(const mutate of [
    s=>run(s).cargo.push({kind:'keeper',floor:10}),s=>run(s).visited.push(1),
    s=>run(s).encounter.hp++,s=>run(s).food++,s=>s.rng.expedition.state++,
    s=>s.units['unit-1'].hp=s.units['unit-1'].currentHp=2,
    s=>s.chronicle.dungeon.cleared=1,s=>s.commandLog.pop(),s=>delete s.chronicle.dungeon,
    s=>s.chronicle.dungeon.run=null,s=>s.parties[partyId].activationState='ready',
  ]) {
    const forged=structuredClone(r);mutate(forged);
    assert.throws(()=>restoreGameState(JSON.stringify(forged)),/不正/);
  }
});
test('E18 every adventure role and service resolves to a real plan with an effect',()=>{
  assert.equal(new Set([...roles.keys()].map(n=>plans.get(n).era)).size,10);
  for (const name of roles.keys()) assert.equal(plans.get(name).kind,'unit');
  for (const p of plans.values()) if (p.kind==='building' && ['冒険者街','迷宮開発区'].includes(p.detail))
    assert.ok(services.has(p.name),p.name);
  for(const name of [...roles.keys(),...services.keys()]) assert.ok(plans.has(name)&&expeditionEffect(name));
  assert.equal(depths.length,10);
  for(let i=1;i<=10;i++) assert.equal(new Set(floorRooms(i)).size,9);
});
test('E19 duplicate sources do not stack, prospective income never credits the kingdom',()=>{
  const s=atGate(),copy=structuredClone(bank(s));
  town(s).buildings.push('依頼掲示板','買取所','地図屋','道具屋','冒険者酒場');
  const b=benefits(s,party(s));
  s.cities.extra={buildings:['地図屋','道具屋','依頼掲示板','冒険者酒場']};
  bank(s).cityIds.push('extra');
  assert.deepEqual(benefits(s,party(s)),b);
  bank(s).cityIds.pop();
  assert.deepEqual([b.food,b.sight,b.disarm],[9,2,85]);
  assert.equal(liquidation([{kind:'cache',floor:1},{kind:'beast',floor:1}],b).gold,42);
  const q=walk(fresh(),1);const original=structuredClone(bank(q));
  assert.equal(delivery(run(q),b,'return').gold,26);
  assert.deepEqual(bank(q),original);assert.deepEqual(bank(s),copy);
});
test('E20 ten floors can be completed and packed saves restored with late-game fixtures',()=>{
  let s=atGate();unlock(s,'巡礼協定');unlock(s,'真名の狩人');
  const id='unit-4', u=createUnit(id,player,'真名の狩人',ruin);
  u.partyId=partyId;s.units[id]=u;bank(s).unitIds.push(id);s.nextIds.unit++;
  party(s).unitIds.push(id);party(s).formation['front-right']=id;
  for (let floor=1;floor<=10;floor++) {
    s=act(s,'enter',floor);
    const map=floorRooms(floor);
    for(const i of [map.indexOf('cache'),4,map.indexOf('relic'),7]) {
      s=walk(s,i);
      if (run(s).encounter) s=win(s);
    }
    assert.equal(s.chronicle.dungeon.cleared,floor);
    s=turn(act(s,'return'));
    // Use the same field recovery orders available through the lobby.
    while (party(s).unitIds.some(id=>s.units[id].hp<s.units[id].maxHp)) s=turn(play(s,'RestParty',{partyId}));
  }
  assert.equal(save(s).chronicle.dungeon.relics.length,10);no(s,'enter',11);
});
test('E21 five synthesized cues are finite, non-silent, distinct and within headroom',()=>{
  const ctx={sampleRate:44100,createBuffer:(_n,len)=>{const data=new Float32Array(len);return {getChannelData:()=>data};}};
  const unique=new Set();
  for (const [type,key] of [['ExpeditionStarted','cavern'],['TrapDisarmed','snare'],['ExpeditionLoot','treasure'],['ExpeditionStranded','distress'],['ExpeditionReturned','homeward']]) {
    const id=soundForResult({ok:true,events:[{type,action:'return'}]},{type:'Expedition'});
    assert.equal(id,'se-'+key);
    const samples=expeditionBuffer(ctx,id).getChannelData(0);
    assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
    assert.ok(samples.some(x=>Math.abs(x)>.1));unique.add(samples.length+'-'+samples[83]);
  }
  assert.equal(unique.size,5);
});
test('E22 reject malformed receipts, including a fabricated index in the relic catalogue',()=>{
  const h=act(walk(fresh(),1,3,6),'return');
  for (const mutate of [
    e=>e.items.push(null),e=>e.items[0].kind='unknown',e=>e.items[2].floor=33,
    e=>e.action='grant',e=>e.fee=-1,e=>e.gold='100',
  ]) {
    const broken=structuredClone(h);mutate(broken.eventLog.at(-1));
    assert.throws(()=>restoreGameState(JSON.stringify(broken)),/不正/);
  }
  save(h);
});
test('E23 a single guide can form a new party, enter, and extract without escorts',()=>{
  let s=start();
  for (const cmd of opening.commandLog.slice(1)) {
    if (cmd.type==='ReinforceParty') break;
    s=historical(s,cmd).state;
  }
  s=play(s,'MoveParty',{partyId,path:['0,-1,1']});
  s=play(s,'CreateParty',{unitIds:['unit-3'],location:'0,0,0'});
  const id='party-2';
  s=play(s,'MoveParty',{partyId:id,path:['1,-1,0',ruin]});
  for(const [action,target] of [['survey'],['enter',1],['explore',1],['explore',3],['explore',6],['return']])
    s=save(play(s,'Expedition',{...order(action,target),partyId:id}));
  assert.equal(s.eventLog.at(-1).items.length,3);assert.equal(s.eventLog.at(-1).partyId,id);
  assert.deepEqual(s.chronicle.dungeon.relics,[1]);
});
test('E24 a delayed frame during chronicle advancement starts its map burst at radius 8',t=>{
  // Reproduce a frame queued before production completion and delivered after it.
  const original=globalThis.window, previous=globalThis.requestAnimationFrame;
  t.after(()=>{
    if (original===undefined) delete globalThis.window; else globalThis.window=original;
    if (previous===undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame=previous;
  });
  globalThis.window={devicePixelRatio:1};
  globalThis.requestAnimationFrame=()=>1;
  const radii=[];
  const ctx=new Proxy({arc:(x,y,r)=>radii.push(r)}, {get:(o,k)=>o[k]??(()=>{})});
  const effect={ctx,canvas:{clientWidth:600,clientHeight:360},camera:{zoom:1,project:()=>({x:0,y:0})},
    items:[{start:300,ms:1320,type:'reward',lane:0,text:'洞窟案内人 完成'}]};
  for(const now of [100,300,600,1620]) MapEffects.prototype.paint.call(effect,now);
  assert.deepEqual(radii.slice(0,2),[8,8]);assert.ok(radii[2]>8);assert.equal(radii.length,3);
  assert.deepEqual(effect.items,[]);
});
