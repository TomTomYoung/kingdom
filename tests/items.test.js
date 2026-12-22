import { itemOrder } from '../src/core/item-ai.js';
import { salePrice, previewUse, category, banditLoot } from '../src/systems/items.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createKingdomGame } from '../src/core/continent.js';
import { enableLand } from '../src/systems/land-system.js';
import { enableTurnFlow, pendingTurnTasks } from '../src/core/turn-tasks.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { command } from '../src/core/commands.js';
import { restoreGameState } from '../src/core/game-state.js';
import { continentRound } from '../src/core/continent-round.js';
import { playerView } from '../src/ui/discovery-view.js';
import { partyCombatStrength, previewPartyAttack, resolvePartyAttack } from '../src/systems/combat-system.js';
import { forecastCity } from '../src/systems/yield-system.js';
import { completeItem } from '../src/systems/production-system.js';
import { creditExpeditions } from '../src/systems/sorties.js';
import { unitSlot, facilitySlot, hall, vault, atSlot, grant, itemBonus, possessions,
  items, placement, reconcileItems, bounty } from '../src/systems/items.js';

const id='kingdom-1',home='city-1',team='party-1',abroad='-9,0,9';
const u=(i,n=0)=>unitSlot('unit-'+i,n),f=(name=hall,n=0)=>facilitySlot(home,name,n);
const piece=(s,kind,owner=id)=>possessions(s,owner).find(o=>o.kind===kind);
const send=(s,type,payload={})=>RuleSystem.execute(s,command(type,s.activePlayerId,s.currentTurn,payload,'kit-'+s.commandLog.length));
function play(s,type,payload) {
  const r=send(s,type,payload);
  assert.ok(r.ok,r.reason);
  return r.state;
}
const start=()=>play(enableLand(enableTurnFlow(createKingdomGame(117))),'StartTurn');
const reload=s=>restoreGameState(JSON.stringify(s));
const equip=(s,kind,destination)=>play(s,'PlaceItem',{pieceId:piece(s,kind).id,destination});
const refused=(s,kind,destination)=>{
  const before=JSON.stringify(s.inventory);
  const r=send(s,'PlaceItem',{pieceId:piece(s,kind).id,destination});
  assert.equal(r.ok,false);assert.equal(r.state,s);
  assert.deepEqual(r.events,[]);assert.equal(JSON.stringify(s.inventory),before);
};
function relocate(s,pid,key) {
  const p=s.parties[pid];p.location=key;
  for(const uid of p.unitIds)s.units[uid].location=key;
}
function round(s) {
  for(const t of pendingTurnTasks(s))s=play(s,'SkipTurnAction',{taskId:t.id});
  const cycle=continentRound(play(s,'EndTurn'));
  let x;do x=cycle.next();while(!x.done);
  return x.value;
}
test('one common slot accepts swords, shields or staves, with dormant and forbidden cases',()=>{
  const s=start(),a=equip(s,'staff',u(1));
  assert.equal(piece(s,'staff').slot,vault);
  assert.equal(atSlot(a,u(1)).kind,'staff');
  assert.equal(itemBonus(a,a.units['unit-1'],'magic'),0);
  const b=equip(a,'staff',u(3));
  assert.equal(itemBonus(b,b.units['unit-3'],'magic'),5);
  const c=equip(equip(equip(b,'sword',u(1)),'shield',u(1,1)),'arrows',u(1,2));
  assert.equal(itemBonus(c,c.units['unit-1'],'melee'),4);
  assert.equal(itemBonus(c,c.units['unit-1'],'defense'),3);
  assert.equal(itemBonus(c,c.units['unit-1'],'ranged'),0);
  assert.equal(c.units['unit-1'].meleeStrength,s.units['unit-1'].meleeStrength);
  assert.deepEqual(reload(c).inventory,c.inventory);
  for(const [kind,slot] of [['sword',u(1,3)],['sword',u(5)],['shield',u(6)],['tapestry',u(1)],['sword',f()],['icon',f('神殿')],['icon',f(hall,2)],['staff',u(1)+'x']])
    refused(c,kind,slot);
  const d=equip(c,'staff',u(1));
  assert.equal(atSlot(d,u(3)).kind,'sword');
  assert.equal(atSlot(d,u(1)).kind,'staff');
  const back=equip(d,'staff',vault);
  assert.equal(atSlot(back,u(1)),undefined);
});
test('foreign or neutral ground allows two-way intra-party transfer only, even if the destination is empty',()=>{
  let a=equip(equip(start(),'shield',u(1)),'sword',u(2));
  a=play(a,'MoveParty',{partyId:team,path:[abroad]});
  assert.equal(a.world.tiles[abroad].ownerId,null);
  const b=equip(a,'shield',u(2));
  assert.equal(atSlot(b,u(1)).kind,'sword');
  assert.equal(atSlot(b,u(2)).kind,'shield');
  const c=equip(b,'shield',u(3,2));
  refused(c,'shield',vault);refused(c,'staff',u(1));refused(c,'icon',u(1,1));
  c.units['unit-4'].partyId='other-party';
  refused(c,'shield',u(4));
  c.units['unit-4'].partyId=null;
  refused(c,'sword',u(4));
  c.world.tiles[abroad].ownerId='kingdom-2';
  refused(c,'arrows',u(1));
  assert.equal(piece(equip(c,'tapestry',f()),'tapestry').slot,f());
});
test('expedition at a domestic entrance is still away and cannot relay relics via a building',()=>{
  let s=start();grant(s,id,'relic1');
  s=equip(equip(s,'relic1',u(1)),'icon',f());
  s.parties[team].deployment='dungeon';
  refused(s,'relic1',vault);refused(s,'relic1',f());refused(s,'icon',u(1));
  const swapped=equip(s,'relic1',u(3));
  assert.equal(itemBonus(swapped,swapped.units['unit-3'],'magic'),7);
  delete swapped.parties[team].deployment;
  assert.equal(atSlot(equip(swapped,'relic1',f()),u(3)).kind,'icon');
});
test('both sides of a swap must fit, displays affect exactly one city and can be changed after acting',()=>{
  const s=start(),income=s=>forecastCity(s,s.cities[home]).yieldSummary;
  s.cities[home].buildings.push('宗教区');
  const before=income(s);
  const a=equip(equip(s,'tapestry',f()),'icon',u(1));
  assert.equal(income(a).culture,before.culture+1);
  refused(a,'icon',f());
  const b=equip(a,'icon',f(hall,1));
  assert.equal(income(b).religion,before.religion);
  const v=placement(b,id,piece(b,'icon').id,f('宗教区'));
  assert.equal(v.active,true);
  b.parties[team].activationState='ended';
  const c=equip(b,'icon',f('宗教区'));
  assert.equal(income(c).religion,before.religion+2);
  const d=equip(c,'icon',vault);
  assert.equal(income(d).religion,before.religion);
  assert.equal(d.currentTurn,s.currentTurn);
});
test('a masterpiece goes only to its first builder, captured exhibits follow the city, retired items return',()=>{
  const a=start();
  completeItem(a,a.cities[home],'monument','purchase',[]);
  completeItem(a,a.cities['city-2'],'monument','purchase',[]);
  assert.ok(piece(a,'dawn'));
  assert.equal(piece(a,'dawn','kingdom-2'),undefined);
  let b=equip(equip(a,'dawn',f('monument')),'shield',u(1));
  b.cities[home].ownerId='kingdom-2';
  b.units['unit-1'].currentHp=0;
  reconcileItems(b,[]);
  assert.equal(piece(b,'dawn','kingdom-2').slot,f('monument'));
  assert.equal(piece(b,'shield').slot,vault);
  assert.equal(atSlot(b,u(1)),undefined);
});
test('a fragile item wears only on attacks using that stat. Predictions never consume it',()=>{
  const a=start(),b=equip(equip(a,'arrows',u(3)),'sword',u(1));
  const strength=s=>partyCombatStrength(s,s.parties[team],'ranged',1);
  assert.ok(strength(b)>strength(a));
  relocate(b,'party-2',abroad);
  const events=[],p=b.parties[team],enemy=b.parties['party-2'];
  for(let n=4;n>0;n--){
    p.movementRemaining=p.movementMaximum;p.attacksRemaining=1;p.activationState='ready';
    const old=structuredClone(b.inventory);
    const preview=previewPartyAttack(b,team,enemy.id,'ranged');
    assert.ok(preview.ok,preview.reason);assert.deepEqual(b.inventory,old);
    assert.equal(piece(b,'arrows').remaining,n);
    resolvePartyAttack(b,p,enemy,'ranged',events,()=>1);
  }
  assert.equal(events.filter(e=>e.type==='ItemBroken').length,1);
  assert.equal(atSlot(b,u(3)),undefined);
  assert.equal(strength(a),strength(b));
  assert.equal(Object.hasOwn(piece(b,'sword'),'remaining'),false);
});
test('the same dungeon relic cannot be minted twice, and a second thief still gives loot',()=>{
  const s=start(),events=[];
  const receipt={partyId:team,items:[{kind:'relic',floor:1}],gold:0,mana:0,culture:0,science:0};
  s.chronicle.dungeon={version:2,receipts:[receipt,receipt],relics:[]};
  creditExpeditions(s,events);
  assert.equal(possessions(s,id).filter(o=>o.kind==='relic1').length,1);
  assert.equal(items.relic1.name,'星刻の骨笛');
  assert.equal(grant(s,'kingdom-2','relic1'),undefined);
  bounty(s,id,'盗賊',events);bounty(s,'kingdom-2','盗賊',events);
  assert.ok(piece(s,'dagger'));
  assert.equal(piece(s,'dagger','kingdom-2'),undefined);
  assert.equal(possessions(s,'kingdom-2').filter(o=>o.kind==='arrows').length,2);
});
test('store prices, separate instances, old saves and hostile commands',()=>{
  const s=start(),t=play(s,'BuyItem',{kind:'sword'});
  assert.equal(s.kingdoms[id].stockpiles.gold-t.kingdoms[id].stockpiles.gold,24);
  assert.equal(possessions(t,id).filter(o=>o.kind==='sword').length,2);
  for(const kind of ['dagger','unknown','__proto__','relic3'])assert.equal(send(t,'BuyItem',{kind}).ok,false);
  assert.equal(send(t,'BuyItem',{kind:'pike',price:0}).ok,false);
  assert.equal(send(t,'PlaceItem',{pieceId:piece(t,'shield','kingdom-2').id,destination:u(1)}).ok,false);
  assert.equal(send(t,'PlaceItem',{pieceId:'constructor',destination:vault}).ok,false);
  delete s.inventory;
  assert.equal(reload(s).inventory,undefined);
  assert.equal(send(s,'BuyItem',{kind:'shield'}).ok,false);
  delete t.inventory;assert.throws(()=>reload(t),/inventory/);
});
test('save validation rejects duplicated slots, duplicate uniques, forged durability and illegal hosts',()=>{
  const a=equip(start(),'sword',u(1));
  for(const change of [
    s=>piece(s,'staff').slot=u(1),s=>piece(s,'staff').slot=u(1,3),s=>piece(s,'shield').remaining=8,
    s=>piece(s,'arrows').remaining=0,s=>piece(s,'arrows').remaining=5,s=>piece(s,'shield').kind='constructor',
    s=>piece(s,'shield').slot=u(6),s=>piece(s,'tapestry').slot=u(1,1),
    s=>{piece(s,'sword').kind='blade';piece(s,'staff').kind='blade';}
  ]){
    const b=structuredClone(a);change(b);assert.throws(()=>reload(b),/inventory/);
  }
});
test('all rival states use the same items without revealing their stores, across a replay',()=>{
  const a=start(),b=round(a);
  for(const k of b.turnOrder.slice(1))assert.ok(possessions(b,k).some(o=>o.slot!==vault));
  const view=playerView(b);
  assert.ok(Object.values(view.inventory.pieces).every(o=>o.ownerId===id));
  assert.deepEqual(reload(b).inventory,b.inventory);
  assert.deepEqual(round(a).inventory,b.inventory);
});

