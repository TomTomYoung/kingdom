import test from 'node:test';
import assert from 'node:assert/strict';
import { createContinentGameState } from '../src/core/continent.js';
import { restoreGameState,serializeGameState } from '../src/core/game-state.js';
import { AIController } from '../src/core/ai-controller.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { command } from '../src/core/commands.js';
import { enableTurnFlow,pendingTurnTasks } from '../src/core/turn-tasks.js';
import { enableLand } from '../src/systems/land-system.js';
import { validateSplitParty, validateMergeParties, validateReinforceParty } from '../src/systems/party-reorganization.js';
import { forecastAssault } from '../src/systems/frontier-combat.js';
import { distance, reserved } from '../src/systems/frontier.js';
import { planMarch } from '../src/systems/movement-system.js';
import { ports, landmarks, wonders, classic, patron, invest, finishProjects, realmIncome, term } from '../src/systems/realms.js';
import { renderRealms } from '../src/ui/realms-panel.js';
import { Hex } from '../src/world/hex.js';

const me='kingdom-1', them='kingdom-2';
const attempt=(s,type,payload={})=>RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'cmd-'+s.commandLog.length));
function act(s,type,payload={}) {
  const r=attempt(s,type,payload);
  assert.ok(r.ok,type+' '+r.reason);
  return r.state;
}
function pass(s) {
  for (const t of pendingTurnTasks(s,s.activePlayerId)) s=act(s,'SkipTurnAction',{taskId:t.id});
  return act(s,'EndTurn');
}
const save=s=>restoreGameState(serializeGameState(s));
const begin=()=>act(enableTurnFlow(enableLand(createContinentGameState(117,{atlas:'classic'}))),'StartTurn');
const keyFor=(s,id)=>Object.keys(s.realms.sites).find(key=>s.realms.sites[key].id===id);
function relocate(s,p,key) {
  p.location=key;
  for (const id of p.unitIds) s.units[id].location=key;
}
function study(s,id) {
  s.kingdoms[id].research.completedTechnologyIds=['writing','agriculture','engineering'];
  s.kingdoms[id].progress.science=52;
}

test('all classic maps have twelve reproducible, independent sites outside the initial capitals and waste',()=>{
  for (const radius of [18,24]) for (const count of [4,6]) for (const seed of [1,117,999999]) {
    const s=createContinentGameState(seed,{radius,count,atlas:'classic'});
    assert.deepEqual(s.realms,createContinentGameState(seed,{radius,count,atlas:'classic'}).realms);
    assert.equal(Object.keys(s.cities).length,count);
    const sites=Object.entries(s.realms.sites);
    assert.deepEqual(sites.map(([,t])=>t.id).sort(),[...classic[0],...classic[1]].sort());
    for (const [key] of sites) {
      assert.ok(reserved(s,key));
      assert.equal(s.world.tiles[key].ownerId,null);
      assert.ok(distance(s.frontier.castle,key)>2);
    }
    for (const c of Object.values(s.cities)) {
      assert.ok(sites.some(([key,t])=>t.kind==='port' && distance(c.centerHex,key)===5));
      assert.ok(sites.some(([key,t])=>t.kind==='landmark' && distance(c.centerHex,key)===4));
    }
  }
});

test('envoys, leadership, trade cooldown, contract duration and independent recovery',()=>{
  let s=begin();
  const tileKey=keyFor(s,'bastion'), deal=action=>({tileKey,action});
  for (const action of ['levy','trade','__proto__']) assert.equal(attempt(s,'FreeCity',deal(action)).ok,false);
  const original=s;
  s=act(s,'FreeCity',deal('envoy'));
  assert.equal(original.kingdoms[me].stockpiles.popularSupport,30);
  assert.equal(attempt(s,'FreeCity',deal('envoy')).ok,false);
  s=act(s,'FreeCity',deal('trade'));
  assert.equal(s.kingdoms[me].stockpiles.gold,128);
  assert.equal(attempt(s,'FreeCity',deal('trade')).ok,false);
  s=act(s,'FreeCity',deal('levy'));
  assert.equal(s.kingdoms[me].stockpiles.popularSupport,7);
  const p=Object.values(s.parties).find(p=>p.levy);
  assert.equal(p.location,tileKey);
  assert.equal(p.levy.until,7);
  assert.equal(p.activationState,'ready');
  assert.equal(validateSplitParty(s,me,p.id,[p.unitIds[0]],tileKey).ok,false);
  assert.equal(validateMergeParties(s,me,p.id,'party-1').ok,false);
  assert.equal(validateReinforceParty(s,me,p.id,[]).ok,false);
  assert.equal(attempt(s,'FreeCity',deal('levy')).ok,false);
  assert.deepEqual(save(s),s);
  s=act(pass(s),'FreeCity',deal('envoy'));
  assert.equal(patron(s,s.realms.sites[tileKey]),null);
  assert.equal(attempt(s,'FreeCity',deal('trade')).ok,false);
  while (s.currentTurn<2 || s.activePlayerId!==them) s=pass(s);
  s=act(s,'FreeCity',deal('envoy'));
  assert.equal(patron(s,s.realms.sites[tileKey]),them);
  assert.equal(s.parties[p.id].ownerId,me);
  while (s.currentTurn<6) s=pass(s);
  assert.ok(save(s).parties[p.id]);
  while (s.currentTurn<7) s=pass(s);
  assert.equal(s.parties[p.id],undefined);
  assert.ok(p.unitIds.every(id=>!s.units[id] && !s.kingdoms[me].unitIds.includes(id)));
  assert.equal(s.eventLog.filter(e=>e.type==='LevyReturned').length,1);
  s=pass(save(s));
  assert.equal(attempt(s,'FreeCity',deal('levy')).ok,false);
  while (s.currentTurn<9 || s.activePlayerId!==them) s=pass(s);
  s=act(s,'FreeCity',deal('levy'));
  assert.ok(Object.values(s.parties).some(a=>a.levy && a.ownerId===them));
  assert.deepEqual(save(s),s);
});

