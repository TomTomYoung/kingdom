import test from 'node:test';
import assert from 'node:assert/strict';
import { createKingdomGame } from '../src/core/continent.js';
import { enableTurnFlow, pendingTurnTasks } from '../src/core/turn-tasks.js';
import { enableLand } from '../src/systems/land-system.js';
import { restoreGameState, serializeGameState } from '../src/core/game-state.js';
import { HumanController } from '../src/core/human-controller.js';
import { RuleSystem } from '../src/core/rule-system.js';
import { fortification, recoveryRate } from '../src/systems/party-stance.js';
import { partyCombatStrength, previewPartyAttack } from '../src/systems/combat-system.js';
import { focusDuration, focusProgress } from '../src/ui/map-camera.js';
import { getReachablePartyPaths } from '../src/systems/movement-system.js';
import { chart } from '../src/systems/exploration.js';

const human = new HumanController('kingdom-1'), p = 'party-1';
const pending = s => pendingTurnTasks(s).some(t => t.entityId === p);
const order = (s, mode) => human.setPartyStance(s,p,mode);
const exec = (s,c) => {
  const r = RuleSystem.execute(s,c);
  assert.ok(r.ok,r.reason);
  return r.state;
};
const reject = (s,c) => {
  const snapshot = serializeGameState(s);
  const r = RuleSystem.execute(s,c);
  assert.equal(r.ok,false);
  assert.equal(r.state,s);
  assert.equal(serializeGameState(s),snapshot);
};
function ready() {
  const s = enableTurnFlow(enableLand(createKingdomGame(117)));
  return exec(s,human.startTurn(s));
}
function round(s) {
  const turn = s.currentTurn;
  for (let i=0; i<s.turnOrder.length && s.currentTurn === turn; i++) {
    const c = new HumanController(s.activePlayerId);
    for (const task of pendingTurnTasks(s)) s = exec(s,c.skipTurnAction(s,task.id));
    s = exec(s,c.endTurn(s));
  }
  assert.equal(s.currentTurn,turn+1);
  return s;
}
function wound(s,index,missing) {
  const u = s.units[s.parties[p].unitIds[index]];
  u.currentHp = u.hp = u.maxHp - missing;
  return u.id;
}

test('wait lasts one round, does not heal or buff, and waking restores only unspent movement', () => {
  let s=ready();
  const id=wound(s,0,20), hp=s.units[id].hp;
  s=exec(s,human.moveParty(s,p,['-11,1,10']));
  assert.equal(s.parties[p].movementRemaining,1);
  s=exec(s,order(s,'wait'));
  assert.equal(pending(s),false);
  assert.equal(fortification(s,s.parties[p]),0);
  assert.equal(getReachablePartyPaths(s,s.parties[p]).size,0);
  reject(s,order(s,'fortify'));
  reject(s,human.moveParty(s,p,['-11,2,9']));
  s=exec(s,order(s,'wake'));
  assert.equal(s.parties[p].movementRemaining,1);
  assert.ok(pending(s));
  s=round(exec(s,order(s,'wait')));
  assert.equal(s.units[id].hp,hp);
  assert.equal(s.parties[p].stance,undefined);
  assert.equal(s.parties[p].movementRemaining,2);
  assert.ok(pending(s));
});

test('fortification affects real attacks, stays after a full heal, and never stacks on toggle', () => {
  let s=ready();
  const id=wound(s,0,1), defender=s.parties[p];
  const strength = (state,kind) => partyCombatStrength(state,state.parties[p],kind);
  const base=strength(s,'defense'), melee=strength(s,'melee');
  const enemy=s.parties['party-2'];
  enemy.location='-9,0,9';
  for(const uid of enemy.unitIds)s.units[uid].location=enemy.location;
  for(const owner of s.turnOrder) chart(s,owner);
  const preview = state => previewPartyAttack({...state,activePlayerId:enemy.ownerId},enemy.id,p,'melee');
  const free=preview(s);
  assert.ok(free.ok);
  s=exec(s,order(s,'fortify'));
  assert.equal(defender.stance,undefined);
  assert.equal(strength(s,'defense'),base+3);
  assert.equal(strength(s,'melee'),melee);
  assert.notDeepEqual(preview(s).damage,free.damage);
  reject(s,human.attackParty(s,p,enemy.id));
  s=round(s);
  assert.equal(s.units[id].currentHp,s.units[id].maxHp);
  assert.equal(strength(s,'defense'),base+6);
  assert.equal(pending(s),false);
  s=round(restoreGameState(serializeGameState(s)));
  assert.equal(strength(s,'defense'),base+6);
  s=exec(s,order(s,'wake'));
  assert.equal(strength(s,'defense'),base);
  assert.equal(s.parties[p].movementRemaining,s.parties[p].movementMaximum);
  assert.equal(strength(exec(s,order(s,'fortify')),'defense'),base+3);
});