test('each treasure moves between combat, exhibition and one-time liquidation',()=>{
  for(const [i,kind] of banditLoot.entries()){
    const s=start(),prize=grant(s,id,kind),d=items[kind],uid=d.stat==='magic'?3:1;
    const unit='unit-'+uid,gold=s.kingdoms[id].stockpiles.gold,price=[60,80,100][i];
    const income=x=>forecastCity(x,x.cities[home]).yieldSummary;
    assert.equal(send(s,'BuyItem',{kind}).ok,false);
    const a=equip(s,kind,u(uid));
    assert.equal(itemBonus(a,a.units[unit],d.stat),d.amount);
    assert.deepEqual(income(a),income(s));
    assert.equal(send(a,'SellItem',{pieceId:prize.id}).ok,false);
    const b=equip(a,kind,f());
    assert.equal(itemBonus(b,b.units[unit],d.stat),0);
    for(const [key,value] of Object.entries(d.output))assert.equal(income(b)[key],income(s)[key]+value);
    assert.equal(send(b,'SellItem',{pieceId:prize.id}).ok,false);
    const c=reload(equip(b,kind,vault));
    assert.deepEqual(income(c),income(s));
    assert.equal(salePrice(piece(c,kind)),price);
    assert.equal(c.kingdoms[id].stockpiles.gold,gold);
    const sold=play(c,'SellItem',{pieceId:prize.id});
    assert.equal(sold.kingdoms[id].stockpiles.gold,gold+price);
    assert.equal(sold.inventory.pieces[prize.id],undefined);
    assert.equal(sold.eventLog.at(-1).type,'ItemSold');
    assert.equal(sold.eventLog.at(-1).gold,price);
    assert.deepEqual(reload(sold),sold);
    assert.equal(send(sold,'SellItem',{pieceId:prize.id}).ok,false);
  }
});