test('only one discovery per kingdom, ongoing garrison and observatory bonuses',()=>{
  let s=begin();
  const key=keyFor(s,'salt'), army=s.parties['party-1'];
  const start=Hex.range(Hex.fromKey(key),1).find(h=>h.key!==key && s.world.tiles[h.key]?.terrainId==='plains') ??
    Hex.range(Hex.fromKey(key),1).find(h=>h.key!==key && s.world.tiles[h.key] && s.world.tiles[h.key].terrainId!=='void');
  relocate(s,army,start.key);
  const path=planMarch(s,army,key).prefix;
  assert.equal(path.at(-1),key);
  s=act(s,'MoveParty',{partyId:army.id,path});
  assert.equal(s.kingdoms[me].stockpiles.gold,140);
  realmIncome(s,[]);
  assert.equal(s.kingdoms[me].stockpiles.gold,145);
  s.realms.built.lens='city-1';
  realmIncome(s,[]);
  assert.equal(s.kingdoms[me].stockpiles.gold,155);
  relocate(s,s.parties[army.id],start.key);
  s.parties[army.id].movementRemaining=2;
  s=act(s,'MoveParty',{partyId:army.id,path});
  assert.deepEqual(s.realms.sites[key].seen,[me]);
  assert.equal(s.kingdoms[me].stockpiles.gold,155);
  assert.deepEqual(save(s),s);
});

test('shared construction diverts only the invested half and compensates every losing city',()=>{
  let s=begin();
  const order={cityId:'city-1',wonderId:'forum'};
  assert.equal(attempt(s,'Wonder',order).ok,false);
  study(s,me);study(s,them);
  s=act(s,'Wonder',order);
  assert.equal(attempt(s,'Wonder',order).ok,false);
  assert.equal(invest(s,'city-1',5),2);
  assert.equal(s.realms.projects['city-1'].work,3);
  assert.deepEqual(save(s),s);
  s=act(pass(s),'Wonder',{...order,cityId:'city-2'});
  const events=[];
  invest(s,'city-2',8);
  assert.equal(invest(s,'city-1',70),41);
  finishProjects(s,events);
  assert.equal(s.realms.built.forum,'city-1');
  assert.equal(s.kingdoms[them].stockpiles.gold,104);
  assert.deepEqual(s.realms.projects,{});
  assert.equal(events.filter(e=>e.type==='WonderLost').length,1);
  assert.equal(attempt(s,'Wonder',{...order,cityId:'city-2'}).ok,false);
  s=act(s,'Wonder',{cityId:'city-2',wonderId:'harbor'});
  s=act(s,'Wonder',{cityId:'city-2',wonderId:'cancel'});
  assert.deepEqual(save(s).realms.projects,{});
  assert.equal(classic[2].length,6);
});

test('capture transfers completed bonuses, discards work and leaves the free cities independent',()=>{
  let s=begin();
  const c=s.cities['city-2'], p=s.parties['party-1'];
  s.realms.built.beacon=c.id;
  study(s,them);
  s.realms.projects[c.id]={id:'garden',start:1,work:2};
  c.defense.hp=c.defense.wallHp=0;
  relocate(s,p,c.centerHex);
  s=act(s,'CaptureCity',{cityId:c.id,partyId:p.id});
  assert.equal(term(s,me),8);
  assert.equal(term(s,them),6);
  assert.equal(s.realms.projects[c.id],undefined);
  assert.equal(s.kingdoms[me].cityIds.length,2);
  const tileKey=keyFor(s,'ford');
  for (const action of ['envoy','levy']) s=act(s,'FreeCity',{tileKey,action});
  assert.equal(Object.values(s.parties).find(a=>a.levy).levy.until,9);
  assert.deepEqual(save(s),s);
});

