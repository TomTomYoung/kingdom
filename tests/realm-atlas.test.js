import test from 'node:test';
import assert from 'node:assert/strict';
import { createContinentGameState } from '../src/core/continent.js';
import { restoreGameState,serializeGameState } from '../src/core/game-state.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { command } from '../src/core/commands.js';
import { enableTurnFlow } from '../src/core/turn-tasks.js';
import { enableLand } from '../src/systems/land-system.js';
import { patron, discover, ports, landmarks, wonders, sizes, realmIncome, projectError, invest, finishProjects } from '../src/systems/realms.js';
import { specialOrders } from '../src/systems/realm-actions.js';
import { policeCities } from '../src/systems/realm-independence.js';
import { passage, reserved, frontierEntryError, distance } from '../src/systems/frontier.js';
import { resetAtlasParty, recordDeaths } from '../src/systems/realm-effects.js';
import { marchCost } from '../src/systems/movement-system.js';
import { Hex } from '../src/world/hex.js';
import { forecastAssault } from '../src/systems/frontier-combat.js';

const me='kingdom-1',them='kingdom-2',p1='party-1',c1='city-1';
const data=s=>s.kingdoms[me].stockpiles;
const attempt=(s,type,payload)=>RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'t'+s.commandLog.length));
function act(s,type,payload={}) {
  const result=attempt(s,type,payload);
  assert.ok(result.ok,JSON.stringify(payload)+' '+result.reason);
  return result.state;
}
const game=()=>act(enableTurnFlow(enableLand(createContinentGameState(117,{atlas:'all'}))),'StartTurn');
const save=s=>restoreGameState(serializeGameState(s));
const keyOf=(s,id)=>Object.keys(s.realms.sites).find(key=>s.realms.sites[key].id===id);
const deal=(s,id,action)=>act(s,'FreeCity',{tileKey:keyOf(s,id),action});
const special=(s,id,action,target='-')=>act(s,'RealmAction',{source:keyOf(s,id)??id,action,target});
const lease=s=>Object.values(s.parties).find(p=>p.levy);
function place(s,p,key) {
  p.location=key;
  for (const uid of p.unitIds) s.units[uid].location=key;
}

test('54 catalogue entries, repeatable draws, connected territories, combat RNG and save boundaries',()=>{
  for (const group of [ports,landmarks,wonders]) assert.equal(Object.keys(group).length,18);
  for (const radius of [18,24]) for (const count of [4,6]) for (const atlas of ['draw','all']) {
    const start=()=>createContinentGameState(271,{radius,count,atlas});
    const s=start(),r=s.realms,values=Object.values(r.sites);
    assert.deepEqual(start().realms,r);
    assert.deepEqual(s.rng,createContinentGameState(271,{radius,count,atlas:'classic'}).rng);
    assert.deepEqual([values.filter(t=>t.votes).length,values.filter(t=>t.seen).length,r.pool.length],sizes(radius,atlas==='all'));
    for (const [key,t] of Object.entries(r.sites)) {
      if (t.kind!=='landmark') continue;
      t.area.forEach((cell,i)=>{
        assert.equal(r.zones[cell],key);
        assert.ok(reserved(s,cell));
        if (i) assert.ok(t.area.slice(0,i).some(a=>distance(a,cell)===1));
      });
    }
    assert.deepEqual(save(s),s);
    if (atlas==='draw') assert.match(projectError(s,me,{cityId:c1,wonderId:Object.keys(wonders).find(id=>!r.pool.includes(id))}),/選んで/);
  }
});

test('every new city can trade and hire its distinctive corps through real commands',()=>{
  for (const id of Object.keys(ports).slice(6)) {
    let s=game();
    assert.equal(attempt(s,'FreeCity',{tileKey:keyOf(s,id),action:'trade'}).ok,false);
    for (const a of ['envoy','trade','levy']) s=deal(s,id,a);
    assert.equal(data(s).popularSupport,7);
    const p=lease(s);
    assert.equal(p.unitIds.length,3);
    assert.equal(p.movementMaximum,ports[id].traits.speed??2);
    if (id==='magi') assert.equal(s.units[p.unitIds[0]].magicStrength,30);
    if (id==='milea') assert.equal(s.cities[c1].foodStorage,8);
    if (id==='blackiron') assert.equal(s.units['unit-1'].blackiron,2);
    if (id==='veterans') assert.equal(s.units['unit-1'].veterans,2);
    if (id==='lion') {
      s=special(s,id,'extend');
      assert.equal(lease(s).levy.until,9);
      assert.equal(specialOrders(s,me,keyOf(s,id)).some(o=>o.payload.action==='extend'),false);
    }
    assert.deepEqual(save(s),s);
  }
});

