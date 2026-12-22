import test from 'node:test';
import assert from 'node:assert/strict';
import { createKingdomGame } from '../src/core/continent.js';
import { enableLand } from '../src/systems/land-system.js';
import { enableTurnFlow } from '../src/core/turn-tasks.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { AIController } from '../src/core/ai-controller.js';
import { restoreGameState } from '../src/core/game-state.js';
import { command } from '../src/core/commands.js';
import { getReachablePartyPaths } from '../src/systems/movement-system.js';
import { chart, vision, rewardOptions } from '../src/systems/exploration.js';
import { advanceTravelers, encounter } from '../src/systems/travelers.js';
import { frontierTarget, frontierEntryError, distance } from '../src/systems/frontier.js';
import { forecastAssault } from '../src/systems/frontier-combat.js';
import { diplomacyError } from '../src/systems/realms.js';
import { banditLoot, items, vault } from '../src/systems/items.js';
import { playerView, newsText } from '../src/ui/discovery-view.js';
import { frontierMarks } from '../src/ui/frontier-map.js';

const id='kingdom-1',pid='party-1',home='city-1';
const attempt=(s,type,payload={})=>RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'test-'+s.commandLog.length));
function send(s,type,payload) {
  const r=attempt(s,type,payload);
  assert.ok(r.ok,type+' '+r.reason);
  return r.state;
}
const start=()=>send(enableLand(enableTurnFlow(createKingdomGame(117))),'StartTurn');
const reload=s=>restoreGameState(JSON.stringify(s));
function relocate(s,party,key) {
  party.location=key;
  for(const u of party.unitIds)s.units[u].location=key;
}
function visit(s,kind,gift,choice=false,partyId=pid) {
  const p=s.parties[partyId];
  const [tileKey,{path}]=[...getReachablePartyPaths(s,p)].find(([key,r])=>r.path.length===1&&
    !s.world.tiles[key].cityId&&!s.realms.sites[key]);
  s.exploration.huts[tileKey]={kind,gift,choice};
  return send(s,'MoveParty',{partyId,path});
}
test('new maps have both kinds of visit for every lodge, visible starts and private charts',()=>{
  for(const [count,radius] of [[4,18],[6,24]]) {
    const s=createKingdomGame(117,{count,radius});
    const view=playerView(s);
    assert.deepEqual(view.book.contacts,[id]);
    assert.deepEqual(Object.keys(view.cities),[home]);
    assert.deepEqual(Object.keys(view.parties),[pid]);
    assert.equal(frontierMarks(view).length,0);
    assert.equal(frontierTarget(view,s.frontier.vault),null);
    assert.ok(Object.keys(view.exploration.huts).length);
    assert.equal(view.world.tiles[s.cities['city-2'].centerHex].hidden,true);
    assert.equal(view.world.tiles[s.cities['city-2'].centerHex].cityId,null);
    for(const kind of ['集落','賢者','修験者'])for(const choice of [true,false])
      assert.ok(Object.values(s.exploration.huts).some(h=>h.kind===kind&&h.choice===choice));
    const key=Object.keys(s.realms.sites).find(key=>s.realms.sites[key].kind==='port'&&!view.realms.sites[key]);
    assert.match(diplomacyError(s,id,{tileKey:key,action:'envoy'}),/未発見/);
    const p=s.parties[pid],origin=p.location;
    relocate(s,p,key);chart(s,id);
    assert.ok(playerView(s).realms.sites[key]);
    assert.equal(diplomacyError(s,id,{tileKey:key,action:'envoy'}),null);
    relocate(s,p,s.cities['city-2'].centerHex);chart(s,id);
    assert.ok(playerView(s).parties['party-2']);
    relocate(s,p,origin);chart(s,id);
    const back=playerView(s);
    assert.equal(back.world.tiles[key].dim,true);
    assert.ok(back.book.contacts.includes('kingdom-2'));
    assert.ok(!back.parties['party-2']);
    assert.ok(back.realms.sites[key]);
  }
});