test('old saves stay unmodified, forged leases, duplicate sites and fake monuments fail',()=>{
  let s=begin();
  const legacy=structuredClone(s);
  delete legacy.realms;
  assert.deepEqual(save(legacy),legacy);
  const tileKey=keyFor(s,'ford');
  for (const action of ['envoy','levy']) s=act(s,'FreeCity',{tileKey,action});
  for (const tamper of [
    a=>delete a.realms,
    a=>delete Object.values(a.parties).find(p=>p.levy).levy,
    a=>Object.values(a.parties).find(p=>p.levy).levy.until++,
    a=>a.realms.sites[tileKey].votes[me]=-1,
    a=>a.realms.sites[tileKey].id='spire',
    a=>a.realms.built.lens='city-800',
    a=>a.realms.projects['city-1']={id:'lens',start:1,work:200},
  ]) {
    const a=structuredClone(s);tamper(a);
    assert.throws(()=>save(a),/realms/);
  }
});

test('an AI with zero prior damage takes the last point and wins immediately',()=>{
  let s=pass(begin());
  const p=s.parties['party-2'], f=s.frontier;
  const key=Hex.range(Hex.fromKey(f.castle),1).find(h=>distance(h.key,f.castle)===1 && h.key!==f.vault).key;
  relocate(s,p,key);
  f.siege={total:1800,hp:1,stage:4};
  assert.equal(forecastAssault(s,p,f.castle).damage,1);
  const cmd=new AIController(them).nextCommand(s);
  assert.equal(cmd.type,'AssaultFrontier');
  s=RuleSystem.execute(s,cmd).state;
  assert.equal(s.gameResult.winnerId,them);
  assert.equal(s.gameResult.reason,'demon-king');
  assert.equal(s.gameResult.turn,1);
});

test('the three drawer views enumerate all entries and emit playable orders',t=>{
  const s=act(enableTurnFlow(enableLand(createContinentGameState(117,{atlas:'all'}))),'StartTurn'), view={};
  class Node {
    children=[];
    append(...items){this.children.push(...items);}
    replaceChildren(){this.children=[];}
    setAttribute(){}
    scrollIntoView(){}
  }
  const previous=globalThis.document;
  t.after(()=>{if(previous) globalThis.document=previous;else delete globalThis.document;});
  globalThis.document={createElement:()=>new Node()};
  const root=new Node(), orders=[];
  const draw=()=>renderRealms(root,s,me,view,{issue:(...args)=>orders.push(args),canAct:true});
  const list=n=>[n,...(n.children??[]).flatMap(list)];
  draw();
  const find=name=>list(root).find(n=>n.textContent===name);
  for (const [tab,catalog] of [['自由都市',ports],['世界遺産',wonders],['自然遺産',landmarks]]) {
    find(tab).onclick();
    for (const item of Object.values(catalog)) assert.ok(find(item.name));
    if (tab==='自由都市') {
      assert.equal(find('徴兵 12').disabled,true);
      find('使節 6').onclick();
      assert.ok(attempt(s,...orders[0]).ok);
    }
  }
});

test('two AI squads can finish together before trying to drive off a competitor',()=>{
  let s=pass(begin());
  const f=s.frontier, ai=new AIController(them);
  f.siege={total:1800,hp:200,stage:4};
  const ring=Hex.range(Hex.fromKey(f.castle),1).filter(h=>h.key!==f.castle && h.key!==f.vault);
  const second=s.parties['party-3'];
  second.ownerId=them;
  for (const uid of second.unitIds) s.units[uid].ownerId=them;
  for (const [i,id] of [2,3,1].entries()) relocate(s,s.parties['party-'+id],ring[i].key);
  for (let i=0;i<2;i++) {
    const order=ai.nextCommand(s);
    assert.equal(order.type,'AssaultFrontier');
    const r=RuleSystem.execute(s,order);
    assert.ok(r.ok,r.reason);s=r.state;
  }
  assert.equal(s.gameResult.winnerId,them);
});

test('same-round finishes are independent of kingdom settlement order',()=>{
  const s=begin(), copy=structuredClone(s);
  for (const state of [s,copy]) {
    const ids=['city-1','city-2'];
    if (state===copy) ids.reverse();
    for (const id of ids) state.realms.projects[id]={id:'garden',start:1,work:wonders.garden.cost};
    const events=[];
    finishProjects(state,events);
    assert.equal(events.length,2);
    assert.equal(events.find(e=>e.type==='WonderLost').refund,wonders.garden.cost);
    assert.equal(Object.keys(state.realms.projects).length,0);
  }
  assert.deepEqual(s.realms,copy.realms);
});

test('the world project shares an ordinary production queue at the real round boundary',()=>{
  let s=begin();
  study(s,me);
  s=act(s,'Wonder',{cityId:'city-1',wonderId:'forum'});
  s=act(s,'SetCityProduction',{cityId:'city-1',itemId:'warrior',queue:[]});
  while (s.currentTurn===1) s=pass(s);
  const c=s.cities['city-1'], yieldRate=c.yieldSummary.production;
  assert.ok(yieldRate>0);
  assert.equal(s.realms.projects[c.id].work,Math.ceil(yieldRate/2));
  assert.equal(c.production.progressByItem.warrior??0,Math.floor(yieldRate/2));
  assert.deepEqual(save(s),s);
});