test('loans, cooldowns, invalid payloads and embargoes are enforced on the engine side',()=>{
  let s=deal(game(),'merida','envoy');
  const source=keyOf(s,'merida');
  const payload={source,action:'loan',target:'-'};
  for (const invalid of [{...payload,cost:-20},{...payload,target:them},{...payload,action:'constructor'}])
    assert.equal(attempt(s,'RealmAction',invalid).ok,false);
  s=act(s,'RealmAction',payload);
  assert.equal(data(s).gold,160);
  assert.equal(attempt(s,'RealmAction',payload).ok,false);
  data(s).popularSupport=100;
  s=special(s,'merida','ban',them);
  assert.equal(s.realms.sites[source].ban[them],7);
  for(let i=0;i<6;i++) realmIncome(s,[]);
  assert.equal(s.realms.effects[me].debt,0);
  assert.equal(data(s).gold,106);
  assert.deepEqual(save(s),s);
});

test('joint expeditions, military contracts and defense use a single shared hire slot',()=>{
  for (const action of ['expedition','alliance','guard']) {
    let s=deal(game(),'ford','envoy');
    data(s).popularSupport=100;
    if (action==='guard') place(s,s.parties['party-2'],Hex.fromKey(s.cities[c1].centerHex).neighbor(3).key);
    s=special(s,'ford',action,action==='alliance'?them:'-');
    const p=lease(s);
    if (action==='expedition') assert.equal(passage(s,p),'共同遠征隊');
    if (action==='alliance') assert.equal(p.levy.rival,them);
    if (action==='guard') assert.equal(p.location,s.cities[c1].centerHex);
    assert.equal(attempt(s,'FreeCity',{action:'levy',tileKey:keyOf(s,'ford')}).ok,false);
    assert.deepEqual(save(s),s);
  }
});

test('one discovery per footprint, final footprint prize once, contest cancels income',()=>{
  const s=game(), t=s.realms.sites[keyOf(s,'giants')],events=[];
  discover(s,me,[...t.area,...t.area],events);
  assert.equal(events.filter(e=>e.type==='LandmarkFound').length,1);
  assert.equal(s.kingdoms[me].progress.science,38);
  place(s,s.parties[p1],t.area[0]);place(s,s.parties['party-2'],t.area[1]);
  realmIncome(s,[]);
  assert.equal(s.kingdoms[me].progress.science,38);
  assert.deepEqual(save(s),s);
});

test('terrain barriers, tides, volcanic hazards, regeneration and underground travel',()=>{
  let s=game();
  const a=s.parties[p1], key=id=>keyOf(s,id);
  assert.ok(frontierEntryError(s,a,key('sky')));
  assert.ok(frontierEntryError(s,a,key('frost')));
  assert.equal(frontierEntryError(s,a,key('tide')),null);
  s.currentTurn=3;
  assert.ok(frontierEntryError(s,a,key('tide')));
  s.currentTurn=7;place(s,a,key('volcano'));
  realmIncome(s,[]);
  assert.equal(s.units['unit-1'].currentHp,80);
  place(s,a,key('tree'));realmIncome(s,[]);
  assert.equal(s.units['unit-1'].currentHp,92);
  s.currentTurn=1;
  place(s,a,key('pit'));discover(s,me,[key('pit'),key('tide')],[]);
  s=special(s,'pit','tunnel',p1+'/'+key('tide'));
  assert.equal(s.parties[p1].location,key('tide'));
  assert.equal(s.parties[p1].activationState,'ended');
  assert.deepEqual(save(s),s);
});

test('titan can be awakened, redirected, and calmed without corrupting frontier saves',()=>{
  let s=game();const key=keyOf(s,'titan');
  data(s).mana=60;place(s,s.parties[p1],key);discover(s,me,[key],[]);
  for(let i=0;i<3;i++) realmIncome(s,[]);
  assert.equal(s.frontier.foes[0].special,'大地の巨獣');
  s=special(s,'titan','lure','city-2');
  assert.equal(save(s).frontier.foes[0].lure,'city-2');
  s=special(s,'titan','calm');
  assert.equal(save(s).frontier.foes.length,0);
});

test('all wonders can be researched, built and restored with their real conditions',()=>{
  let s=game();const k=s.kingdoms[me];
  k.research.completedTechnologyIds=['writing','agriculture','engineering'];k.progress.science=52;
  for (const cid of ['city-2','city-3']) {
    const c=s.cities[cid];c.defense.hp=0;
    place(s,s.parties[p1],c.centerHex);
    s=act(s,'CaptureCity',{cityId:cid,partyId:p1});
    Object.assign(s.parties[p1],{activationState:'ready',attacksRemaining:1});
  }
  const c=s.cities[c1];
  c.buildings=['library','walls','workshop','granary','monument'];c.population=4;
  discover(s,me,['pit','salt','tree'].map(id=>keyOf(s,id)),[]);
  for (const [wonderId,w] of Object.entries(wonders)) {
    s=act(s,'Wonder',{cityId:c1,wonderId});
    invest(s,c1,w.cost*2);
    finishProjects(s,[]);
    assert.equal(s.realms.built[wonderId],c1);
  }
  data(s).mana=99;
  Object.assign(s.parties[p1],{hasAttacked:false,hasMoved:false});
  s=special(s,'gates','gate',p1+'/'+c1);
  assert.equal(s.parties[p1].location,c.centerHex);
  assert.equal(data(s).mana,91);
  assert.deepEqual(save(s),s);
});