test('only the chosen copy is sold, worn goods depreciate and unique or borrowed items cannot be sold',()=>{
  const s=start(),a=grant(s,id,'jade'),b=grant(s,id,'jade'),unique=grant(s,id,'dagger');
  const arrows=piece(s,'arrows');arrows.remaining=1;
  for(const payload of [{pieceId:unique.id},{pieceId:'constructor'},{pieceId:a.id,gold:999},{pieceId:piece(s,'sword','kingdom-2').id}]){
    const r=send(s,'SellItem',payload);
    assert.equal(r.ok,false);assert.equal(r.state,s);assert.deepEqual(r.events,[]);
  }
  const t=play(s,'SellItem',{pieceId:b.id});
  assert.deepEqual(piece(t,'jade'),a);
  assert.equal(salePrice(arrows),2);
  const end=play(t,'SellItem',{pieceId:arrows.id});
  assert.equal(end.kingdoms[id].stockpiles.gold,s.kingdoms[id].stockpiles.gold+82);
  assert.equal(salePrice(piece(s,'sword')),12);
  assert.equal(salePrice(unique),0);
  delete end.inventory;
  assert.throws(()=>reload(end),/inventory/);
});

test('a carried salve heals only its holder in the field, caps HP and consumes exactly once',()=>{
  const s=play(start(),'BuyItem',{kind:'salve'}),pieceId=piece(s,'salve').id;
  assert.equal(send(s,'UseItem',{pieceId}).ok,false);
  refused(s,'salve',f());
  const a=equip(s,'salve',u(1));
  assert.equal(send(a,'UseItem',{pieceId}).ok,false);
  const b=play(a,'MoveParty',{partyId:team,path:[abroad]});
  b.units['unit-2'].hp=b.units['unit-2'].currentHp=90;
  const c=equip(b,'salve',u(2));
  refused(c,'salve',vault);
  assert.equal(atSlot(c,u(2)).id,pieceId);
  assert.equal(previewUse(c,id,piece(c,'salve')).recovered,10);
  for(const p of [{pieceId,unitId:'unit-1'},{pieceId,amount:1000},{pieceId:piece(c,'sword').id}])
    assert.equal(send(c,'UseItem',p).ok,false);
  const d=play(c,'UseItem',{pieceId});
  assert.equal(d.units['unit-2'].hp,100);
  assert.equal(d.units['unit-2'].currentHp,100);
  assert.equal(c.units['unit-2'].hp,90);
  assert.deepEqual(d.parties,c.parties);
  assert.equal(d.eventLog.at(-1).recovered,10);
  assert.equal(atSlot(d,u(2)),undefined);
  assert.equal(send(d,'UseItem',{pieceId}).ok,false);
  assert.deepEqual(reload(d),d);
});

