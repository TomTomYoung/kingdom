import {createChronicleGameState} from '../../src/core/scenarios.js';
import {enableTurnFlow} from '../../src/core/turn-tasks.js';
import {RuleSystem} from '../../src/core/rule-system.js';
import {expeditionPayload} from '../../src/systems/sorties.js';
import {command} from '../../src/core/commands.js';
import {ruin} from '../../src/core/chronicle.js';
import {floorRooms} from '../../src/systems/expedition-data.js';
import {restoreGameState,serializeGameState} from '../../src/core/game-state.js';
import {packChronicle} from '../../src/core/chronicle-save.js';
import assert from 'node:assert/strict';
// Long-form progression check. Use ordinary commands, including all travel,
// healing and training orders. Do not grant anything to the starting realm.
let s=enableTurnFlow(createChronicleGameState(117));
const cityId='city-1',partyId='party-1',bank=()=>s.kingdoms['kingdom-1'],party=()=>s.parties[partyId],run=()=>s.chronicle.dungeon?.runs[partyId];
function go(type,payload={}) {
 const r=RuleSystem.execute(s,command(type,'kingdom-1',s.currentTurn,payload,'natural-'+s.commandLog.length));
 if(!r.ok)throw Error(type+' '+JSON.stringify(payload)+' '+r.reason);
 s=r.state;
}
const act=(action,target)=>{
 if(run()&&(party().activationState==='ended'||(action!=='attack'&&!party().movementRemaining)))next();
 go('Expedition',expeditionPayload(s,partyId,action,target));
};
const buy=itemId=>go('PurchaseCityItem',{cityId,itemId,currency:'gold'});
const next=()=>go('AdvanceChronicle',{skipPending:true,turns:1});
const advance=()=>go('AdvanceChronicle',{skipPending:true});
const team=()=>party().unitIds.map(id=>s.units[id]);
go('StartTurn');
go('Study',{track:'C',goal:'狩猟団'});advance();
go('StartDistrict',{cityId,itemId:'冒険者街',tileKey:'1,0,-1'});advance();
buy('冒険者ギルド');go('SetCityProduction',{cityId,itemId:'洞窟案内人',queue:[]});advance();
go('ReinforceParty',{partyId,unitIds:['unit-3']});next();
go('MoveParty',{partyId,path:['1,-1,0',ruin]});act('survey');act('enter',1);
function clear(floor){
 const map=floorRooms(floor);
 for(const i of [map.indexOf('cache'),4,map.indexOf('relic'),7]){
   act('explore',i);
   while(run().encounter) {
     assert.notEqual(run().encounter.kind,'stranded');
     act('attack');
   }
 }
 act('return');next();
 assert.equal(s.chronicle.dungeon.cleared,floor);
 assert.equal(s.chronicle.dungeon.relics.length,floor);
 console.log('T'+s.currentTurn,'B'+floor,'remaining HP',team().map(u=>u.hp).join('/'),'relics',s.chronicle.dungeon.relics.length);
}
clear(1);
go('Study',{track:'plan',goal:'真名の狩人'});
for(let i=0;Object.values(s.chronicle.goals).some(Boolean)&&i<250;i++) advance();
console.log('T'+s.currentTurn,'studies',s.chronicle.completed.length,'goals',JSON.stringify(s.chronicle.goals),'gold',bank().stockpiles.gold);
assert.ok(s.chronicle.completed.includes('真名叙事詩')&&s.chronicle.completed.includes('魂の錬成'));
go('MoveParty',{partyId,path:['1,-1,0']});next();go('MoveParty',{partyId,path:['0,0,0']});next();
buy('真名の狩人');buy('真名の狩人');go('ReinforceParty',{partyId,unitIds:['unit-4','unit-5']});next();
go('MoveParty',{partyId,path:['1,-1,0',ruin]});
for(let i=2;i<=10;i++){
 act('enter',i);clear(i);
 for(let n=0; n<6 && team().some(u=>u.hp<u.maxHp); n++) { go('RestParty',{partyId});next(); }
 assert.ok(team().every(u=>u.hp===u.maxHp));
}
const json=serializeGameState(packChronicle(s));
assert.deepEqual(restoreGameState(json),s);
console.log('PASS all floors, T'+s.currentTurn,s.commandLog.length+' commands, '+json.length+' chars, complete save roundtrip');