test('royal road, wall, hero, shrine, superweapon, observatory and forge effects',()=>{
  let s=game();const k=s.kingdoms[me];
  Object.assign(s.realms.built,{roads:c1,round:c1,tower:c1,shrine:c1,tomb:c1,rampart:'city-2'});
  const p=s.parties[p1],u=s.units['unit-1'];
  resetAtlasParty(s,p);
  assert.equal(p.movementMaximum,4);
  assert.equal(u.maxHp,120);
  assert.equal(marchCost(s,p,s.world.tiles[s.cities['city-2'].centerHex]),2);
  const before=structuredClone(s);u.currentHp=u.hp=0;u.status='downed';
  recordDeaths(s,before,[{type:'CombatDamage',targetUnitId:u.id,remainingHp:0}]);
  assert.equal(data(s).popularSupport,32);
  s.currentTurn=4;realmIncome(s,[]);
  assert.equal(u.currentHp,60);
  s.currentTurn=1;data(s).mana=40;
  place(s,s.parties['party-2'],s.cities[c1].centerHex);
  s=special(s,'tower','strike','party-2');
  assert.equal(s.units['unit-6'].currentHp,70);
  const f=s.frontier,party=s.parties[p1];
  place(s,party,Hex.fromKey(f.vault).neighbor(0).key);
  s.kingdoms[me].research.completedTechnologyIds.push('engineering');
  const damage=()=>forecastAssault(s,party,f.vault).damage;
  const normal=damage();s.realms.built.forge=c1;
  assert.ok(damage()>normal);
  const forged=damage();discover(s,me,[keyOf(s,'dragon')],[]);
  assert.ok(damage()>forged);
});

test('a neglected captured city secedes, saves and returns by diplomacy',()=>{
  let s=game();const c=s.cities['city-2'];
  c.defense.hp=0;place(s,s.parties[p1],c.centerHex);
  s=act(s,'CaptureCity',{partyId:p1,cityId:c.id});
  place(s,s.parties[p1],s.cities[c1].centerHex);data(s).popularSupport=0;
  for (let i=0;i<5;i++) policeCities(s,[]);
  assert.equal(s.cities[c.id],undefined);
  const t=s.realms.sites[c.centerHex];
  assert.equal(t.origin,c.id);
  s=save(s);
  s.currentTurn=3;s.lastSettledTurn=2;s.lastProcessedTurn=3;s.turnTasks.turn=3;
  const port=s.realms.sites[c.centerHex];
  port.votes[me]=3;port.envoys[me]=3;data(s).popularSupport=25;
  assert.equal(patron(s,port),me);
  s=special(s,c.centerHex,'annex');
  assert.equal(s.cities[c.id].ownerId,me);
  assert.deepEqual(save(s),s);
});

test('invalid areas, projects, pool, cooldowns and progress are rejected',()=>{
  const orig=game();
  for(const bad of [
    r=>r.pool.pop(),r=>r.pool[1]=r.pool[0],r=>r.zones['1,2,-3']='foo',r=>r.effects[me].debt=100,
    r=>Object.values(r.sites).find(t=>t.steps).steps[me]=['wrong'],
    r=>Object.values(r.sites).find(t=>t.heat===0).heat=4,
    r=>Object.values(r.sites).find(t=>t.votes).protector=them
  ]) {
    const s=structuredClone(orig);bad(s.realms);
    assert.throws(()=>save(s),/realms/);
  }
});

test('full-roster opponent rounds can be saved at every player boundary', async()=>{
  const {pendingTurnTasks}=await import('../src/core/turn-tasks.js');
  const {continentRound}=await import('../src/core/continent-round.js');
  let s=act(enableTurnFlow(enableLand(createContinentGameState(117,{radius:24,count:6,atlas:'all'}))),'StartTurn');
  for (let n=1;n<=12;n++) {
    for (const t of pendingTurnTasks(s,me)) s=act(s,'SkipTurnAction',{taskId:t.id});
    s=act(s,'EndTurn');
    const round=continentRound(s);
    let result=round.next();
    while(!result.done) result=round.next();
    s=result.value;
    assert.equal(s.activePlayerId,me);
    assert.equal(s.currentTurn,n+1);
    assert.deepEqual(save(s),s);
  }
  assert.ok(s.commandLog.some(c=>c.type==='FreeCity' && c.playerId!==me));
  assert.ok(s.commandLog.some(c=>c.type==='Wonder' && c.playerId!==me));
});
