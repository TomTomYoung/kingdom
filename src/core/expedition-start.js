import { command } from './commands.js';
import { RuleSystem } from './rule-system.js';
import { ruin } from './chronicle.js';
import { planMarch } from '../systems/movement-system.js';

// Optional playable opening for ?mode=chronicle&expedition=1. The caller
// supplies the normal seed-117 game after StartTurn. No free units or funds.
export function prepareExpedition(initial, parallel=false) {
  let state=initial;
  const cityId='city-1', partyId='party-1', owner=state.activePlayerId;
  function perform(type,payload) {
    const order=command(type,owner,state.currentTurn,payload,'opening-'+state.commandLog.length);
    const result=RuleSystem.execute(state,order);
    if (!result.ok) throw new Error(type+' '+result.reason);
    state=result.state;
  }
  const advance=()=>perform('AdvanceChronicle',{skipPending:true});
  perform('Study',{track:'C',goal:'狩猟団'});
  advance();
  perform('StartDistrict',{cityId,itemId:'冒険者街',tileKey:'1,0,-1'});
  advance();
  perform('PurchaseCityItem',{cityId,itemId:'冒険者ギルド',currency:'gold'});
  perform('SetCityProduction',{cityId,itemId:'洞窟案内人',queue:[]});
  advance();
  const guide=Object.values(state.units).find(u=>u.typeId==='洞窟案内人');
  perform('ReinforceParty',{partyId,unitIds:[guide.id]});
  perform('AdvanceChronicle',{skipPending:true,turns:1});
  perform('MoveParty',{partyId,path:planMarch(state,state.parties[partyId],ruin).prefix});
  perform('Expedition',{action:'survey',partyId});
  perform('Expedition',{action:'enter',partyId,target:1});
  if(parallel){
    // Use the same production prices and movement checks as a normal game.
    const first=state.nextIds.unit;
    for(const itemId of ['warrior','洞窟案内人'])
      perform('PurchaseCityItem',{cityId,itemId,currency:'gold'});
    const second='party-'+state.nextIds.party;
    perform('CreateParty',{unitIds:['unit-'+first,'unit-'+(first+1)],location:state.cities[cityId].centerHex});
    perform('MoveParty',{partyId:second,path:planMarch(state,state.parties[second],ruin).prefix});
    perform('Expedition',{action:'enter',partyId:second,target:1});
    perform('AdvanceChronicle',{skipPending:true,turns:1});
  }
  return state;
}
