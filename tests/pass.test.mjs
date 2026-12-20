import test from 'node:test';
import assert from 'node:assert/strict';
import { createPass, pathTo, levels, hp, troops, known, contested, sites } from '../src/campaign/pass-world.js';
import { resolvePass, packPass, restorePass, opening, canOperate, enemyPlan } from '../src/campaign/pass.js';
import { seals, ship } from '../src/campaign/pass-economy.js';
import { hitSite } from '../src/ui/pass-map.js';

const wait=(s,n)=>{while(n-->0&&!s.result)s=resolvePass(s);return s;};
const play=(s,orders)=>resolvePass(s,{orders});
test('the two routes are shared and hit targets follow the drawn map',()=>{
  const s=opening();
  for (const [key,[x,y]] of Object.entries(sites))assert.equal(hitSite(x,y),key);
  assert.equal(s.turn,16);
  assert.equal(s.parties.a.location,'sluice');
  assert.equal(s.cleared,2);
  assert.deepEqual(s.relics.map(r=>r.name),['星刻の骨笛','潮読みの盃']);
  for(const side of ['dusk','dawn']){
    assert.equal(pathTo(s,side,'dawn','mine').length,6);
    const open=play(s,{a:'operate'});
    assert.deepEqual(pathTo(open,side,'dawn','mine'),['gate','mine']);
    assert.deepEqual(pathTo(open,side,'mine','dawn'),['gate','dawn']);
  }
});
test('forecast is pure and gate orders change marching before the first step',()=>{
  const s=opening(), before=structuredClone(s), plan={orders:{a:'operate',c:'mine',d:'mine'}};
  const future=resolvePass(s,plan);
  assert.deepEqual(s,before);
  assert.deepEqual(resolvePass(s,plan),future);
  assert.equal(future.parties.c.location,'gate');
  assert.equal(future.parties.d.location,'gate');
  assert.equal(play(s,{c:'mine'}).parties.c.location,'pine');
  assert.equal(future.parties.a.location,'sluice');
  assert.equal(seals(s,'dawn'),3);
});
test('the enemy changes route, permanent flooding still works after losing the gate',()=>{
  const s=opening(), open=play(s,{a:'operate'});
  const breached=wait(open,1);
  assert.ok(troops(breached,'gate','dusk').length);
  assert.equal(canOperate(breached,breached.parties.a),false);
  assert.throws(()=>play(breached,{a:'operate'}));
  const broken=resolvePass(breached,{shatter:true});
  assert.ok(broken.broken&&!broken.open);
  assert.equal(pathTo(broken,'dawn','mine','dawn').length,6);
  assert.throws(()=>play(broken,{a:'operate'}));
  assert.throws(()=>resolvePass(broken,{shatter:true}));
  const closed=wait(s,2);
  assert.equal(troops(closed,'gate','dusk').length,0);
});
test('a garrison can close the gate before an eastbound crossing',()=>{
  const s=play(opening(),{a:'operate'});
  assert.ok(canOperate(s,s.parties.a));
  const closed=play(s,{a:'operate'});
  assert.equal(closed.open,false);
  assert.equal(troops(closed,'gate','dusk').length,0);
});
test('first expedition needs hunting and cannot skip either guardian',()=>{
  const s=createPass();
  assert.throws(()=>play(s,{a:'cave'}));
  const culture=wait(resolvePass(s,{policy:'culture'}),2);
  assert.ok(known(culture,'dawn','狩猟団'));
  assert.ok(!known(wait(s,3),'dawn','狩猟団'));
  assert.throws(()=>play(culture,{a:'pool'}));
  assert.throws(()=>play(culture,{a:'gate'}));
  const deep=wait(play(culture,{a:'altar',b:'altar'}),1);
  assert.equal(deep.cleared,1);
  assert.equal(troops(deep,'altar').length,2);
  assert.equal(deep.relics.length,1);
  assert.equal(deep.parties.x.location,'farm');
  assert.throws(()=>play(deep,{a:'sluice'}));
  assert.throws(()=>play(deep,{a:'operate'}));
});
test('physical convoys stall, reroute when opened and are lost on interception',()=>{
  const s=opening(),log=()=>{};
  s.wagons=[{owner:'dawn',at:'post',start:3}];
  for(const p of Object.values(s.parties))if(p.ownerId==='dusk')p.location='dusk';
  const count=s.realms.dawn.delivered;
  ship(s,log);
  assert.equal(s.wagons[0].at,'post');
  s.open=true;s.cities.mine.ownerId='dawn';
  ship(s,log);assert.equal(s.wagons[0].at,'mine');
  ship(s,log);assert.equal(s.wagons[0].at,'gate');
  const cut=structuredClone(s);cut.parties.x.location='gate';
  ship(cut,log);assert.equal(cut.wagons.length,0);
  assert.equal(cut.realms.dawn.delivered,count);
  ship(s,log);assert.equal(s.realms.dawn.delivered,count+1);
});
test('invalid orders, duplicate spending and untrusted saves cannot change play',()=>{
  const s=createPass();
  for(const plan of [{orders:{x:'dawn'}},{project:'__proto__'},{goals:{T:'常備軍制'}},
    {orders:{a:'__proto__'}},{orders:{a:'operate'}},{edict:'academy'},{hire:true},{shatter:true},{score:999}])
    assert.throws(()=>resolvePass(s,plan));
  const issued=resolvePass(wait(s,3),{edict:'treasury',hire:true});
  assert.equal(seals(issued,'dawn'),0);
  assert.throws(()=>resolvePass(issued,{edict:'treasury'}));
  assert.throws(()=>restorePass('invalid'));
  assert.throws(()=>restorePass(JSON.stringify({version:1,level:'regent',seed:117,rounds:Array(31).fill({})})));
  const altered=JSON.parse(packPass(issued));altered.score=900;altered.open=true;
  assert.deepEqual(restorePass(JSON.stringify(altered)),issued);
});
test('the enemy can use the bridge to flank a reinforced mine',()=>{
  const s=wait(play(createPass(),{b:'mine'}),7);
  assert.equal(troops(s,'mine','dawn').length,2);
  assert.equal(enemyPlan(s).orders.z,'tower');
  assert.ok(pathTo(s,'dusk','ford','tower').includes('bridge'));
});
test('inactivity loses the 30-round score contest and decisions lock at the end',()=>{
  const s=wait(createPass(),30);
  assert.equal(s.turn,30);assert.equal(s.result.winner,'dusk');
  assert.equal(s.history.length,30);
  assert.throws(()=>resolvePass(s));
  assert.deepEqual(restorePass(packPass(s)),s);
});
test('capital loss precedes repair; both capitals can fall on the same round',()=>{
  const s=createPass();
  for(const p of Object.values(s.parties))p.location=p.ownerId==='dawn'?'dusk':'dawn';
  s.turn=12;s.realms.dusk.wall=1;s.realms.dusk.work=15;
  const win=resolvePass(s);assert.equal(win.result.winner,'dawn');
  s.realms.dawn.wall=1;
  assert.equal(resolvePass(s).result.winner,null);
});
test('normal commands can win with an expedition and a relief column',()=>{
  let s=createPass();
  while(!s.result){
    const t=s.turn,plan={orders:{}};
    if(t===1)Object.assign(plan,{policy:'culture',project:'company'});
    if(t===4)Object.assign(plan,{policy:'balanced',edict:'treasury',hire:true});
    if(t===5)plan.hire=true;
    const army=Object.values(s.parties).filter(p=>p.ownerId==='dawn'&&p.location);
    if(!plan.hire&&seals(s,'dawn')&&army.some(p=>hp(s,p)<55))plan.edict='relief';
    if(s.realms.dawn.iron&&!s.cities.dawn.buildings.includes('forge'))plan.project='forge';
    for(const p of army){
      if(contested(s,p.location))continue;
      if(p.id==='a'){
        if(!known(s,'dawn','狩猟団'))continue;
        if(s.cleared<2){plan.orders.a=s.cleared?'pool':'altar';continue;}
        if(!s.open){plan.orders.a=canOperate(s,p)?'operate':'sluice';continue;}
      }
      plan.orders[p.id]=p.id==='b'&&s.cities.tower.ownerId!=='dawn'?'tower':'mine';
    }
    s=resolvePass(s,plan);
  }
  assert.equal(s.result.winner,'dawn');
  assert.ok(s.open&&s.cleared===2&&s.realms.dawn.reinforced);
  assert.deepEqual(restorePass(packPass(s)),s);
});
test('all levels replay in full and keep locations and health consistent',()=>{
  for(const level of Object.keys(levels))for(const seed of [1,2,117,999999]){
    let s=createPass(level,seed);
    s=resolvePass(s,{orders:{a:'tower',b:'mine'},project:'company'});
    while(!s.result){
      for(const p of Object.values(s.parties)){
        assert.equal(s.units[p.id].location,p.location);
        assert.equal(hp(s,p)>0,!!p.location);
      }
      s=resolvePass(s);
    }
    assert.deepEqual(restorePass(packPass(s)),s);
  }
});