test('one-time rewards go to the visiting party and its own nearest city',()=>{
  for(const [kind,gift] of [['集落','people'],['集落','food'],['集落','gold'],['集落','dog'],['賢者','culture'],
    ['賢者','mana'],['賢者','science'],['修験者','guard'],['修験者','heal'],['修験者','level']]) {
    const s=start(),u=s.units['unit-1'],city=s.cities[home],k=s.kingdoms[id];
    u.hp=u.currentHp=50;
    const end=visit(s,kind,gift),r=end.eventLog.find(e=>e.type==='HutReward');
    assert.equal(r.gift,gift);
    assert.ok(!end.exploration.huts[r.tileKey]);
    assert.equal(s.exploration.huts[r.tileKey].gift,gift);
    const c=end.cities[home],owner=end.kingdoms[id],v=end.units[u.id];
    if(gift==='people')assert.equal(c.population,city.population+1);
    if(gift==='food')assert.equal(c.foodStorage,city.foodStorage+12);
    if(['mana','gold'].includes(gift))assert.ok(owner.stockpiles[gift]>k.stockpiles[gift]);
    if(['culture','science'].includes(gift))assert.equal(owner.progress[gift],k.progress[gift]+24);
    if(['guard','dog'].includes(gift))assert.equal(end.units[owner.unitIds.at(-1)].typeId,gift==='guard'?'warrior':'狩猟犬');
    if(gift==='heal')assert.equal(v.hp,v.maxHp);
    if(gift==='level'){assert.equal(v.level,2);assert.equal(v.meleeStrength,u.meleeStrength+2);}
    assert.deepEqual(reload(end),end);
  }
});
test('a choice survives saving, cannot be spoofed, declined by ending the turn or paid twice',()=>{
  const s=visit(start(),'賢者','mana',true),v=s.exploration.pending;
  assert.ok(v);assert.equal(attempt(s,'AdvanceChronicle',{skipPending:true}).ok,false);
  assert.equal(attempt(s,'ChooseGift',{tileKey:v.tileKey,gift:'gold'}).ok,false);
  const payload={tileKey:v.tileKey,gift:'science'};
  const end=send(reload(s),'ChooseGift',payload);
  assert.equal(end.kingdoms[id].progress.science,s.kingdoms[id].progress.science+24);
  assert.equal(attempt(end,'ChooseGift',payload).ok,false);
  assert.deepEqual(reload(end),end);
  end.exploration.pending=v;
  assert.throws(()=>reload(end),/exploration/);
});
test('AI resolves its own choice before ending, including under the command limit',()=>{
  let s=start();
  s.activePlayerIndex=1;s.activePlayerId='kingdom-2';
  s=visit(s,'修験者','heal',true,'party-2');
  const v=s.exploration.pending;
  assert.ok(!rewardOptions(s,v).includes('heal'));
  const cmd=new AIController(s.activePlayerId).nextCommand(s,{forceEnd:true});
  assert.equal(cmd.type,'ChooseGift');
  const r=RuleSystem.execute(s,cmd);
  assert.ok(r.ok);assert.equal(r.state.exploration.pending,null);
  assert.equal(r.state.units[r.state.parties['party-2'].leaderUnitId].level,2);
  assert.equal(r.state.units['unit-1'].level,undefined);
});
test('dog trains from the opening, scouts, shields grain and increases damage against wanderers',()=>{
  let s=start();
  s=send(s,'SetCityProduction',{cityId:home,itemId:'狩猟犬',queue:[]});
  s=send(s,'PurchaseCityItem',{cityId:home,itemId:'狩猟犬',currency:'gold'});
  const uid=s.kingdoms[id].unitIds.at(-1);
  s=send(s,'CreateParty',{unitIds:[uid],location:s.cities[home].centerHex});
  const party=s.parties[s.units[uid].partyId];
  assert.ok([...vision(s,id)].some(key=>distance(key,party.location)===4));
  assert.deepEqual(reload(s),s);
  const key='-11,1,10';
  const rat=s.exploration.roamers.find(x=>x.role==='ネズミ');
  rat.key=key;
  s.cities[home].foodStorage=3;s.currentTurn=2;
  const without=structuredClone(s);
  delete without.parties[party.id];
  const log=[];
  advanceTravelers(s,log);advanceTravelers(without,[]);
  assert.equal(s.cities[home].foodStorage,3);
  assert.equal(without.cities[home].foodStorage,0);
  assert.ok(log.some(e=>e.guard));
  const robber=s.exploration.roamers.find(x=>x.role==='盗賊');
  robber.key='-11,-1,12';
  const damage=forecastAssault(s,party,robber.key).damage;
  s.units[uid].typeId='warrior';
  assert.ok(damage>forecastAssault(s,party,robber.key).damage);
});
test('thieves block entry and drop a real treasure in addition to their weapon',()=>{
  const s=start(),t=s.exploration.roamers.find(a=>a.role==='盗賊'),key='-9,0,9';
  t.key=key;
  assert.ok(frontierEntryError(s,s.parties[pid],key));
  const end=send(s,'AssaultFrontier',{partyId:pid,tileKey:key,ward:false});
  const event=end.eventLog.find(e=>e.type==='FrontierAssault');
  const prize=end.inventory.pieces[event.treasureId];
  assert.equal(event.gold,0);
  assert.equal(prize.ownerId,id);
  assert.equal(prize.slot,vault);
  assert.ok(banditLoot.includes(prize.kind));
  assert.equal(event.treasure,items[prize.kind].name);
  assert.equal(end.eventLog.filter(e=>e.type==='ItemReceived'&&e.pieceId===prize.id).length,1);
  assert.match(newsText(event),/倉庫/);
  assert.doesNotMatch(newsText(event),/換金/);
  assert.equal(Object.values(end.inventory.pieces).filter(x=>x.kind==='dagger'&&x.ownerId===id).length,1);
  assert.equal(end.kingdoms[id].stockpiles.gold,s.kingdoms[id].stockpiles.gold+event.gold);
  assert.ok(!frontierTarget(end,key));
  assert.deepEqual(reload(end),end);
});
test('the same seeded thief in pre-inventory saves still pays its original cash, and old receipts stay readable',()=>{
  const s=start(),tileKey='-9,0,9',payload={partyId:pid,tileKey,ward:false};
  s.exploration.roamers.find(a=>a.role==='盗賊').key=tileKey;
  const modern=send(s,'AssaultFrontier',payload);
  const event=modern.eventLog.find(e=>e.type==='FrontierAssault');
  delete s.inventory;
  const legacy=send(reload(s),'AssaultFrontier',payload);
  const old=legacy.eventLog.find(e=>e.type==='FrontierAssault');
  assert.equal(old.treasure,event.treasure);
  assert.equal(old.gold,items[modern.inventory.pieces[event.treasureId].kind].sale);
  assert.equal(legacy.kingdoms[id].stockpiles.gold,s.kingdoms[id].stockpiles.gold+old.gold);
  assert.match(newsText(old),/換金/);
  assert.equal(reload(legacy).inventory,undefined);
});
test('a surviving thief drops nothing and a repeat defeat awards a second piece plus arrows',()=>{
  const s=start(),tileKey='-9,0,9',payload={partyId:pid,tileKey,ward:false};
  const [a,b]=s.exploration.roamers.filter(x=>x.role==='盗賊');
  a.key=tileKey;
  a.hp=500;
  const partial=send(s,'AssaultFrontier',payload);
  assert.deepEqual(partial.inventory,s.inventory);
  assert.equal(partial.eventLog.some(e=>e.treasure),false);
  a.hp=1;
  const first=send(s,'AssaultFrontier',payload);
  first.exploration.roamers.find(x=>x.id===b.id).key=tileKey;
  Object.assign(first.parties[pid],{attacksRemaining:1,activationState:'ready'});
  const second=send(first,'AssaultFrontier',payload);
  const rewards=second.eventLog.filter(e=>e.treasureId);
  assert.equal(rewards.length,2);
  assert.notEqual(rewards[0].treasureId,rewards[1].treasureId);
  assert.deepEqual(rewards.map(e=>e.lootName),['宵闇の短剣','徹甲矢筒']);
  assert.equal(second.kingdoms[id].stockpiles.gold,s.kingdoms[id].stockpiles.gold);
});
test('an exile walks, builds at most three permanent camps and produces real barbarian raiders',()=>{
  const s=start(),x=s.exploration,events=[];
  const exile=x.roamers.find(a=>a.role==='放逐者'),origin=exile.key;
  for(s.currentTurn=2;s.currentTurn<=45;s.currentTurn++)advanceTravelers(s,events);
  assert.notEqual(exile.key,origin);
  assert.equal(exile.built,3);
  assert.equal(x.camps.filter(c=>c.founder===exile.id).length,3);
  assert.ok(s.frontier.foes.some(f=>f.kind==='band'));
  assert.ok(x.camps.every(c=>frontierTarget(s,c.key).kind==='camp'));
  assert.ok(!s.frontier.foes.some(f=>f.role));
});
test('later generations introduce challengers, squads, casters and beasts with independent actions',()=>{
  const s=start(),events=[];
  for(const [era,role] of [[2,'武芸者'],[4,'追放騎士'],[5,'放浪魔術師'],[6,'夜牙獣']]) {
    assert.ok(!s.exploration.roamers.find(m=>m.role===role));
    s.frontier.era=era;s.currentTurn++;advanceTravelers(s,events);
    const a=s.exploration.roamers.find(m=>m.role===role);
    assert.ok(a);
    if(role==='武芸者')a.key='-9,0,9';
    if(role==='追放騎士') {
      assert.equal(a.members.length,3);
      a.key='-9,-1,10';
      const result=send(s,'AssaultFrontier',{partyId:pid,tileKey:a.key,ward:false});
      const after=frontierTarget(result,a.key);
      assert.equal(after.members[0].hp,0);assert.ok(after.force<encounter(a).force);
    }
  }
  assert.ok(events.some(e=>e.type==='TravelerAttack'&&e.enemy==='武芸者'&&e.damage>0));
});