test('heal stance waits for the last survivor, skips casualties, and survives saves and round handoffs', () => {
  let s=ready();
  reject(s,order(s,'heal'));
  const rate=recoveryRate(s,s.parties[p]);
  const first=wound(s,0,2), second=wound(s,1,rate+1);
  const dead=s.units[s.parties[p].unitIds[4]];
  dead.currentHp=dead.hp=0; dead.status=dead.scaleClass==='individual'?'downed':'shattered';
  s=exec(s,order(s,'heal'));
  assert.equal(pending(s),false);
  s=round(restoreGameState(serializeGameState(s)));
  assert.equal(s.units[first].hp,s.units[first].maxHp);
  assert.equal(s.units[second].currentHp,s.units[second].maxHp-1);
  assert.equal(s.parties[p].stance.mode,'heal');
  s=round(restoreGameState(serializeGameState(s)));
  assert.equal(s.units[dead.id].hp,0);
  assert.equal(s.units[second].hp,s.units[second].maxHp);
  assert.equal(s.parties[p].stance,undefined);
  assert.ok(pending(s));
  assert.equal(s.eventLog.filter(e=>e.type==='PartyStanceEnded' && e.reason==='healed').length,1);
});

test('recovery requires a stationary turn and reflects ownership at settlement', () => {
  let s=ready();
  const id=wound(s,0,45), hp=s.units[id].hp;
  s=exec(s,human.moveParty(s,p,['-11,1,10']));
  s=round(exec(s,order(s,'heal')));
  assert.equal(s.units[id].hp,hp);
  const party=s.parties[p];
  const rate=recoveryRate(s,party);
  s=round(s);
  assert.equal(s.units[id].hp,hp+rate);
  assert.equal(recoveryRate(s,{...party,location:s.cities['city-1'].centerHex}),20);
  assert.equal(recoveryRate(s,{...party,location:s.cities['city-2'].centerHex}),5);
  const neutral=Object.values(s.world.tiles).find(t=>t.land && !t.ownerId);
  assert.equal(recoveryRate(s,{...party,location:neutral.key}),10);
  assert.equal(rate,15);
});

test('invalid orders and impossible stance saves are rejected; solo units can hold and wake', () => {
  let s=ready();
  for(const value of ['wake','heal','none','__proto__']) reject(s,order(s,value));
  reject(s,human.setPartyStance(s,'party-2','fortify'));
  reject(s,{...order(s,'wait'),payload:{partyId:p,mode:'wait',bonus:9}});
  s=exec(s,human.purchaseItem(s,'city-1','warrior'));
  const solo=Object.values(s.parties).find(q=>q.ownerId===human.playerId && q.unitIds.length===1);
  s=exec(s,human.setPartyStance(s,solo.id,'fortify'));
  assert.equal(s.parties[solo.id].stance.mode,'fortify');
  assert.ok(pending(s));
  for (const patch of [{mode:'wake'},{mode:'heal'},{since:2},{move:55},{attacks:9}]) {
    const invalid=structuredClone(s);
    Object.assign(invalid.parties[solo.id].stance,patch);
    assert.throws(()=>restoreGameState(serializeGameState(invalid)),/stance/);
  }
  s=exec(s,human.setPartyStance(s,solo.id,'wake'));
  assert.equal(s.parties[solo.id].activationState,'ready');
});

test('focus eases in and out with bounded distance-based duration', () => {
  assert.ok(focusDuration(60)>450);
  assert.ok(focusDuration(60)<focusDuration(600));
  assert.equal(focusDuration(10000),1000);
  assert.equal(focusProgress(-20,500),0);
  assert.ok(focusProgress(100,500)<0.2);
  assert.equal(focusProgress(250,500),0.5);
  assert.ok(focusProgress(400,500)>0.8);
  assert.equal(focusProgress(520,500),1);
});