test('turn 16 can be won by delaying drainage until turn 22, all orders replay',()=>{
  let s=opening();
  const plans={
    16:{orders:{c:'tower',d:'tower'},edict:'relief',project:'forge',hire:true},
    17:{orders:{b:'tower',c:'tower',d:'tower'},project:'forge'},
    18:{orders:{b:'mine',c:'mine',d:'mine'}},
    19:{orders:{b:'mine'},edict:'relief'},
    21:{orders:{b:'mine',c:'mine',d:'mine'},edict:'relief'},
    22:{orders:{a:'operate'},edict:'relief'},
    23:{orders:{a:'mine'}},24:{orders:{a:'mine'}},
    25:{orders:{a:'mine'},edict:'relief'},
    27:{orders:{c:'mine'}},28:{orders:{c:'mine',d:'mine'}},
    29:{orders:{d:'mine'},edict:'relief'},30:{orders:{d:'mine'}}
  };
  while(!s.result)s=resolvePass(s,plans[s.turn]);
  assert.equal(s.result.winner,'dawn');
  assert.deepEqual(s.history.at(-1).scores,[34,30]);
  assert.deepEqual(restorePass(packPass(s)),s);
  const exposed=wait(play(opening(),{a:'operate'}),14);
  assert.equal(exposed.result.winner,'dusk');
  assert.equal(exposed.result.reason,'首都陥落');
});