test('morale recovery targets the current party and rejects full morale, rest and stranded or returning squads',()=>{
  const s=equip(play(start(),'BuyItem',{kind:'horn'}),'horn',u(1));
  const pieceId=piece(s,'horn').id;
  assert.equal(send(s,'UseItem',{pieceId}).ok,false);
  s.parties[team].morale=70;
  const a=play(s,'UseItem',{pieceId});
  assert.equal(a.parties[team].morale,85);
  assert.equal(a.eventLog.at(-1).stat,'morale');
  assert.deepEqual(reload(a),a);
  s.parties[team].restOrder={turn:1};
  assert.equal(send(s,'UseItem',{pieceId}).ok,false);
  delete s.parties[team].restOrder;
  s.parties[team].deployment='returning';
  assert.equal(send(s,'UseItem',{pieceId}).ok,false);
  s.parties[team].deployment='dungeon';
  const run={encounter:{kind:'stranded'}};
  s.chronicle.dungeon={version:2,runs:{[team]:run}};
  assert.equal(send(s,'UseItem',{pieceId}).ok,false);
  run.encounter=null;
  assert.equal(previewUse(s,id,piece(s,'horn')).allowed,true);
});

test('catalog keeps a permanent ranged option, seven categories and the same unique set',()=>{
  const defs=Object.values(items);
  assert.equal(defs.length,34);
  assert.equal(defs.filter(d=>d.unique).length,19);
  assert.equal(new Set(defs.map(category)).size,7);
  assert.ok(defs.every(d=>category(d)&&(d.unique||d.price||d.sale)));
  const s=play(start(),'BuyItem',{kind:'shortbow'});
  const a=equip(s,'shortbow',u(1));
  assert.equal(itemBonus(a,a.units['unit-1'],'ranged'),0);
  const b=equip(a,'shortbow',u(3));
  assert.equal(itemBonus(b,b.units['unit-3'],'ranged'),4);
  assert.equal(piece(b,'shortbow').remaining,undefined);
});

test('an AI short of cash can sell its own treasure once, and otherwise prefers effective placement',()=>{
  const s=start(),prize=grant(s,id,'amber');
  const normal=itemOrder(s,'normal');
  assert.equal(normal.type,'PlaceItem');
  s.kingdoms[id].stockpiles.gold=10;
  const sale=itemOrder(s,'poor');
  assert.equal(sale.type,'SellItem');
  assert.deepEqual(sale.payload,{pieceId:prize.id});
  const a=RuleSystem.execute(s,sale).state;
  assert.equal(a.kingdoms[id].stockpiles.gold,70);
  assert.equal(itemOrder(a,'repeat'),undefined);
});
