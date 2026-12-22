import { setPartyStance, reconcileStance } from '../systems/party-stance.js';
import { setPace } from '../systems/field-movement.js';
import { manageItem, reconcileItems } from '../systems/items.js';
import { actOnFaith } from '../systems/faith.js';
import { chooseGift, visitHuts, chart, survey } from '../systems/exploration.js';
import { vesselOf } from '../core/naval-data.js';
import { maritimeOrder } from '../systems/maritime.js';
import { nationView, developmentOf } from './chronicle.js';
import { performRealmAction } from '../systems/realm-actions.js';
import { recordDeaths } from '../systems/realm-effects.js';
import { discover, negotiate, commission } from '../systems/realms.js';
import { resolveAssault } from '../systems/frontier-combat.js';
import { frontierEntryError } from '../systems/frontier.js';
import { setCityDevelopment } from '../systems/city-development.js';
import { setWorkPriority } from '../systems/land-system.js';
import { resolveSortie, runs } from '../systems/sorties.js';
import { delegated, reportEvent, resolveDelegates, stopReason } from '../systems/expedition-orders.js';
import { itemsFor, isChronicle, competingMajors, chooseStudy, startDistrict, releaseSites } from './chronicle.js';
import { changePolicy } from '../systems/council.js';
import { isCrown, issueEdict, settleCrown } from '../systems/crown.js';
import { pendingTurnTasks, resolveTurnTask, resetTurnTasks, reopenActedTasks } from './turn-tasks.js';
import { resolveAbility } from '../systems/ability-system.js';
import { resolveSelectResearch, itemResearchError } from '../systems/research-system.js';
import { resolveCityBombardment } from '../systems/city-bombardment.js';
import { resolvePartyRest, resolveRemoveCasualties, cancelPartyRest, partyCareSafetyError } from '../systems/party-care.js';
import { hasCityDefense, cityEntryError } from '../models/city-defense.js';
import { resolveCityAttack } from '../systems/city-siege.js';
import { commandDraft } from '../world/snapshot.js';
import { COMMAND_TYPES } from './commands.js';
import { processTurnStart, processTurnEnd } from './turn-engine.js';
import { completeItem, validateProductionSelection } from '../systems/production-system.js';
import { getTerritoryCandidates, tilePurchaseCost } from '../systems/territory-system.js';
import { claimTileForCity } from '../systems/city-territory.js';
import { updateDerivedCapabilities } from '../models/kingdom.js';
import { createParty, validateFormation, isActiveUnit, hasActiveUnits, occupiesMapTile } from '../models/party.js';
import { validateCommand } from './command-validation.js';
import { validatePartyPath } from '../systems/movement-system.js';
import { validateGuardOrder } from '../systems/damage-grid.js';
import { resolvePartyAttack } from '../systems/combat-system.js';
import { resolveScenario, nextPlayerIndex } from '../systems/scenario-system.js';
import { startMuster, cancelMuster, retryDeployment } from '../systems/deployment.js';
import { resolveRally, resolveDisband, resolveReinforceParty, resolveMergeParties, resolveSplitParty } from '../systems/party-reorganization.js';
import { resolveCaptureCity } from '../systems/city-capture.js';
import { resolveFoundCity } from '../systems/founding-system.js';

const fail = (reason) => ({ ok: false, reason });
function context(state, command) {
  const malformed = validateCommand(state, command); if (malformed) return fail(malformed);
  if (state.commandLog.some((entry) => entry.commandId === command.commandId)) return fail('処理済みのCommandです');
  if (!state.kingdoms[command.playerId]) return fail('不明なプレイヤーです');
  if (state.activePlayerId !== command.playerId) return fail('現在の手番ではありません');
  if (command.turn !== state.currentTurn) return fail('ターンが一致しません');
  return null;
}
function cityFor(state, command) {
  const city = Object.hasOwn(state.cities, command.payload.cityId) && state.cities[command.payload.cityId];
  return city?.ownerId === command.playerId ? city : null;
}

function finishRound(state,events,turn){
  const start=events.length;
  if(!state.unified && state.chronicle?.dungeon?.version===2)resolveDelegates(state,events);
  for(let i=start;i<events.length;i++)events[i].turn=turn;
  state.phase='TURN_END';state.currentTurn++;
  processTurnEnd(state,events,turn);
  processTurnStart(state,events);
}

// Advance only after a surviving melee victory. Reuse all normal entry
// checks (including city walls, occupied camps, rivers and forbidden land).
function advanceAfterCombat(state,p,key,events) {
  if (!state.unified?.orders || p.status!=='active') return;
  const probe={...p,activationState:'ready',movementRemaining:p.movementMaximum};
  if (!validatePartyPath(state,probe,[key]).ok) return;
  discover(state,p.ownerId,[key],events);
  p.location=key; p.hasMoved=true;
  for (const id of p.unitIds) state.units[id].location=key;
  visitHuts(state,p,[key],events);
  events.push({type:'PartyMoved',partyId:p.id,path:[key],cost:0,movementRemaining:0,advance:true});
}

export class RuleSystem {
  static execute(original, command, {legacyTraining=false}={}) {
    const invalid = context(original, command); if (invalid) return { ...invalid, state: original, events: [] };
    const state = commandDraft(original); const events = [];
    // The exact command boundary keeps pre-upgrade dungeon histories replayable.
    if (state.unified?.origin && !legacyTraining) state.unified.origin.deploymentOffset ??= state.commandLog.length;
    const reject = (reason) => ({ ok: false, reason, state: original, events: [] });
    const city = command.payload?.cityId ? cityFor(state, command) : null;
    if (command.payload?.cityId && !city && ![COMMAND_TYPES.CAPTURE_CITY, COMMAND_TYPES.ATTACK_CITY].includes(command.type)) return reject('この都市を操作できません');

    if (command.type !== COMMAND_TYPES.EXPEDITION && (state.unified || state.chronicle?.dungeon?.version===2)) {
      const p=command.payload;
      const parties=[p.partyId,p.attackerPartyId,p.defenderPartyId,p.sourcePartyId,p.targetPartyId];
      const units=[p.casterUnitId,p.targetUnitId,p.guardUnitId,p.settlerUnitId,...(Array.isArray(p.unitIds)?p.unitIds:[])];
      if ([...parties,...units.map(id=>state.units[id]?.partyId)].some(id=>state.parties[id]?.deployment))
        return reject('遠征中と復帰待ちの部隊には迷宮から指示してください');
    }
    if (state.exploration?.pending && command.type!=='ChooseGift') return reject('探索で小屋の報酬を選んでください');
    if (city?.production.muster && [COMMAND_TYPES.SET_CITY_PRODUCTION,COMMAND_TYPES.START_DISTRICT].includes(command.type))
      return reject('部隊生産を完了するか、打ち切ってから生産を変更してください');
    if (command.type===COMMAND_TYPES.START_MUSTER || command.type===COMMAND_TYPES.CANCEL_MUSTER) {
      const error=command.type===COMMAND_TYPES.START_MUSTER
        ? startMuster(state,city,command.payload.types,events) : cancelMuster(state,city,events);
      if (error) return reject(error);
    } else if (command.type===COMMAND_TYPES.RALLY_UNITS || command.type===COMMAND_TYPES.DISBAND_PARTY) {
      const {partyId,unitIds}=command.payload;
      const result=command.type===COMMAND_TYPES.RALLY_UNITS
        ? resolveRally(state,command.playerId,partyId,unitIds,events) : resolveDisband(state,command.playerId,partyId,events);
      if (!result.ok) return reject(result.reason);
    } else if([COMMAND_TYPES.PLACE_ITEM,COMMAND_TYPES.BUY_ITEM,COMMAND_TYPES.SELL_ITEM,COMMAND_TYPES.USE_ITEM].includes(command.type)){
      const error=manageItem(state,command,events);
      if(error)return reject(error);
    } else if ([COMMAND_TYPES.FOUND_FAITH,COMMAND_TYPES.PATRON_FAITH,COMMAND_TYPES.SPREAD_FAITH].includes(command.type)){
      const error=actOnFaith(state,command,events);
      if(error)return reject(error);
    } else if (command.type===COMMAND_TYPES.CHOOSE_GIFT) {
      const error=chooseGift(state,command.payload,events);
      if (error) return reject(error);
    } else if ([COMMAND_TYPES.BUILD_BRIDGE,COMMAND_TYPES.LAUNCH_SHIP].includes(command.type)) {
      const reason=maritimeOrder(state,command,events);
      if (reason) return reject(reason);
    } else if (command.type===COMMAND_TYPES.REALM_ACTION) {
      const reason=performRealmAction(state,command.playerId,command.payload,events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.FREE_CITY || command.type === COMMAND_TYPES.WONDER) {
      const resolve=command.type===COMMAND_TYPES.FREE_CITY ? negotiate : commission;
      const reason=resolve(state,command.playerId,command.payload,events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.ASSAULT_FRONTIER) {
      const reason = resolveAssault(state,command.payload,events);
      if (reason) return reject(reason);
      const battle=events.find(e=>e.type==='FrontierAssault');
      if (battle?.attackType==='melee' && !battle.hp && !battle.total)
        advanceAfterCombat(state,state.parties[battle.partyId],battle.tileKey,events);
    } else if (command.type === COMMAND_TYPES.EXPEDITION) {
      if (state.unified && command.payload.action==='survey' && !state.unified.origin) {
        state.unified.origin={checkpoint:JSON.stringify({...state,commandLog:[],eventLog:[]}),
          commandOffset:state.commandLog.length};
        if (!legacyTraining) state.unified.origin.deploymentOffset=state.commandLog.length;
      }
      const reason = resolveSortie(nationView(state,command.playerId),command.playerId,command.payload,events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.START_TURN) {
      if (state.lastProcessedTurn === state.currentTurn) return reject('このターンは開始処理済みです');
      processTurnStart(state, events);
    } else if ([COMMAND_TYPES.SKIP_TURN_ACTION, COMMAND_TYPES.RESUME_TURN_ACTION].includes(command.type)) {
      const reason = resolveTurnTask(state, command.playerId, command.payload.taskId, command.type === COMMAND_TYPES.SKIP_TURN_ACTION, events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.SET_POLICY) {
      const reason = changePolicy(state, command.playerId, command.payload.choice, events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.ISSUE_EDICT) {
      const reason = issueEdict(state, command.playerId, command.payload.choice, events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.USE_ABILITY) {
      const result = resolveAbility(state, command.playerId, command.payload, events);
      if (!result.ok) return reject(result.reason);
    } else if (command.type === COMMAND_TYPES.STUDY) {
      const reason = chooseStudy(state, command.payload, events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.START_DISTRICT) {
      const reason = startDistrict(state, city, command.payload, events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.SELECT_RESEARCH) {
      const reason = resolveSelectResearch(state, command.playerId, command.payload.technologyId, events);
      if (reason) return reject(reason);
    } else if (command.type === COMMAND_TYPES.SET_CITY_PRODUCTION) {
      if (state.phase !== 'PLAYER_ACTION') return reject('行動フェーズではありません');
      if (command.payload.itemId !== null && !Object.hasOwn(itemsFor(state), command.payload.itemId)) return reject('不明な生産対象です');
      if (!command.payload.queue.every((id) => Object.hasOwn(itemsFor(state), id))) return reject('キューに不明な生産対象があります');
      if (!hasCityDefense(state) && [command.payload.itemId, ...command.payload.queue].includes('walls')) return reject('城壁は新規の都市争奪戦で建設できます');
      for (const itemId of [command.payload.itemId, ...command.payload.queue]) {
        const reason = itemResearchError(state, command.playerId, itemId, city); if (reason) return reject(reason);
      }
      const productionError = validateProductionSelection(city, command.payload.itemId, command.payload.queue);
      if (productionError) return reject(productionError);
      city.production.currentItemId = command.payload.itemId; city.production.queue = [...command.payload.queue];
      releaseSites(state,city);
      events.push({ type: 'ProductionSet', cityId: city.id, itemId: command.payload.itemId, queue: [...command.payload.queue] });
    } else if (command.type === COMMAND_TYPES.PURCHASE_CITY_ITEM) {
      const item = Object.hasOwn(itemsFor(state), command.payload.itemId) && itemsFor(state)[command.payload.itemId]; if (!item) return reject('不明な購入対象です');
      if (item.itemId === 'walls' && !hasCityDefense(state)) return reject('城壁は新規の都市争奪戦で建設できます');
      const researchError = itemResearchError(state, command.playerId, item.itemId, city); if (researchError) return reject(researchError);
      const cost = Object.hasOwn(item.purchaseOptions ?? {}, command.payload.currency) ? item.purchaseOptions[command.payload.currency] : undefined; if (cost === undefined) return reject('この対象は指定通貨で購入できません');
      if (competingMajors([...new Set([city.production.currentItemId,...city.production.queue,item.itemId])])) return reject('別の専門課程を予約中です');
      const kingdom = state.kingdoms[command.playerId]; if ((kingdom.stockpiles[command.payload.currency] ?? 0) < cost) return reject(`${command.payload.currency}が不足しています`);
      if (item.category === 'building' && city.buildings.includes(item.itemId)) return reject('建設済みです');
      kingdom.stockpiles[command.payload.currency] -= cost; completeItem(state, city, item.itemId, 'purchase', events); updateDerivedCapabilities(kingdom, state);
    } else if (command.type === COMMAND_TYPES.SET_CITY_DEVELOPMENT) {
      const error = setCityDevelopment(state, city, command.payload.policy, events);
      if (error) return reject(error);
    } else if (command.type === COMMAND_TYPES.SET_WORK_PRIORITY) {
      const error = setWorkPriority(state,city,command.payload,events);
      if (error) return reject(error);
    } else if (command.type === COMMAND_TYPES.PURCHASE_TILE) {
      const tile = Object.hasOwn(state.world.tiles, command.payload.tileKey) && state.world.tiles[command.payload.tileKey];
      if (!tile || tile.terrainId === 'void') return reject('購入できないタイルです');
      if (tile.ownerId !== null) return reject('所有済みまたは他国領です');
      const candidates = getTerritoryCandidates(state, city); if (!candidates.some(({ key }) => key === tile.key)) return reject('この都市の領土に隣接していません');
      const cost = tilePurchaseCost(state, city, tile); const kingdom = state.kingdoms[command.playerId]; if (kingdom.stockpiles.gold < cost) return reject('goldが不足しています');
      kingdom.stockpiles.gold -= cost; claimTileForCity(state, city, tile); events.push({ type: 'TerritoryExpanded', cityId: city.id, tileKey: tile.key, source: 'gold', cost }); updateDerivedCapabilities(kingdom, state);
    } else if (command.type === COMMAND_TYPES.CREATE_PARTY) {
      if (state.phase !== 'PLAYER_ACTION') return reject('行動フェーズではありません');
      const unitIds = command.payload.unitIds;
      if (!Array.isArray(unitIds) || unitIds.length === 0 || unitIds.length > 5 || new Set(unitIds).size !== unitIds.length) return reject('Partyは重複しない1〜5名で編成してください');
      const units = unitIds.map((id) => Object.hasOwn(state.units, id) && state.units[id]);
      if (units.some((unit) => !unit || unit.ownerId !== command.playerId)) return reject('自国のUnitだけを編成できます');
      if (units.some((unit) => !isActiveUnit(unit))) return reject('戦闘可能なUnitだけを編成できます');
      if (units.some((unit) => unit.partyId !== null)) return reject('既にPartyへ所属するUnitが含まれます');
      if (units.some((unit) => unit.location !== command.payload.location)) return reject('同じ場所にいるUnitだけを編成できます');
      const tile = Object.hasOwn(state.world.tiles, command.payload.location) && state.world.tiles[command.payload.location];
      if (!tile || tile.terrainId === 'void') return reject('Partyを編成できない場所です');
      if (Object.values(state.parties).some((party) => occupiesMapTile(party) && party.location === tile.key)) return reject('他のPartyが占有しています。先に移動してください');
      const entryError = cityEntryError(state, command.playerId, tile.key); if (entryError) return reject(entryError);
      const forbidden = frontierEntryError(state,{unitIds,ownerId:command.playerId},tile.key);
      if (forbidden) return reject(forbidden);
      const partyId = `party-${state.nextIds.party++}`;
      state.parties[partyId] = createParty(partyId, command.playerId, unitIds, command.payload.location);
      units.forEach((unit) => { unit.partyId = partyId; });
      events.push({ type: 'PartyCreated', partyId, unitIds: [...unitIds], location: command.payload.location });
    } else if ([COMMAND_TYPES.REINFORCE_PARTY, COMMAND_TYPES.MERGE_PARTIES, COMMAND_TYPES.SPLIT_PARTY].includes(command.type)) {
      const p = command.payload;
      const result = command.type === COMMAND_TYPES.REINFORCE_PARTY ? resolveReinforceParty(state, command.playerId, p.partyId, p.unitIds, events)
        : command.type === COMMAND_TYPES.MERGE_PARTIES ? resolveMergeParties(state, command.playerId, p.sourcePartyId, p.targetPartyId, events)
        : resolveSplitParty(state, command.playerId, p.partyId, p.unitIds, p.location, events);
      if (!result.ok) return reject(result.reason);
      if (command.type===COMMAND_TYPES.SPLIT_PARTY) discover(state,command.playerId,[p.location],events);
    } else if (command.type === COMMAND_TYPES.SET_PARTY_STANCE) {
      const error = setPartyStance(state, command.playerId, command.payload, events);
      if (error) return reject(error);
    } else if ([COMMAND_TYPES.REST_PARTY, COMMAND_TYPES.REMOVE_CASUALTIES].includes(command.type)) {
      const resolver = command.type === COMMAND_TYPES.REST_PARTY ? resolvePartyRest : resolveRemoveCasualties;
      const result = resolver(state, command.playerId, command.payload.partyId, events);
      if (!result.ok) return reject(result.reason);
    } else if (command.type === COMMAND_TYPES.BOMBARD_PARTY) {
      const p = command.payload, result = resolveCityBombardment(state, command.playerId, p.cityId, p.defenderPartyId, events);
      if (!result.ok) return reject(result.reason);
    } else if (command.type === COMMAND_TYPES.ATTACK_CITY) {
      const p = command.payload, result = resolveCityAttack(state, command.playerId, p.partyId, p.cityId, p.attackType, events);
      if (!result.ok) return reject(result.reason);
    } else if (command.type === COMMAND_TYPES.CAPTURE_CITY) {
      const captured = resolveCaptureCity(state, command.playerId, command.payload.partyId, command.payload.cityId, events);
      if (!captured.ok) return reject(captured.reason);
    } else if (command.type === COMMAND_TYPES.FOUND_CITY) {
      const founded = resolveFoundCity(state, command.playerId, command.payload.partyId, command.payload.settlerUnitId, events);
      if (!founded.ok) return reject(founded.reason);
    } else if (command.type === COMMAND_TYPES.SET_FORMATION) {
      if (state.phase !== 'PLAYER_ACTION') return reject('行動フェーズではありません');
      const party = state.parties[command.payload.partyId];
      if (!party || party.ownerId !== command.playerId) return reject('このPartyを操作できません');
      if (party.status !== 'active' || !hasActiveUnits(state, party)) return reject('編成を変更できるPartyではありません');
      const formationError = validateFormation(party, command.payload.formation);
      if (formationError) return reject(formationError);
      party.formation = { ...command.payload.formation };
      events.push({ type: 'FormationChanged', partyId: party.id, formation: { ...party.formation } });
    } else if (command.type === COMMAND_TYPES.SET_GUARD_ORDER) {
      const { partyId, guardUnitId, targetUnitId, mode } = command.payload;
      const party = Object.hasOwn(state.parties, partyId) && state.parties[partyId];
      if (!party || party.ownerId !== command.playerId || party.status !== 'active') return reject('この部隊の護衛は変更できません');
      const guardError = validateGuardOrder(state, party, guardUnitId, targetUnitId, mode);
      if (guardError) return reject(guardError);
      party.guardOrders ??= {};
      if (mode === 'off') delete party.guardOrders[guardUnitId];
      else party.guardOrders[guardUnitId] = { targetUnitId, mode };
      events.push({ type: 'GuardOrderChanged', partyId, guardUnitId, targetUnitId, mode });
    } else if (command.type === COMMAND_TYPES.MOVE_PARTY) {
      if (state.phase !== 'PLAYER_ACTION') return reject('行動フェーズではありません');
      const party = state.parties[command.payload.partyId];
      if (!party || party.ownerId !== command.playerId) return reject('このPartyを操作できません');
      const movement = validatePartyPath(state, party, command.payload.path);
      if (!movement.ok) return reject(movement.reason);
      if (state.world.geographyVersion && !vesselOf(state,party)) {
        let sea=state.world.tiles[party.location].water==='sea';
        for (const key of command.payload.path) {
          const sailing=state.world.tiles[key].water==='sea';
          if (sea!==sailing) events.push({type:sailing?'Embarked':'Disembarked',partyId:party.id,tileKey:key});
          sea=sailing;
        }
      }
      discover(state,command.playerId,command.payload.path,events);
      party.location = movement.destination; party.movementRemaining -= movement.cost; party.hasMoved = true;
      party.unitIds.forEach((unitId) => { state.units[unitId].location = movement.destination; });
      visitHuts(state,party,command.payload.path,events);
      events.push({ type: 'PartyMoved', partyId: party.id, path: [...command.payload.path], cost: movement.cost, movementRemaining: party.movementRemaining });
    } else if (command.type === COMMAND_TYPES.ATTACK_PARTY) {
      if (state.phase !== 'PLAYER_ACTION') return reject('行動フェーズではありません');
      const attacker = state.parties[command.payload.attackerPartyId]; const defender = state.parties[command.payload.defenderPartyId];
      if (!attacker || attacker.ownerId !== command.playerId) return reject('このPartyを操作できません');
      if (!defender || defender.ownerId === command.playerId) return reject('敵Partyを指定してください');
      const combat = resolvePartyAttack(state, attacker, defender, command.payload.attackType, events, undefined, command.payload.targeting);
      if (!combat.ok) return reject(combat.reason);
      if (command.payload.attackType==='melee' && defender.status==='defeated') advanceAfterCombat(state,attacker,defender.location,events);
    } else if (command.type === COMMAND_TYPES.ADVANCE_CHRONICLE) {
      const single = command.payload.turns === 1;
      if (!isChronicle(state) || state.turnOrder.length !== 1 || !state.turnFlowVersion ||
          command.payload.skipPending !== true || Object.keys(command.payload).length !== (single ? 2 : 1)) return reject('年代記の一括進行を確認してください');
      if (!single && stopReason(state)) return reject(stopReason(state));
      if (!single && !runs(state).some(r=>delegated(state,r)) && !Object.values(state.chronicle.goals).some(Boolean) && !Object.values(state.cities).some(c=>c.production.currentItemId)) return reject('研究・生産・遠征の委任を選択してください');
      // Only the solo campaign can defer all outstanding orders. Never skip a discovery.
      for (let i=0; i<(single ? 1 : 12); i++) {
        const turn=state.currentTurn, start=events.length;
        events.push({type:'PlayerTurnEnded',turn,playerId:command.playerId},{type:'TurnEnded',turn});
        finishRound(state,events,turn);
        resetTurnTasks(state);
        if (events.slice(start).some(reportEvent)||stopReason(state)) break;
      }
    } else if (command.type === COMMAND_TYPES.END_TURN) {
      if (state.phase !== 'PLAYER_ACTION') return reject('行動フェーズではありません');
      const pending = pendingTurnTasks(state, command.playerId);
      if (pending.length) return reject(`未処理の行動が${pending.length}件あります。実行するか、項目ごとにスキップしてください`);
      if (state.unified && developmentOf(state,command.playerId).dungeon)
        resolveDelegates(nationView(state,command.playerId),events);
      events.push({ type: 'PlayerTurnEnded', turn: command.turn, playerId: command.playerId });
      const next=nextPlayerIndex(state), roundComplete=next===0;
      if (roundComplete && isCrown(state)) settleCrown(state, events);
      resolveScenario(state, events, { roundComplete });
      if (!state.gameResult) {
        state.activePlayerIndex = next; state.activePlayerId = state.turnOrder[state.activePlayerIndex];
        if (roundComplete) { events.push({ type: 'TurnEnded', turn: command.turn }); finishRound(state,events,command.turn); }
        resetTurnTasks(state);
      }
    } else return reject('不明なCommandです');

    if (state.unified?.orders && ['RallyUnits','DisbandParty','CreateParty','SplitParty','ReinforceParty','MergeParties','RemoveCasualties','FoundCity'].includes(command.type)) {
      for (const p of Object.values(state.parties)) {
        const old=original.parties[p.id];
        if (old?.unitIds.length!==p.unitIds.length) setPace(state,p,!old && p.activationState==='ready');
      }
    }
    if (state.unified && command.type!=='EndTurn') {
      const kingdom=state.kingdoms[command.playerId];
      for (const id of kingdom.cityIds) {
        const city=state.cities[id];
        if (city.production.readyGroups) retryDeployment(state,city,events);
      }
      if (events.some(e=>e.type==='TroopsDeployed')) updateDerivedCapabilities(kingdom,state);
    }
    if (state.partyRecoveryVersion === 1) for (const party of Object.values(state.parties)) {
      if (party.restOrder) { const reason = partyCareSafetyError(state, party); if (reason) cancelPartyRest(party, events, reason); }
    }
    if (state.partyRecoveryVersion === 1 && events.some(event => ['CombatDamage', 'PartyCasualtiesRemoved'].includes(event.type))) {
      for (const kingdom of Object.values(state.kingdoms)) updateDerivedCapabilities(kingdom, state);
    }
    if (state.exploration) {
      const split=events.find(e=>e.type==='PartySplit');
      if(split)visitHuts(state,state.parties[split.newPartyId],[split.location],events);
      if (state.world.tiles!==original.world.tiles || state.currentTurn!==original.currentTurn || command.type==='StartTurn')
        survey(state);
      else if (events.some(e=>e.type==='TroopsDeployed' || e.advance) || ['RallyUnits','DisbandParty','CreateParty','SplitParty','ReinforceParty','MergeParties','LaunchShip','RealmAction','FreeCity','Expedition','PurchaseCityItem'].includes(command.type))
        chart(state,command.playerId);
    }
    recordDeaths(state,original,events);
    reconcileItems(state,events);
    if (state.unified) for (const p of Object.values(state.parties)) if (p.stance) reconcileStance(state,p,events);
    resolveScenario(state, events);
    reopenActedTasks(state, command);
    if (state.gameResult && state.turnTasks) state.turnTasks.skipped = [];
    state.commandLog.push(structuredClone(command)); state.eventLog.push(...events.map((event) => ({ turn: state.currentTurn, ...event })));
    return { ok: true, state, events };
  }
}
