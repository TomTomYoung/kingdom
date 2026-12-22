import { renderStances, stanceKeys, stanceStatus } from './stances.js';
import { stanceNames } from '../systems/party-stance.js';
import { actionNames as orderNames, fieldActions, fieldOrder, targetArea } from './field-orders.js';
import { productionEffect, renderEffect } from './production-effects.js';
import { newBag, renderItems } from './items-panel.js';
import { renderFaith, fieldInfo } from './faith-panel.js';
import { playerView, personalEvent, renderDiscovery, newsText } from './discovery-view.js';
import { maritimePanel } from './maritime-panel.js';
import { bridgeError, researched } from '../systems/maritime.js';
import { atSea, transported, vesselOf, bridgePrice } from '../core/naval-data.js';
import { actionNames } from '../systems/realm-actions.js';
import { siteName, wonders, wonderShare, siteAt, siteKey } from '../systems/realms.js';
import { getCityTerritoryTiles } from '../systems/city-territory.js';
import { createContinentGameState, createKingdomGame } from '../core/continent.js';
import { ContinentRunner } from './continent-runner.js';
import { renderRealms } from './realms-panel.js';
import { renderContinent } from './continent-panel.js';
import { compressSave, packedSave, decompressSave } from './large-save.js';
import { renderFrontier, describeFrontier } from './frontier-panel.js';
import { frontierTarget, frontierEntryError, inWaste } from '../systems/frontier.js';
import { runs, capacity } from '../systems/sorties.js';
import { needsOrders } from '../systems/expedition-orders.js';
import { openGuide } from './field-guide.js';
import { enableLand } from '../systems/land-system.js';
import { installYieldControls } from './yield-symbols.js';
import { landName, geology } from '../world/land.js';
import { developmentPolicies, growthCost, policyFor } from '../systems/city-development.js';
import { renderDevelopment, renderWorkers, amounts } from './land-panel.js';
import { expeditionOrders } from '../systems/expedition-data.js';
import { prepareExpedition } from '../core/expedition-start.js';
import { packChronicle } from '../core/chronicle-save.js';
import { ChroniclePanel } from './chronicle-panel.js';
import { allItems, districtAt } from '../core/chronicle.js';
import { forecastCity, tileYields } from '../systems/yield-system.js';
import { marchOrders } from './march-orders.js';
import { revised, council, policies } from '../systems/council.js';
import { SCORE_BANK } from '../audio/scores.js';
import { createCrownGameState } from '../core/crown-scenario.js';
import { command, issueEdict, setPolicy } from '../core/commands.js';
import { SITES, EDICTS, LEVELS, isCrown } from '../systems/crown.js';
import { readHonours, recordVictory, HONOURS } from './crown-records.js';
import { renderCrown } from './crown-panel.js';
import { MapEffects, highlights } from './feedback.js';
import { quickOrder, recruitsAt } from './quick-orders.js';
import { mapIntel } from './atlas.js';
import { productionForecast } from './production-queue.js';
import { scenarios, initialMode, capitalPlan, guideText, renderPlan, taskName, taskButton } from './turn-guide.js';
import { ABILITIES } from '../core/abilities.js';
import { HudShell } from './hud-shell.js';
import { currentAction, followAction, isMapTask, mapSelection } from './task-focus.js';
import { enableTurnFlow, pendingTurnTasks } from '../core/turn-tasks.js';
import { TurnTasksPanel } from './turn-tasks.js';
import { AbilityPanel } from './abilities.js';
import { hasExpansionAi } from '../core/ai-expansion.js';
import { hasInfrastructureAi } from '../core/ai-infrastructure.js';
import { ResearchPanel } from './research.js';
import { hasResearch, itemResearchError, researchForecast } from '../systems/research-system.js';
import { CityBombardmentPanel } from './city-bombardment.js';
import { ProductionQueuePanel, queueForSelection } from './production-queue.js';
import { PartyCarePanel } from './party-care.js';
import { isActiveUnit } from '../models/party.js';
import { createChronicleGameState, createDuelGameState, createRangedDuelGameState, createTwoCityGameState, createSettlementGameState, createAiSkirmishGameState, createAiReinforcementGameState, createAiConquestGameState } from '../core/scenarios.js';
import { hasCityRetaliation, hasCityDefense, cityDefenseLabel } from '../models/city-defense.js';
import { SiegePanel } from './siege-panel.js';
import { CombatPanel } from './combat-panel.js';
import { createInitialGameState, restoreGameState, serializeGameState } from '../core/game-state.js';
import { HumanController } from '../core/human-controller.js';
import { executeAiStep, AI_TURN_COMMAND_LIMIT } from '../core/ai-controller.js';
import { RuleSystem } from '../core/rule-system.js';
import { RULESET } from '../core/ruleset.js';
import { getTerritoryCandidates, tilePurchaseCost } from '../systems/territory-system.js';
import { getReachablePartyPaths, planMarch, terrainMovementCost } from '../systems/movement-system.js';
import { validateCaptureCity, hasCityObjective } from '../systems/city-capture.js';
import { validateFoundCity } from '../systems/founding-system.js';
import { AssetStore } from './assets.js';
import { GameAudio, soundForResult, musicForState } from './audio.js';
import { MusterPanel } from './muster.js';
import { ReorganizationPanel } from './reorganization.js';
import { FormationPanel } from './formation.js';
import { MapView } from './map-view.js';
import { renderPartyDetails } from './party-details.js';
import { InspectionView, partyName, unitName } from './inspection.js';

const $ = (selector) => document.querySelector(selector);
const controller = new HumanController('kingdom-1'), assets = new AssetStore();
const preview=document.documentElement.hasAttribute('data-art-preview');
let storage;
try { const db=window.localStorage;
  storage=preview?{getItem:key=>db.getItem('kingdom-preview.'+key),setItem:(key,value)=>db.setItem('kingdom-preview.'+key,value)}:db; } catch { /* The game is playable without persistence. */ }
const collections = { 1: readHonours(storage), 2: readHonours(storage,2) };
let awards = null;
const audio = new GameAudio(assets, { storage, onStatus: (text) => { $('#audio-status').textContent = text; } });
const runner=new ContinentRunner();
const fieldSize=()=>Number($('#field-size').value);
// The old scenario picker is provided only by the isolated QA fixtures.
const scenarioPicker = $('#game-mode');
const modePicker = scenarioPicker ?? {value:'continent'};
const factories = {
  continent: seed => (scenarioPicker ? createContinentGameState : createKingdomGame)(seed,{radius:fieldSize(),count:Number($('#nation-count').value),atlas:$('#realm-mode').value}),
  'ai-conquest': createAiConquestGameState, 'ai-reinforcements': createAiReinforcementGameState,
  'ai-skirmish': createAiSkirmishGameState, 'two-cities': createTwoCityGameState,
  'ranged-duel': createRangedDuelGameState, duel: createDuelGameState, settlement: createSettlementGameState,
  chronicle: seed => createChronicleGameState(seed,{ layers:false,radius:fieldSize() }),
  single: seed => createInitialGameState(seed, { startingParty: true }),
  crown: () => createCrownGameState($('#battle-seed').valueAsNumber, $('#difficulty').value, Number($('#crown-edition').value)),
};
const landMode = $('#land-mode');
function configureViews(game) {
  const select=$('#land-view');
  const faith=select.querySelector('option[value="beliefs"]');
  if(game.faith&&!faith)select.add(new Option('信仰分布','beliefs'));
  if(!game.faith&&faith)faith.remove();
  const story=select.querySelector('option[value="storybook"]');
  if(game.unified && !story)select.add(new Option('絵地図','storybook'),0);
  if(!game.unified && story)story.remove();
  select.value=game.unified && game.world.landVersion?'storybook':'natural';
}
const useLayers = () => landMode.value === 'layers';
function newGame(mode = 'single', entrance = false) {
  controller.playerId = 'kingdom-1';
  const layered = useLayers();
  const seed = (layered || mode==='continent') && mode!=='crown' && !entrance ? $('#land-seed').valueAsNumber : 117;
  const initial = enableTurnFlow(factories[mode](seed));
  if (layered) enableLand(initial);
  configureViews(initial);
  return RuleSystem.execute(initial, controller.startTurn(initial)).state;
}
if (scenarioPicker) modePicker.value = initialMode(window.location?.search ?? '');
const params = new URLSearchParams(window.location.search);
if (Object.hasOwn(LEVELS, params.get('level'))) $('#difficulty').value = params.get('level');
if (/^[1-9]\d{0,5}$/.test(params.get('seed'))) $('#battle-seed').value = params.get('seed');
if (params.get('edition') === '1') $('#crown-edition').value = '1';
landMode.value = scenarioPicker && params.get('land') === 'classic' ? 'classic' : 'layers';
$('#land-seed').value=$('#battle-seed').value;
if (['chronicle','continent'].includes(modePicker.value) && ['18','24'].includes(params.get('radius'))) $('#field-size').value=params.get('radius');
if (!scenarioPicker) {
  $('#rematch').hidden=$('#new-front').hidden=true;
  $('#setup-crown').textContent='新規ゲームの設定';
  landMode.hidden = $('label[for="land-mode"]').hidden = true;
  $('#field-size').options[0].hidden = true;
  $('#realm-mode').querySelector('[value="classic"]').hidden = true;
  $('#realm-mode').value = params.get('atlas')==='draw'?'draw':'all';
} else if (['classic','all'].includes(params.get('atlas'))) $('#realm-mode').value=params.get('atlas');
if (params.get('nations')==='6') $('#nation-count').value='6';
const describeMode = () => {
  if (!scenarioPicker) {
    landMode.value='layers';
    modePicker.value='continent';
    if ($('#realm-mode').value==='classic') $('#realm-mode').value='all';
  }
  const continent=modePicker.value==='continent';
  $('#size-controls').hidden=!continent && modePicker.value!=='chronicle';
  $('#nation-controls').hidden=!continent;
  $('#field-size').options[0].disabled=continent;
  if (continent && fieldSize()===10) $('#field-size').value='18';
  $('#parallel-start').hidden=modePicker.value!=='chronicle';
  $('#land-settings').hidden = modePicker.value==='crown' || !useLayers() && !continent;
  $('#load').textContent = modePicker.value==='chronicle' ? '年代記をロード' : 'ロード';
  $('#crown-settings').hidden = modePicker.value !== 'crown'; $('#mode-description').textContent = !scenarioPicker
  ? '「研究」で研究・魔力・文化の目標を選び、「総覧」で兵種・区画・施設を確認できます。全都市制圧か魔王討伐で勝利です。'
  : modePicker.value === 'crown' && $('#crown-edition').value === '1'
  ? '初版は名声24、全都市制圧、魔王討伐で勝利。名声6・12・18で王印を獲得します。' : scenarios[modePicker.value]; };
modePicker.onchange = landMode.onchange = $('#crown-edition').onchange = describeMode;
describeMode();
const atEntrance = modePicker.value==='chronicle' && ['1','2'].includes(params.get('expedition'));
let game = atEntrance ? prepareExpedition(newGame('chronicle',true),params.get('expedition')==='2') : newGame(modePicker.value), state=playerView(game), selectedPartyId = 'party-1', selectedUnitId = 'unit-1', selectedTileKey = state.parties['party-1']?.location ?? '0,0,0', hoveredKey = null, reachable = new Map(), selectedEnemyId = null, selectedCityId = 'city-1';
const destinations = new Map();
let targeting=null, hoverMarch=null;
function clearTargeting() {
  targeting=null; hoverMarch=null; intel=null;
  $('#field-preview').hidden=true;
  $('#map').classList.remove('targeting');
}
function armOrder(mode) {
  hud.close(false);
  const next=mode===targeting?null:mode;
  clearTargeting();
  targeting=next;
  hoveredKey=null;
  $('#map').classList.toggle('targeting',!!next);
  $('#map').focus({preventScroll:true});
  renderInspection();renderHud();drawMap();updateHover();
}
function issueStance(id, mode) {
  const p = state.parties[id];
  const result = run(controller.setPartyStance(state,id,mode), () => {
    const action = mode === 'wake' ? '指示を解除しました' : stanceNames[mode] + 'を指示しました';
    return partyName(p,state) + '　' + action;
  });
  if (!result.ok) return;
  hud.close(false);
  if (mode === 'wake') selectParty(id, false);
  $('#map').focus({preventScroll:true});
}

function renderFieldActions(p) {
  renderStances($('#stance-actions'),state,p,controller.playerId,issueStance,canAct() && !state.exploration?.pending);
  const bar=$('#field-actions');
  const actions=canAct() && !state.exploration?.pending ? fieldActions(state,p) : [];
  bar.hidden=!actions.length;
  bar.replaceChildren();
  for (const {id,range,mana,reason} of actions) {
    const b=document.createElement('button');
    b.type='button'; b.dataset.order=id;
    b.textContent=orderNames[id]+' '+(id==='move'?range:range+'マス')+(mana?' · '+mana+'魔力':'');
    b.disabled=!!reason;
    b.title=reason || (id==='move'?'残り移動力 '+range+'。目的地を選択':'射程1〜'+range+'マス。地図の対象を選択');
    b.setAttribute('aria-pressed',String(targeting===id));
    b.onclick=()=>armOrder(id);
    bar.append(b);
  }
}
function previewFieldOrder() {
  const hint=$('#field-preview'), p=state.parties[selectedPartyId];
  hoverMarch=null; hint.hidden=true;
  if (!state.unified?.orders || !p || !canAct() || p.ownerId!==controller.playerId || contextKind!=='party' ||
      p.activationState==='ended' || p.deployment || state.exploration?.pending) return;
  const key=hoveredKey, tile=state.world.tiles[key];
  const prefix=targeting?'':'右クリック　';
  let note=targeting?orderNames[targeting]+'　'+(targeting==='move'?'移動先':'対象')+'を選択　・　再押下で解除':'';
  if (tile && !tile.hidden && key!==p.location) {
    const order=fieldOrder(state,p,key,controller,targeting);
    if (order) note=order.ok?prefix+order.label+' '+order.count+'体　'+order.impact:order.reason;
    else if (!targeting || targeting==='move') {
      const route=reachable.get(key);
      if (route) note=prefix+'移動力 −'+route.cost+'　残り '+(p.movementRemaining-route.cost);
      else if ((hoverMarch=planMarch(state,p,key))) note=prefix+'自動進軍　到着まで '+hoverMarch.turns+'手番';
    }
  }
  hint.textContent=note; hint.hidden=!note;
}
function issueFieldOrder(key) {
  const p=state.parties[selectedPartyId];
  if (!state.unified?.orders || !p || p.ownerId!==controller.playerId) return moveTo(key);
  if (!canAct() || state.exploration?.pending) return reject('今は地図から指示できません。');
  const order=fieldOrder(state,p,key,controller,targeting);
  if (order) {
    if (!order.ok) return reject(order.reason);
    const r=run(order.build(),order.label+'を実行しました。');
    if (r.ok) {
      hoveredKey=null;
      destinations.delete(p.id);
      selectedTileKey=state.parties[p.id]?.location??key;
      render();
    }
    return;
  }
  if (targeting && targeting!=='move') return reject('指定した攻撃の対象を選んでください。');
  if (!reachable.has(key) && !state.world.tiles[key]?.hidden) {
    const route=planMarch(state,p,key);
    if (route) return startMarch(p,key,route);
  }
  moveTo(key);
}
function startMarch(p,goal,route) {
  if (!route.prefix.length && !state.unified?.orders) return;
  const r=route.prefix.length?run(controller.moveParty(state,p.id,route.prefix),'目的地へ進軍しました。'):null;
  if (r && !r.ok) return;
  clearTargeting();
  destinations.set(p.id,goal);
  selectedTileKey=goal;
  if (state.unified?.orders) show('自動進軍を設定しました。敵の射程内では停止します。');
  render();
}
function resumeMarches() {
  if (!state.unified?.orders || !destinations.size || !canAct() || state.exploration?.pending) return;
  let moved=0,stopped=0;
  for (const [id,key] of [...destinations]) {
    if (!canAct() || state.exploration?.pending) break;
    const [next]=marchOrders(state,controller.playerId,new Map([[id,key]]));
    if (!next || !run(controller.moveParty(state,id,next.path),'自動進軍しました。').ok) {
      destinations.delete(id); stopped++;
    } else moved++;
  }
  if (moved || stopped) {render();show('自動進軍 '+moved+'隊'+(stopped?'　'+stopped+'隊は敵の接近または経路の変化で停止しました。':''));}
}
let nextWork = [];
let march = null, danger = false, intel, intelState, intelParty, noticeTimer;
let aiTimer = null, aiGeneration = 0, aiError = null, contextKind = 'party';
const isAiTurn = () => !state.gameResult && state.phase === 'PLAYER_ACTION' && state.kingdoms[state.activePlayerId].controllerType === 'ai';
const canAct = () => !state.gameResult && state.phase === 'PLAYER_ACTION' && state.activePlayerId === controller.playerId && !isAiTurn();
const viewerId = () => state.kingdoms[state.activePlayerId].controllerType === 'ai' ? state.turnOrder.find(id => state.kingdoms[id].controllerType === 'human') ?? state.activePlayerId : state.activePlayerId;
const currentCity = () => state.cities[state.kingdoms[controller.playerId].cityIds.includes(selectedCityId) ? selectedCityId : state.kingdoms[controller.playerId].cityIds[0]];
const homeLocation = () => currentCity()?.centerHex ?? Object.values(state.parties).find(p => p.ownerId === controller.playerId)?.location ?? Object.keys(state.world.tiles)[0];
const labels = { food: '食料', production: '生産', gold: 'Gold', science: '科学', mana: 'Mana', religion: '信仰', culture: '文化', popularSupport: '人心' };
const assetId = (name) => `icon-${name === 'popularSupport' ? 'popular-support' : name}`;
const show = (message) => { $('#message').textContent = message; $('#message').title = message; };

const realmView={};
const map = new MapView($('#map'), $('#minimap'), assets, {
  onInspect: ({ tile, marker }) => {
    focusRequested = false;
    if (targeting) return issueFieldOrder(tile.key);
    if (hud.view==='reorganization' && reorganization.pickOnMap(tile.key)) return;
    if (marker?.kind === 'party') return selectParty(marker.id, false);
    if (marker?.kind === 'unit') return selectUnit(marker.id, false);
    const site=siteAt(state,tile.key);
    if (site) {
      realmView.tab=site.kind;realmView.key=siteKey(state,tile.key);
      $('#hud-drawer-body').scrollTop=0;
      selectedTileKey=tile.key;
      contextKind=selectedPartyId?'party':'tile';
      renderInspection();drawMap();hud.open('realms');
      return;
    }
    const encounter=frontierTarget(state,tile.key);
    if (encounter && !encounter.cleared) {
      selectedTileKey=tile.key;
      contextKind=selectedPartyId?'party':'tile';
      renderInspection(); drawMap(); hud.open('frontier');
      return;
    }
    if (tile.cityId && state.cities[tile.cityId]?.ownerId === controller.playerId && (!selectedPartyId || contextKind === 'city')) return selectCity(tile.cityId, false);
    selectedTileKey = tile.key; contextKind = selectedPartyId ? 'party' : selectedUnitId ? 'unit' : 'tile'; renderInspection(); renderHud(); drawMap();
  },
  onMove: issueFieldOrder,
  onHover: (key) => { if (key !== hoveredKey) { hoveredKey = key; updateHover(); drawMap(); } },
  onCameraChange: (camera) => { $('#map-zoom').textContent = `${camera.zoom * 100}%`; $('#zoom-in').disabled = camera.zoom === 3; $('#zoom-out').disabled = camera.zoom === 1; },
});
const grid=$('#hex-grid'), viewPicker=$('#land-view');
grid.onclick=()=>{grid.setAttribute('aria-pressed',String(grid.getAttribute('aria-pressed')!=='true'));drawMap()};
viewPicker.onchange=()=>{drawMap();$('#map').focus({preventScroll:true})};
function issueMaritime(type,payload,notice) {
  const result=run(command(type,controller.playerId,state.currentTurn,payload,controller.nextId(state)),notice);
  if (!result.ok) return;
  if (payload.partyId) destinations.delete(payload.partyId);
  if (type==='LaunchShip') selectParty(result.events.find(e=>e.type==='ShipLaunched').partyId);
  if (type==='BuildBridge') {
    focusRequested = false;
    selectedTileKey=payload.tileKey;
    render();map.focus(selectedTileKey);
  }
}
$('#navy-open').onclick=()=>{
  hud.close(false);
  maritimePanel(state,controller.playerId,selectedTileKey,selectedPartyId,{
    canAct:canAct(),send:issueMaritime,select:selectParty,
    focus:key=>{selectedTileKey=key;hoveredKey=null;renderInspection();renderHud();map.focus(key);}
  });
};
const guideButton = document.createElement('button');
guideButton.id = 'field-guide'; guideButton.textContent = '図鑑';
guideButton.onclick = () => openGuide(state.world.tiles[selectedTileKey], state.units[selectedUnitId]?.typeId);
$('#toggle-yields').after(guideButton);
installYieldControls(storage,()=>{ updateHover(); drawMap(); },!state.unified);
const effects = new MapEffects($('#effects'), map.camera);
const bag=newBag();
function openItems(place,uid){
  Object.assign(bag,newBag(),{place,uid,cid:currentCity()?.id});
  hud.open('items');
}
$('#city-items').onclick=()=>openItems('facility');
const inspection = new InspectionView($('#cell-content'), $('#unit-content'), assets, {
  onItems:uid=>openItems('unit',uid),
  onMove: moveTo, onParty: selectParty, onDetails: openPartyDetails, onUnit: selectUnit, onCreate: createParty,
  onPurchase: (key) => { const city = currentCity(); if (city) run(controller.purchaseTile(state, city.id, key), `セルをGold ${tilePurchaseCost(state, city, state.world.tiles[key])}で購入しました`); },
  onFocus: (key) => map.focus(key),
});
const formationPanel = new FormationPanel($('#formation'), assets, {
  onChange: (partyId, formation) => run(controller.setFormation(state, partyId, formation), '部隊の配置を変更しました'),
  onSelect: (unitId) => { selectedUnitId = unitId; renderInspection(); void audio.play('se-ui-select'); },
  onCancel: () => { void audio.play('se-ui-cancel'); },
});

const chroniclePanel = new ChroniclePanel($('#research-panel'), (type,payload,notice) =>
  type==='AdvanceChronicle' && state.unified ? finishKingdomTurn() :
  run(command(type,controller.playerId,state.currentTurn,payload,controller.nextId(state)),notice), selectCity);
function finishKingdomTurn() {
  if (!canAct()) return {ok:false,reason:'他国の行動が終わるまでお待ちください。'};
  $('#skip-rest').onclick();
  return run(controller.endTurn(state),'他国が行動中です');
}
$('#open-catalogue').onclick = () => {
  hud.open('research');
  chroniclePanel.switchTab(state,currentCity(),'list');
};
const researchPanel = new ResearchPanel($('#research-panel'), {
  onSelect: id => {
    const result = run(controller.selectResearch(state, id), id === null ? '研究を一時停止しました。途中進捗と未配分の科学は保持します。' : '研究対象を設定しました。全プレイヤーの行動後のターン精算で科学を配分します。');
    if (id && result.ok && hud.opener === $('#guide-action')) hud.close();
    return result;
  },
});
const armyCommand=(type,payload)=>command(type,controller.playerId,state.currentTurn,payload,controller.nextId(state));
const musterPanel = new MusterPanel($('#muster-panel'),(type,payload,message)=>{
  const result=run(armyCommand(type,payload),message);
  if (!result.ok) return;
  const deployed=result.events.filter(e=>e.type==='TroopsDeployed');
  const blocked=result.events.filter(e=>e.type==='DeploymentQueued');
  if (deployed.length) {
    hud.close(false);
    selectParty(deployed[0].partyId);
  }
  if (deployed.length || blocked.length) show('単独出撃 '+deployed.length+'体'+(blocked.length?'　空きマス待ち '+blocked.length+'体':''));
});
const productionQueue = new ProductionQueuePanel($('#production-queue'), {
  onApply: (cityId, items) => run(controller.setProduction(state, cityId, items[0] ?? null, items.slice(1)), items.length ? '生産キューを確定しました。途中の進捗は保持しています。' : '生産を停止しました。途中の進捗は再選択すると引き継ぎます。'),
});
const abilityPanel = new AbilityPanel($('#abilities'), {
  assets,
  onUse: p => run(controller.useAbility(state, p.partyId, p.casterUnitId, p.abilityId, p.targetUnitId), `${ABILITIES[p.abilityId].name}を使いました。結果と消費を能力・戦闘の履歴で確認できます。`),
});
const partyCare = new PartyCarePanel($('#party-care'), {
  onRest: partyId => run(controller.restParty(state, partyId), '休養を開始しました。被害や敵接近がなければ全プレイヤーの行動後のターン精算で回復します。'),
  onRemove: partyId => { const result = run(controller.removeCasualties(state, partyId), '戦闘不能者が部隊から離脱しました。補充は次の全体ターンから行えます。'); if (result.ok) { reorganization.clear(); formationPanel.clear(); inspection.clear(); selectedUnitId = state.parties[partyId].leaderUnitId; render(); } },
});
const reorganization = new ReorganizationPanel($('#party-reorganization'), {
  onPicks: drawMap,
  onRally: (partyId,unitIds) => reorganize(armyCommand('RallyUnits',{partyId,unitIds}),'選んだ'+unitIds.length+'体を吸収しました。次のターンから部隊で行動できます。'),
  onDisband: partyId => reorganize(armyCommand('DisbandParty',{partyId}),'部隊を解体しました。次のターンから個別に行動できます。'),
  onReinforce: (partyId, ids) => reorganize(controller.reinforceParty(state, partyId, ids), '待機兵を補充しました。部隊の行動はこのターン終了です。'),
  onMerge: (source, target) => reorganize(controller.mergeParties(state, source, target), '部隊を合流しました。合流先の行動はこのターン終了です。'),
  onSplit: (partyId, ids, location) => reorganize(controller.splitParty(state, partyId, ids, location), '部隊を分割しました。両部隊の行動はこのターン終了です。'),
  onLocation: (key) => { selectedTileKey = key; renderInspection(); drawMap(); map.focus(key); },
});
function reorganize(command, message) {
  const result = run(command, message);
  if (result.ok) {
    const event = result.events.find(event => ['UnitsRallied','PartyDisbanded','PartyReinforced', 'PartiesMerged', 'PartySplit'].includes(event.type));
    reorganization.clear(); formationPanel.clear(); inspection.clear();
    for (const id of [event.partyId,event.targetPartyId,event.sourcePartyId,...(event.sourcePartyIds??[])]) destinations.delete(id);
    if (state.unified) hud.close(false);
    selectParty(event.newPartyId ?? event.targetPartyId ?? event.partyId);
  }
  return result;
}

const combatPanel = new CombatPanel($('#combat-panel'), {
  onTarget: (id) => { if (id) selectParty(id); else { selectedEnemyId = null; render(); } },
  onAttack: (id, type, targeting) => run(controller.attackParty(state, selectedPartyId, id, type, targeting), '戦闘を解決しました。HP・護衛・反撃は戦闘ログで確認できます。'),
  onGuard: (partyId, guardId, targetId, mode) => run(controller.setGuardOrder(state, partyId, guardId, targetId, mode), '護衛設定を変更しました'),
});

const bombardmentPanel = new CityBombardmentPanel($('#city-bombardment'), {
  onTarget: id => { if (id) selectParty(id); else { selectedEnemyId = null; render(); } },
  onFire: (cityId, partyId) => run(controller.bombardParty(state, cityId, partyId), '都市から砲撃しました。被害は都市砲撃ログと戦闘ログで確認できます。'),
});
const siegePanel = new SiegePanel($('#siege-panel'), {
  onTarget: id => { selectedTileKey = state.cities[id].centerHex; renderInspection(); drawMap(); map.focus(selectedTileKey); },
  onAttack: (id, kind) => run(controller.attackCity(state, selectedPartyId, id, kind), '攻城を解決しました。耐久と城壁の損害を攻城ログで確認できます。'),
});

let pendingActions = [], focusRequested = false;

function selectMapTask(task) {
  const target = mapSelection(state, task);
  if (!target) return false;
  clearTargeting();
  directing = null;
  hoveredKey = selectedEnemyId = null;
  inspection.clear();
  if (selectedPartyId !== target.partyId) formationPanel.clear();
  contextKind = target.kind;
  selectedPartyId = target.partyId ?? null;
  selectedUnitId = target.unitId ?? null;
  if (target.cityId) selectedCityId = target.cityId;
  selectedTileKey = target.key;
  render();
  return true;
}

// Wait for the command handler and any automatic marches to finish. An open
// editor keeps its current subject until the player returns to the map.
function focusPending() {
  if (!focusRequested || !canAct() || state.exploration?.pending) return;
  const task = pendingActions[0];
  if (hud.view && hud.view !== 'tasks' && hud.view !== task?.kind) return;
  focusRequested = false;
  if (selectMapTask(task)) map.focus(selectedTileKey, { delay: 180 });
}

const turnTasksPanel = new TurnTasksPanel($('#turn-tasks'), {
  onOpen: openTurnTask, onStance: issueStance,
  onSkip: id => run(controller.skipTurnAction(state, id), 'この項目を今の手番だけスキップしました。取り消すこともできます。'),
  onResume: id => run(controller.resumeTurnAction(state, id), 'この項目を未処理に戻しました。'),
});
function openTurnTask(task, action) {
  if (!task || !canAct()) return;
  directing = null;
  focusRequested = false;
  const focused = state.unified && selectMapTask(task);
  let section = '#map';
  if (task.kind === 'expedition')return openExpeditions(task.entityId);
  if (task.kind === 'party') {
    if (!focused) selectParty(task.entityId, false);
    if (!action && !task.actions.includes('移動') && task.actions.length === 1) action = task.actions[0];
    const ability = Object.values(ABILITIES).find(d => d.name === action);
    if (ability) { abilityPanel.selectAbility(state, state.parties[task.entityId], controller.playerId, ability.id); abilityPanel.render(state, state.parties[task.entityId], controller.playerId, canAct()); }
    section = ability ? '#abilities' : ['休養', '戦闘不能者の離脱'].includes(action) ? '#party-care'
      : ['部隊化','解体','補充', '合流', '分割'].includes(action) ? '#party-reorganization' : action === '都市建設' ? '#founding-panel'
      : action?.includes('攻城') || action === '都市占領' ? '#capture-panel' : action?.includes('攻撃') ? '#combat-panel' : '#map';
  } else if (task.kind === 'unit') { if (!focused) selectUnit(task.entityId, false); section = '#cell-view'; }
  else if (task.kind === 'research') {if(chroniclePanel.tab==='expedition')chroniclePanel.reset();section = '#research-panel';}
  else { if (!focused) selectCity(task.entityId, false); section = task.kind === 'production' ? '#production-panel' : '#city-bombardment'; }
  hud.openFor(section);
  if (focused) { map.focus(selectedTileKey); void audio.play('se-ui-select'); }
  if (section === '#map') { directing = task.id; renderHud(); }
}

const hud = new HudShell({ onLeave: old => {
  audio.stopPreview();
  if (old==='reorganization') queueMicrotask(drawMap);
  if (focusRequested) queueMicrotask(focusPending);
}, onView: view => {
  if (targeting) { clearTargeting();drawMap(); }
  if (view==='reorganization') drawMap();
  if(view==='items'&&document.activeElement===$('#items-open'))
    Object.assign(bag,newBag(),{uid:selectedUnitId,cid:currentCity()?.id});
  if (view==='research' && state.chronicle) chroniclePanel.render(state,currentCity());
  if (['city', 'production', 'bombardment'].includes(view)) contextKind = 'city';
  if (view==='frontier' && state.frontier) {
    const f=state.frontier;
    const target=(f.siege?.stage??0)<3?f.vault:f.castle;
    if (!frontierTarget(state,selectedTileKey)) selectedTileKey=frontierTarget(state,target)?target:
      state.exploration?.roamers[0]?.key??state.exploration?.camps[0]?.key??f.foes[0]?.key??selectedTileKey;
    contextKind=selectedPartyId?'party':'tile';
    renderInspection();
    map.focus(selectedTileKey);
  }
  renderHud();
} });

function openExpeditions(id){
  chroniclePanel.party=id??runs(state).find(r=>needsOrders(state,r))?.partyId??runs(state)[0]?.partyId??'lobby';
  chroniclePanel.tab='expedition';
  chroniclePanel.message='';
  hud.open('research');
}
$('#exp-open').onclick=()=>openExpeditions();
document.querySelector('.hud-nav [data-hud-open="research"]').addEventListener('click',()=>{
  if(state.chronicle&&chroniclePanel.tab==='expedition'){chroniclePanel.reset();chroniclePanel.render(state,currentCity())}
});

// Previewing a path is presentation only. MoveParty still requires a separate confirmation.
let guiding = true, directing = null;
const closeGuide = () => {
  directing = null;
  guiding = false;
  renderHud();
};
$('#guide-hide').onclick = closeGuide;
$('#show-guide').onclick = () => {
  guiding = true;
  directing = null;
  hud.close(false);
  renderHud();
  if ($('#turn-guide').hidden) hud.open('tasks');
};
function renderGuide(pending, first) {
  const plan = capitalPlan(state, controller.playerId);
  renderPlan(plan, state, canAct());
  const task = directing && pending.find(t => t.id === directing && t.kind === 'party' && t.entityId === selectedPartyId);
  if (!task) directing = null;
  const guide = guideText(guiding ? plan : null, task || first, !!task, reachable.get(selectedTileKey), state.world.tiles[selectedTileKey], state.currentTurn);
  $('#turn-guide').hidden = !canAct() || !guide;
  if (!guide) return;
  $('#guide-title').textContent = guide.title;
  if ($('#guide-summary').textContent !== guide.text) $('#guide-summary').textContent = guide.text;
  const button = $('#guide-action');
  button.textContent = guide.button;
  button.onclick = () => {
    if (guide.action === 'next') openTurnTask(first);
    else if (guide.action === 'plan' || guide.action === 'list') hud.open(guide.action === 'plan' ? 'plan' : 'tasks');
    else if (guide.action === 'dismiss') closeGuide();
    else {
      const keys = [...reachable.keys()];
      if (!keys.length) { hud.open('tasks'); return; }
      selectedTileKey = keys[(keys.indexOf(selectedTileKey) + 1) % keys.length];
      hoveredKey = null;
      renderInspection(); updateHover(); renderHud(); drawMap();
    }
  };
}

function chooseMonument(buy) {
  const plan = capitalPlan(state, controller.playerId);
  if (!canAct() || !plan || plan.built) return;
  const { city } = plan;
  const command = buy ? controller.purchaseItem(state, city.id, 'monument') :
    controller.setProduction(state, city.id, 'monument', queueForSelection(city, 'monument'));
  const result = run(command, buy ? 'モニュメントを購入しました。' : 'モニュメントの建設を始めました。');
  if (result.ok) {
    guiding = true; directing = null;
    hud.close(false); renderHud();
  }
}
$('#plan-produce').onclick = () => chooseMonument(false);
$('#plan-buy').onclick = () => chooseMonument(true);

function run(command, success) {
  if (!canAct()) { const reason = state.gameResult ? '対局は終了しています。新規開始で次の対局を始めてください。' : 'AIの手番です。完了するまでお待ちください。'; reject(reason); return { ok: false, reason, state, events: [] }; }
  return applyResult(RuleSystem.execute(game, command), command, success);
}
function applyResult(result, command, success) {
  const silent = isAiTurn() && (state.viewer || ['SkipTurnAction', 'SetPolicy', 'SetCityProduction', 'SelectResearch', 'SetFormation', 'SetGuardOrder'].includes(command.type));
  if (!silent) {
    const sound=soundForResult(result,command,controller.playerId);
    const admin=['se-purchase','se-ui-confirm','se-muster','se-rest','se-growth','se-party-move'];
    if(!isAiTurn() || !admin.includes(sound)) void audio.play(sound);
  }
  if (!result.ok) {
    if (state.exploration?.pending && canAct()) hud.open('discovery');
    show(result.reason);return result;
  }
  if (command.type === 'EndTurn' || command.type === 'AdvanceChronicle' || command.type === 'MoveParty') directing = null;
  clearTargeting();
  const previousPlayer = controller.playerId, previous = state, beforeTasks = pendingActions;
  game=result.state;
  state=playerView(game);
  if(state.viewer) result={...result,state,events:result.events.filter(e=>personalEvent(state,e))};
  for (const e of result.events) if (e.type==='LevyReturned') destinations.delete(e.partyId);
  if(command.type==='Expedition'&&command.payload.action==='enter')destinations.delete(command.payload.partyId);
  if (isCrown(state) && state.gameResult && !previous.gameResult) {
    awards = recordVictory(state, collections[state.crown.version], storage);
    collections[state.crown.version] = awards.records;
  }
  if (command.type === 'SetPartyStance') destinations.delete(command.payload.partyId);
  if (state.unified?.orders && ['AttackParty','AttackCity','AssaultFrontier','UseAbility','RestParty'].includes(command.type))
    destinations.delete(command.payload.attackerPartyId??command.payload.partyId);
  if (command.type === 'MoveParty' && destinations.get(command.payload.partyId) === command.payload.path.at(-1)) destinations.delete(command.payload.partyId);
  if (viewerId() !== previousPlayer) {
    hud.close(false); contextKind = 'party'; controller.playerId = viewerId(); selectedCityId = state.kingdoms[controller.playerId].cityIds[0]; selectedPartyId = Object.values(state.parties).find(p => p.ownerId === controller.playerId && p.status === 'active'&&!p.deployment)?.id ?? null;
    selectedUnitId = state.parties[selectedPartyId]?.leaderUnitId ?? null; selectedEnemyId = null; selectedTileKey = state.parties[selectedPartyId]?.location ?? homeLocation();
    formationPanel.clear(); inspection.clear(); hoveredKey = null;
  }
  const completed = result.events.filter(e => ['TechnologyCompleted','DiscoveryCompleted'].includes(e.type) && e.kingdomId === controller.playerId).map(e => e.name ?? RULESET.technologies[e.technologyId].name);
  show(`${typeof success === 'function' ? success() : success}${completed.length ? ` 研究完了: ${completed.join('、')}` : ''}`); render();
  effects.play(state, previous, result.events, controller.playerId);
  const news = highlights(state, result.events, controller.playerId);
  news.unshift(...result.events.map(newsText).filter(Boolean));
  if(state.exploration?.pending && canAct())hud.open('discovery');
  if (awards?.fastest) news.push('最短勝利 ' + state.currentTurn + 'T');
  if (awards?.gained.length) news.push(awards.gained.map(id => HONOURS[id][0]).join('・'));
  if (news.length) {
    const notice = $('#achievement');
    notice.textContent = news.join('　·　'); notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice.hidden = true; }, state.gameResult ? 4000 : 2100);
  }
  if (isCrown(state) && !state.gameResult && previous.currentTurn !== state.currentTurn) {
    try {
      if (storage) {
        storage.setItem('kingdom-crown-auto', serializeGameState(state));
        $('#continue-crown').hidden = false;
      }
    } catch { show('自動保存できませんでした。ブラウザの空き容量を確認してください。'); }
  }

  scheduleAi();
  const newTurn = previous.currentTurn !== state.currentTurn;
  if (newTurn) resumeMarches();
  if (state.unified && canAct() && (newTurn || followAction(beforeTasks, pendingActions, command))) {
    focusRequested = isMapTask(pendingActions[0]);
    if (focusRequested) queueMicrotask(focusPending);
  }
  return result;
}
function cancelAi() { map.stopFocus(); focusRequested = false; runner.cancel(); clearTimeout(aiTimer); aiTimer = null; aiGeneration++; aiError = null; }
function scheduleAi() {
  if (aiTimer !== null || runner.pending || aiError || !isAiTurn()) return;
  if (state.scenarioId==='continent') {
    const stop=reason=>{aiError=reason;render();show('AIを停止しました。'+reason);};
    runner.run(game,owner=>{
      $('#active-kingdom').textContent=state.kingdoms[owner].name+'が行動中';
    },result=>{
      try {
        if (state.unified) {
          const before=state.chronicle.completed;
          const learned=result.state.chronicle.completed.filter(name=>!before.includes(name));
          chroniclePanel.message='第'+result.state.currentTurn+'ターン'+(learned.length?'　習得 '+learned.join('・'):'');
        }
        applyResult(result,result.command,aiActionMessage(result));
      }
      catch (error) { stop(error.message); }
    },stop);
    return;
  }
  const generation = aiGeneration;
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (generation !== aiGeneration || !isAiTurn()) return;
    try {
      const count = state.commandLog.filter(command => command.playerId === state.activePlayerId && command.turn === state.currentTurn).length;
      const result = executeAiStep(state, { forceEnd: count >= AI_TURN_COMMAND_LIMIT });
      if (!result.ok) throw new Error(result.reason);
      applyResult(result, result.command, aiActionMessage(result));
    } catch (error) { aiError = error.message; show(`AIを停止しました: ${aiError}`); render(); }
  }, isCrown(state) ? 65 : 180);
}
function aiActionMessage(result) {
  if (result.state.gameResult) return '対局が終了しました。結果と戦闘ログを確認できます。';
  const messages = {
    IssueEdict: '夕映王国が王令「' + EDICTS[result.command.payload.choice]?.name + '」を発動しました。',
    UseAbility: `AIが${ABILITIES[result.command.payload.abilityId]?.name ?? '能力'}を使いました。`,
    FoundCity: 'AIが開拓者を使って新しい都市を建設しました。',
    SetPolicy: 'AIが国是を選択しました。',
    SelectResearch: 'AIが研究対象を選択しました。',
    RestParty: 'AIが負傷した部隊の休養を開始しました。', RemoveCasualties: 'AIが戦闘不能者を部隊から離脱させました。',
    BombardParty: 'AIが都市から砲撃しました。', AttackCity: 'AIが都市を攻撃しました。', CaptureCity: 'AIが都市を占領しました。',
    EndTurn: 'AIの手番が終了しました。あなたの手番です。', AttackParty: 'AIが攻撃しました。戦闘ログで結果を確認できます。',
    ReinforceParty: 'AIが待機兵を既存部隊へ補充しました。', MergeParties: 'AIが隣接部隊を合流しました。',
    BuildBridge:'AIが川に橋を架けました。',LaunchShip:'AIが軍艦を進水させました。',
    MoveParty: 'AIが部隊を移動しました。', CreateParty: 'AIが待機Unitから増援部隊を編成しました。',
    SetCityProduction: `AIが${allItems[result.command.payload.itemId]?.name ?? '兵'}の生産を開始しました。`,
    PurchaseCityItem: `AIが${allItems[result.command.payload.itemId]?.name ?? '兵'}を購入しました。`,
  };
  return messages[result.command.type] ?? 'AIが行動しました。';
}
function renderAiActivity() {
  if(state.viewer) {
    $('#ai-activity').hidden=true;
    $('#ai-activity').textContent='';
    return;
  }
  const recent=[];
  let turn;
  for (let i=state.commandLog.length-1;i>=0;i--) {
    const cmd=state.commandLog[i];
    if (turn!==undefined && cmd.turn<turn) break;
    if (state.kingdoms[cmd.playerId]?.controllerType!=='ai') continue;
    turn=cmd.turn;
    recent.push(cmd);
  }
  const labels = { SetPolicy: '国是変更', IssueEdict: '王令', FoundCity: '都市建設', SelectResearch: '研究選択', BombardParty: '都市砲撃', RestParty: '休養', RemoveCasualties: '戦闘不能者の離脱', AttackCity: '攻城', CaptureCity: '都市占領', SetCityProduction: '生産設定', PurchaseCityItem: '購入', CreateParty: '増援編成', ReinforceParty: '補充', MergeParties: '合流', MoveParty: '移動', AttackParty: '攻撃' };
  const actions = Object.entries(labels).map(([type, label]) => {
    const count = recent.filter(command => command.type === type).length;
    return count ? `${label} ${count}回` : null;
  }).filter(Boolean);
  for (const d of Object.values(ABILITIES)) { const count = recent.filter(c => c.type === 'UseAbility' && c.payload.abilityId === d.id).length; if (count) actions.push(`${d.name} ${count}回`); }
  const walls = recent.filter(command => ['SetCityProduction', 'PurchaseCityItem'].includes(command.type) && command.payload.itemId === 'walls').length;
  if (walls) actions.push(`城壁発注 ${walls}回`);
  for (const item of Object.values(RULESET.items).filter(item => item.requiredTechnology || item.itemId === 'settler')) {
    const orders = recent.filter(command => ['SetCityProduction', 'PurchaseCityItem'].includes(command.type) && command.payload.itemId === item.itemId);
    const bought = orders.filter(command => command.type === 'PurchaseCityItem').length, produced = orders.length - bought;
    if (bought) actions.push(`${item.name}購入 ${bought}回`);
    if (produced) actions.push(`${item.name}生産予約 ${produced}回`);
  }
  $('#ai-activity').textContent = actions.length ? `AIの直近の手番（ターン ${turn}）：${actions.join(' · ')}` : '';
  $('#ai-activity').hidden = !actions.length;
}
function renderScenario() {
  $('#scenario-status').hidden = !state.scenarioObjective;
  renderAiActivity();
  const investmentStatus = $('#ai-infrastructure-status');
  investmentStatus.hidden = !Object.values(state.kingdoms).some(k => k.controllerType === 'ai' && k.aiPolicy === 'reinforcements');
  investmentStatus.textContent = hasInfrastructureAi(state)
    ? `施設投資AI: 生存兵${RULESET.aiInfrastructure.minimumCombatUnits}体以上・自国都市の${RULESET.aiInfrastructure.threatRange}ヘクス以内に敵軍なしで、解禁施設へ王国ごと全体ターン${RULESET.aiInfrastructure.ordersPerKingdomPerTurn}件まで投資します。城壁防御を優先し、購入後にGold${RULESET.aiRecruitment.goldReserve + RULESET.items.warrior.purchaseOptions.gold}以上を残します。`
    : '旧セーブの施設投資なしAIを維持しています。施設投資AIは新規の増援戦・都市争奪戦で利用できます。';
  const expansionStatus = $('#ai-expansion-status');
  expansionStatus.hidden = investmentStatus.hidden;
  expansionStatus.textContent = hasExpansionAi(state)
    ? `都市拡張AI: 生存兵${RULESET.aiExpansion.minimumCombatUnits}体以上・自国都市の安全を確認して、護衛付きで最大${RULESET.aiExpansion.maxCities}都市まで開拓します。開拓者は同時に1体、購入後Gold72以上を保持。敵軍・敵都市から3ヘクス以内を避け、危険時は退避を試みます。数値は暫定です。`
    : '旧セーブの開拓なしAIを維持しています。都市拡張AIは新規の増援戦・都市争奪戦で利用できます。';
  const result = state.gameResult;
  if (result) {
    $('#scenario-title').textContent = result.outcome === 'draw' ? '引き分け' : result.winnerId === controller.playerId ? '勝利' : '敗北';
    const reason = result.reason === 'cities-lost' ? '自国の最後の都市が陥落しました。' : result.reason === 'demon-king' ? state.kingdoms[result.winnerId].name+'が魔王を討伐しました。'
      : result.reason === 'turn-limit' ? '制限ターンに到達しました。'
      : result.reason === 'cities-controlled' ? (result.winnerId ? `${state.kingdoms[result.winnerId].name}が全都市を支配しました。` : '両国とも都市を失いました。')
      : result.winnerId ? `${state.kingdoms[result.winnerId].name}が敵部隊をすべて撃破しました。` : '両軍の部隊が全滅しました。';
    $('#scenario-detail').textContent = `${reason} ターン ${result.turn}で終了。地図・戦闘ログの確認とセーブができます。次の対局は「新規開始」から。`;
  } else if (state.chronicle && state.frontier) {
    $('#scenario-title').textContent='年代記　魔王討伐';
    $('#scenario-detail').textContent='ターン制限なし。「討伐」から封竜の迷宮と魔王城を攻略します。';
  } else {
    $('#scenario-title').textContent = aiError ? 'AIを停止しました' : isAiTurn() ? 'AIが行動中' : hasCityObjective(state) ? 'AIとの都市争奪戦' : state.scenarioId === 'ai-reinforcements' ? 'AIとの増援戦' : 'AIとの遭遇戦';
    const status = aiError ?? (isAiTurn() ? 'AIの手番中も地図の確認とセーブができます。' : hasCityObjective(state) ? (hasCityDefense(state) ? (hasCityRetaliation(state) ? '城壁と都市耐久を0にして占領します。都市は近接攻城に全体ターン1回反撃し、AIも脅威に応じて城壁を建設します。' : '反撃のない旧攻城ルールです。反撃と城壁建設AIを使う場合は新規開始してください。') : '旧ルールの都市争奪戦です。敵都市中心へ進入して占領します。攻城を使う場合は新規開始してください。') : state.scenarioId === 'ai-reinforcements' ? 'AIは都市で兵を生産・購入し、増援を編成します。ターン終了でAIが行動します。' : 'ターン終了でAIが行動します。');
    const goal = hasCityObjective(state) ? `全都市を支配すると勝利。部隊を失っても都市があれば継続します。${state.turnOrder.map(id => `${state.kingdoms[id].name} ${state.kingdoms[id].cityIds.length}都市`).join(' · ')}。` : '敵の全活動部隊を撃破すると勝利。都市・待機Unitは勝敗の対象外です。';
    $('#scenario-detail').textContent = `${goal}${state.scenarioObjective?.turnLimit ?? 40}ターン終了で引き分け。 ${status}`;
  }
  if (isCrown(state)) {
    if (!result && !aiError) $('#scenario-title').textContent = '王冠戦 · 三聖域の覇権';
    $('#scenario-detail').textContent = result ? (result.reason === 'demon-king' ? '魔王討伐' : result.reason === 'renown' ? '名声による決着' : result.reason === 'prosperity' ? '繁栄勝利' : '全都市制圧') + ' · 第' + result.turn + 'ターン' :
      revised(state) ? scenarios.crown.replace('魔王討伐でも即勝利です。','') : '名声24以上で単独首位、または全都市を占領すると勝利。30ターンで名声を比較します。';
  }
  if (state.scenarioId==='continent' && !result) {
    $('#scenario-title').textContent=aiError?'AIを停止しました':'大陸争覇';
    $('#scenario-detail').textContent=aiError??'全都市を制圧すると勝利。自国の都市をすべて失うと敗北。第120ターン終了で引き分けです。';
  }
  if (!result && state.frontier && (!state.chronicle || state.unified)) $('#scenario-detail').textContent+=' 「討伐」で魔王を倒しても勝利。';
  $('#ai-resume').hidden = !aiError || !isAiTurn();
}
function reject(message) { show(message); void audio.play('se-ui-error'); }
function selectParty(id, focus = true) {
  focusRequested = false;
  clearTargeting();
  const party = state.parties[id]; if (!party) return;
  contextKind = 'party';
  if (party.ownerId !== controller.playerId) {
    selectedEnemyId = id; selectedUnitId = party.leaderUnitId; selectedTileKey = party.location;
    void audio.play('se-ui-select'); render(); if (focus) map.focus(party.location); return;
  }
  if (selectedPartyId !== id) formationPanel.clear();
  selectedPartyId = id; selectedTileKey = destinations.get(id) ?? party.location;
  if (!party.unitIds.includes(selectedUnitId)) selectedUnitId = party.leaderUnitId;
  void audio.play('se-ui-select'); render(); if (focus) map.focus(party.location);
}
function selectUnit(id, focus = true) {
  focusRequested = false;
  const unit = state.units[id]; if (!unit) return;
  contextKind = unit.partyId ? 'party' : 'unit';
  if (unit.ownerId !== controller.playerId) {
    selectedEnemyId = unit.partyId; selectedUnitId = id; selectedTileKey = unit.location;
    void audio.play('se-ui-select'); render(); if (focus) map.focus(unit.location); return;
  }
  if (selectedPartyId !== unit.partyId) formationPanel.clear();
  selectedUnitId = id; selectedPartyId = unit.partyId; selectedTileKey = unit.location;
  void audio.play('se-ui-select'); render(); if (focus) map.focus(unit.location);
}
function deselect() {
  focusRequested = false;
  clearTargeting();
  contextKind = 'tile'; selectedPartyId = null; selectedUnitId = null; selectedEnemyId = null; formationPanel.clear();
  void audio.play('se-ui-cancel'); show('部隊・Unitの選択を解除しました。セルはクリックで確認できます。'); render();
}
function createParty(unitIds, location) {
  const result = run(controller.createParty(state, unitIds, location), '部隊を編成しました');
  if (result.ok) { inspection.clear(); selectParty(result.events.find((e) => e.type === 'PartyCreated').partyId); }
  return result;
}
function moveTo(key) {
  const party = state.parties[selectedPartyId];
  contextKind = 'party';
  if (!party || party.ownerId !== controller.playerId) return reject('先に自国のユニットか部隊を選択してください。');
  if(state.world.tiles[key]?.hidden)return reject('未探索です。手前のマスまで部隊を進めてください。');
  const water=state.world.tiles[key]?.water;
  if (water==='river') return reject('浅瀬か橋を使います。工学を習得すると「橋・海軍」で架橋できます。');
  if (water==='sea'&&!researched(state,party.ownerId,'測量と造船')) return reject('「測量と造船」を習得してから海に移動してください。');
  if (water!=='sea'&&vesselOf(state,party)) return reject('軍艦は海だけを移動します。');
  const route = getReachablePartyPaths(state, party).get(key);
  const blocked=frontierEntryError(state,party,key);
  if (blocked) return reject(blocked);
  if (!route) return reject(key === party.location ? '部隊の現在位置です。' : '移動できません。残り移動力・地形・他部隊の占有を確認してください。');
  destinations.delete(party.id);
  const result = run(controller.moveParty(state, party.id, route.path), `${partyName(party,state)}を移動しました（移動力 ${route.cost}）`);
  if (result.ok) { hoveredKey=null; selectedTileKey = key; render(); }
}
function drawMap() {
  if (state !== intelState || intelParty !== selectedPartyId || !intel) {
    intel = mapIntel(state, controller.playerId, selectedPartyId, danger);
    if (state.unified?.orders && canAct()) {
      const p=state.parties[selectedPartyId];
      const overlay=targetArea(state,p,controller,targeting);
      Object.assign(intel,overlay);
    }
    intelState = state; intelParty = selectedPartyId;
  }
  $('#navy-open').hidden=!state.world.geographyVersion;
  $('#navy-open').disabled=isAiTurn();
  viewPicker.hidden = !state.world.landVersion;
  grid.hidden=!state.unified || viewPicker.value!=='storybook';
  const rally=hud.view==='reorganization'?reorganization:null;
  map.setState(state, { rallyTargets:rally?.targets, rallyPicks:rally?.picks, showGrid:grid.getAttribute('aria-pressed')==='true', targeting, worked:nextWork, yieldMode:$('#yield-mode').value, landView:$('#land-view').value, march:hoverMarch??march, intel, cityMode: contextKind === 'city', playerId: controller.playerId, selectedCityId: currentCity()?.id ?? null, selectedPartyId, selectedUnitId, selectedTileKey, hoveredKey, reachable, targetPartyId: selectedEnemyId, candidates: new Set(getTerritoryCandidates(state, currentCity()).map((t) => t.key)) });
}
function renderInspection() {
  inspection.render({ state, playerId: controller.playerId, cityId: currentCity()?.id ?? null, tileKey: selectedTileKey, unitId: selectedUnitId, partyId: selectedPartyId, reachable });
  renderCapture();
  const tile = state.world.tiles[selectedTileKey], route = reachable.get(selectedTileKey);
  const target=frontierTarget(state,selectedTileKey);
  $('#map-selection-name').textContent = tile ? `${tile.hidden?'未探索':state.exploration?.huts[tile.key]?.kind??target?.enemy??target?.name??landName(tile)} (${tile.q}, ${tile.r}, ${tile.s})` : 'セルを選択してください';
  const party = state.parties[selectedPartyId];
  march = canAct() && (isCrown(state)||state.frontier) && contextKind === 'party' && party?.ownerId === controller.playerId && !route
    ? planMarch(state, party, selectedTileKey) : null;
  $('#march').hidden = !march;
  if (march) {
    $('#march').disabled = !march.prefix.length && !state.unified?.orders;
    $('#march').textContent = march.prefix.length ? '進軍 · 到着まで' + march.turns + '手番' : '次の手番から進軍';
    $('#march').title = '現在の地形と部隊配置で予測。今の手番で進める所まで移動します。';
    $('#march').onclick = () => { if (march) startMarch(party,selectedTileKey,march); };
  }
  const order = !targeting && canAct() && contextKind === 'party' && quickOrder(state, state.parties[selectedPartyId], selectedTileKey, controller);
  $('#battle-summary').hidden = !order;
  if (order) {
    $('#battle-heading').textContent = order.label;
    $('#battle-impact').textContent = order.impact;
    $('#battle-go').textContent = order.action;
    $('#battle-go').onclick = () => run(order.build(), order.label + 'を実行しました。');
  }
  const ids = canAct() ? recruitsAt(state, controller.playerId, selectedTileKey) : [];
  $('#quick-form').hidden = ids.length === 0;
  $('#quick-form').textContent = '待機 ' + ids.length + '体を編成';
  $('#quick-form').onclick = () => createParty(ids, selectedTileKey);
  const bridge=$('#bridge-build');
  bridge.hidden=!canAct()||tile?.water!=='river'||contextKind!=='party'||!party;
  if(!bridge.hidden) {
    const data={partyId:party.id,tileKey:tile.key};
    const error=bridgeError(state,controller.playerId,data);
    bridge.disabled=!!error;
    bridge.textContent='架橋 · 金貨 '+bridgePrice;
    bridge.title=error||'架橋すると部隊の行動が終了します';
    bridge.onclick=()=>issueMaritime('BuildBridge',data,'橋が完成しました。全国家が渡れます。');
  }
  const move=tile?.water==='sea'&&!atSea(state,party)?'乗船':transported(state,party)&&tile?.land?'上陸':'ここへ移動';
  $('#map-move').disabled = !route; $('#map-move').textContent = route ? move+' · 移動力 '+route.cost : 'ここへ移動';
}
function updateHover() {
  previewFieldOrder();
  const tile = state.world.tiles[hoveredKey];
  if(tile?.hidden){$('#tile-info').textContent='未探索　部隊を近づけると地形がわかります';return;}
  if(tile&&state.faith&&viewPicker.value==='beliefs'&&!tile.water&&tile.terrainId!=='void'){
    $('#tile-info').textContent=fieldInfo(state,tile);return;
  }
  const hut=state.exploration?.huts[hoveredKey];
  if(hut){$('#tile-info').textContent=hut.kind+(hut.choice?'　◆ 選択イベント':'　訪問報酬')+'　部隊で通過して訪問';return;}
  const realm=siteAt(state,hoveredKey);
  if (realm) {
    $('#tile-info').textContent=siteName(realm)+(realm.kind==='port'?'　自由都市・選択で交渉':'　自然遺産・通過で発見、駐留で収入');
    return;
  }
  if (tile && state.frontier) {
    const summary=describeFrontier(state,tile.key,controller.playerId);
    if (summary || inWaste(state,tile.key)) {
      $('#tile-info').textContent=summary ? summary+'　選択で討伐' : '魔境　'+(frontierEntryError(state,state.parties[selectedPartyId],tile.key)??'踏破可能');
      return;
    }
  }
  const site = isCrown(state) && SITES.find(s => s.key === hoveredKey);
  if (site) {
    const forces = intel?.crown?.controls[SITES.indexOf(site)].force;
    $('#tile-info').textContent = site.name + '　' + site.gift + ' ／ 名声 +1、連続3回ごとに +' + (revised(state) ? 2 : 3) +
      (forces ? '　周辺戦力 ' + forces['kingdom-1'] + ' 対 ' + forces['kingdom-2'] : '');
    return;
  }
  if (tile?.water) {
    const ship=vesselOf(state,state.parties[selectedPartyId]);
    const knows=researched(state,controller.playerId,'測量と造船');
    $('#tile-info').textContent=({
      ford:'浅瀬 ／ 渡河可能・移動力2',
      river:'川 ／ 浅瀬か橋で渡河。「工学」で架橋できます',
      bridge:'橋 ／ 全国家が移動力1で渡河・建設国 '+state.kingdoms[tile.builderId]?.name,
      sea:ship?'海 ／ 軍艦で航行・移動力1':knows?'海 ／ 乗船と上陸は各2・海上移動は1':'海 ／ 「測量と造船」で乗船と軍艦の建造を解禁'
    })[tile.water];
    return;
  }
  if (tile && (tile.land || $('#yield-mode').value!=='off')) {
    const district=districtAt(state,tile.key);
    const name=district || landName(tile)+(tile.land?' · '+geology[tile.land.geology].name:'');
    const output=amounts(tileYields(state,tile,district));
    $('#tile-info').textContent = name+' ／ '+(output==='加算なし'?'産出なし':output)+' ／ 移動 '+(terrainMovementCost(tile) ?? '不可');
    return;
  }
  $('#tile-info').textContent = tile ? `${landName(tile)} (${tile.q}, ${tile.r}, ${tile.s}) · ${reachable.has(tile.key) ? `移動力 ${reachable.get(tile.key).cost}で到達可能` : `進入コスト ${terrainMovementCost(tile) ?? '通行不可'}`} · クリックで詳細` : window.matchMedia('(pointer: coarse)').matches ? 'タップで詳細・ドラッグで移動' : '左クリック：セル・駒を確認 ／ 右クリック：選択部隊を移動 ／ ドラッグ：地図を移動';
}
function stat(name, value) {
  const node = document.createElement('div'); node.className = 'stat';
  const label = document.createElement('small'), number = document.createElement('b'); label.textContent = labels[name]; number.textContent = value;
  node.append(assets.icon(assetId(name)), label, number); return node;
}
function openPartyDetails(id) {
  selectParty(id, false);
  hud.open('party');
}

function renderRoster() {
  const root = $('#unit-roster'); root.replaceChildren();
  const append = (text, attribute, id, selected, onClick) => {
    const button = document.createElement('button'); button.className = 'secondary roster-entry'; button.textContent = text; button.dataset[attribute] = id;
    const u = state.units[state.parties[id]?.leaderUnitId ?? id];
    if (u) button.prepend(assets.icon('unit-'+u.typeId));
    button.setAttribute('aria-pressed', String(selected)); button.onclick = onClick;
    if (attribute === 'selectParty') {
      const row = document.createElement('div'), details = document.createElement('button');
      row.className = 'party-roster-row';
      details.textContent = '詳細'; details.dataset.partyDetails = id;
      details.setAttribute('aria-label', partyName(state.parties[id],state) + 'の詳細');
      details.onclick = () => openPartyDetails(id);
      row.append(button, details); root.append(row);
    } else root.append(button);
  };
  for (const party of Object.values(state.parties).filter((p) => p.ownerId === controller.playerId&&!p.deployment)) append(`${partyName(party,state)}${party.stance ? '（'+stanceStatus(state,party)+'）' : party.restOrder ? '（休養中）' : ''}${party.status === 'defeated' ? '（敗北記録・占有なし）' : ''} · ${party.unitIds.length}体 · 移動 ${party.movementRemaining}/${party.movementMaximum} · (${party.location})`, 'selectParty', party.id, selectedPartyId === party.id, () => selectParty(party.id));
  for (const unit of Object.values(state.units).filter((u) => u.ownerId === controller.playerId && !u.partyId)) append(`${isActiveUnit(unit) ? '待機' : '戦闘不能の記録'} ${unitName(unit)} ${unit.id} · HP ${unit.currentHp}/${unit.maxHp} · (${unit.location})`, 'selectUnit', unit.id, selectedUnitId === unit.id, () => selectUnit(unit.id));
  for(const p of Object.values(state.parties).filter(p=>p.deployment&&p.ownerId===controller.playerId)){
    const r=state.chronicle.dungeon.runs[p.id];
    append(partyName(p,state)+' · '+(r?'遠征中　地下'+r.floor+'階':'地上復帰待ち')+' · '+p.unitIds.length+'人　迷宮へ', 'openExpedition',p.id,false,()=>openExpeditions(r?p.id:'lobby'));
  }
  if (!root.childNodes.length) root.textContent = 'Unitがいません。都市でUnitを生産・購入してください。';
}
function selectCity(id, focus = true) {
  focusRequested = false;
  if (!state.kingdoms[controller.playerId].cityIds.includes(id)) return;
  contextKind = 'city'; selectedCityId = id; selectedTileKey = currentCity().centerHex; hoveredKey = null; inspection.clear();
  render(); if (focus) map.focus(selectedTileKey); show(`${currentCity().name}を操作します。生産・購入・領土取得はこの都市が対象です。`);
  void audio.play('se-ui-select');
}
function renderCityDetails(city) {
  const projected = isCrown(state) || !!state.world.landVersion || !!state.chronicle;
  $('#yield-heading').textContent = projected ? '次ターンの予測産出' : 'ターン精算時の産出';
  $('#development-panel').hidden = $('#development-impact').hidden = !city || !state.world.landVersion;
  renderWorkers($('#worker-panel'),state,city,canAct(),payload=>{
    run(command('SetWorkPriority',controller.playerId,state.currentTurn,payload,controller.nextId(state)),
      payload.priority?'作業先を優先指定しました':'優先指定を解除しました');
  },key=>{
    selectedTileKey=key; renderInspection(); map.focus(key); drawMap(); hud.open('cell');
  });
  const selector = $('#city-select'); selector.replaceChildren(); selector.disabled = !city;
  if (!city) {
    $('#city-territory').textContent = '都市を所有していません。'; $('#production-city').textContent = '生産・購入できる都市がありません。';
    $('#city-yield-details').replaceChildren(); return;
  }
  for (const id of state.kingdoms[controller.playerId].cityIds) {
    const option = document.createElement('option'); option.value = id; option.textContent = state.cities[id].name; option.selected = id === city.id; selector.append(option);
  }
  const territory = getCityTerritoryTiles(state,city);
  $('#city-territory').textContent = `所属領土 ${territory.length}セル · ${projected ? '次回の作業' : '収集時の作業'} ${city.workedTiles.length}セル`;
  $('#production-city').textContent = `${city.name}の生産・購入`;
  const root = $('#city-yield-details'); root.replaceChildren();
  const add = (tag, text, className) => { const element = document.createElement(tag); element.textContent = text; if (className) element.className = className; root.append(element); return element; };
  const describe = values => Object.entries(values ?? {}).filter(([, value]) => value !== 0).map(([name, value]) => `${labels[name] ?? name} ${value > 0 ? '+' : ''}${value}`).join(' · ') || '産出なし';
  const project=state.realms?.projects[city.id];
  if (project) {
    const part=wonderShare(state,city.id,city.yieldSummary.production);
    add('p',wonders[project.id].name+'に生産 '+part+' ／ 通常生産 '+(city.yieldSummary.production-part),'city-yield-total');
  }
  const breakdown = city.lastYieldBreakdown;
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!record(breakdown) || !Array.isArray(breakdown.tiles) || !Array.isArray(breakdown.buildings) || !record(breakdown.center) || !record(breakdown.total)) {
    add('p', '産出内訳の記録がありません。次の収集後に表示します。', 'hint');
    add('p', `収集合計: ${describe(city.yieldSummary)}`, 'city-yield-total');
    return;
  }
  const collected = breakdown.tiles;
  add('p', projected ? '次の精算で作業する予定のタイルです。領土と人口が変わると作業先も変わります。' : '作業先は自動で選びます。表示は収集時の記録です。取得した領土や建物、増えた人口は次のターンの収集に反映されます。', 'hint');
  add('h3', projected ? '次の精算の作業タイル' : '収集時の作業タイル');
  for (const entry of collected) {
    const button = add('button', `${state.world.tiles[entry.tileKey]?.land ? landName(state.world.tiles[entry.tileKey]) : RULESET.terrain[entry.terrainId]?.name ?? entry.terrainId} (${entry.tileKey}) · ${describe(entry.yields)}`, 'secondary city-work-tile');
    button.type = 'button'; button.dataset.workedTile = entry.tileKey;
    button.onclick = () => { selectedTileKey = entry.tileKey; renderInspection(); drawMap(); map.focus(entry.tileKey); };
  }
  if (!collected.length) add('p', '作業タイルなし', 'hint');
  add('h3', 'その他の産出');
  add('p', `都市中心の固定産出: ${describe(breakdown.center)}`, 'city-yield-line');
  for (const entry of breakdown.buildings ?? []) add('p', `${allItems[entry.buildingId]?.name ?? entry.buildingId}: ${describe(entry.yields)}`, 'city-yield-line');
  const accounted = Object.fromEntries(Object.keys(city.yieldSummary).map(key => [key, (breakdown.center?.[key] ?? 0) + [...collected, ...(breakdown.buildings ?? [])].reduce((sum, entry) => sum + (entry.yields?.[key] ?? 0), 0)]));
  const modifiers = Object.fromEntries(Object.entries(city.yieldSummary).map(([key, value]) => [key, value - accounted[key]]));
  if (Object.values(modifiers).some(value => value !== 0)) add('p', `産出補正: ${describe(modifiers)}`, 'city-yield-line');
  if (revised(state)) {
    const rates = council(state,state.kingdoms[city.ownerId]);
    add('p', '国是と人心による補正　食料 +' + rates.food + '、生産 ' + (rates.production >= 0 ? '+' : '') + rates.production,'city-yield-line');
  }
  add('p', `${revised(state) ? '都市の基礎産出' : projected ? '次の精算の合計' : '収集合計'}: ${describe(city.yieldSummary)}`, 'city-yield-total');
}

function captureTarget() { return state.cities[state.world.tiles[selectedTileKey]?.cityId] ?? state.cities[state.world.tiles[state.parties[selectedPartyId]?.location]?.cityId]; }
function renderCapture() {
  $('#capture-panel').hidden = !hasCityObjective(state);
  const city = captureTarget(), validity = validateCaptureCity(state, controller.playerId, selectedPartyId, city?.id);
  siegePanel.render(state, controller.playerId, selectedPartyId, city?.id, canAct());
  $('#capture-site').textContent = city ? `${city.name} · ${state.kingdoms[city.ownerId].name} · (${city.centerHex})` : '敵都市の中心を選択してください。';
  $('#capture-city').disabled = !canAct() || !validity.ok;
  $('#capture-status').textContent = validity.ok ? '攻撃回数1を使い、移動・攻撃・割り込みを終了します。人口・建物・領土を引き継ぎ、生産予約と進捗は解除します。収入は全プレイヤーの行動後のターン精算からです。' : validity.reason;
}
$('#capture-city').onclick = () => {
  const result = run(controller.captureCity(state, selectedPartyId, captureTarget()?.id), '都市を占領しました。');
  if (result.ok) { selectCity(result.events.find(event => event.type === 'CityCaptured').cityId); show(state.gameResult ? '全都市を支配し、対局が終了しました。' : '都市を占領しました。収入は全プレイヤーの行動後のターン精算からです。'); }
};

function renderFounding() {
  const party = state.parties[selectedPartyId], selector = $('#founding-settler');
  const settlers = party?.ownerId === controller.playerId ? party.unitIds.map(id => state.units[id]).filter(unit => unit.typeId === 'settler') : [];
  $('#founding-panel').hidden = !settlers.length;
  const selected = settlers.some(unit => unit.id === selectedUnitId) ? selectedUnitId : selector.value;
  selector.replaceChildren();
  for (const unit of settlers) {
    const option = document.createElement('option'); option.value = unit.id; option.textContent = `${unitName(unit)} ${unit.id} · HP ${unit.currentHp}/${unit.maxHp}`; selector.append(option);
  }
  if (settlers.some(unit => unit.id === selected)) selector.value = selected;
  if (!settlers.length) return;
  const validity = validateFoundCity(state, controller.playerId, party.id, selector.value);
  $('#founding-site').textContent = `建設地点: 部隊の現在地 (${party.location})。既存都市から${RULESET.founding.minimumCityDistance}ヘクス以上離れた未所有の土地に建設できます。`;
  $('#found-city').disabled = !canAct() || !validity.ok;
  $('#founding-status').textContent = validity.ok ? '開拓者1体を消費し、同行部隊の行動を終了します。新都市は人口1で始まり、収入はターン終了後の精算からです。' : validity.reason;
}

function render() {
  const k = state.kingdoms[controller.playerId], city = currentCity();
  selectedCityId = city?.id ?? null; $('#focus-city').disabled = !city;
  const projectedCity = forecastCity(state,city);
  nextWork = projectedCity?.workedTiles ?? [];
  renderCityDetails(projectedCity);
  document.body.classList.toggle('chronicle',!!state.chronicle);
  $('#open-catalogue').hidden = !state.chronicle || !city;
  $('#save').textContent = state.chronicle && !state.unified ? '年代記をセーブ' : 'セーブ';
  $('#hud-view-select').querySelector('[value="research"]').textContent = state.unified ? '研究・魔力・文化／建設・迷宮' : state.chronicle ? '年代記　発展・建設・迷宮' : '研究';
  if (state.chronicle) { if (hud.view === "research") chroniclePanel.render(state,city); }
  else {
    $('#research-panel').onclick=null;
    researchPanel.render(state, controller.playerId, canAct());
  }
  bombardmentPanel.render(state, controller.playerId, city?.id, selectedEnemyId, canAct());
  musterPanel.render(state,city,canAct());
  $('#production-queue').hidden=!!city?.production.muster;
  productionQueue.render(state, city, controller.playerId, canAct() && !city?.production.muster);
  $('#city-defense').textContent = cityDefenseLabel(state, city); $('#city-defense').hidden = !hasCityDefense(state) || !city;
  if (!state.parties[selectedPartyId]||state.parties[selectedPartyId].deployment) selectedPartyId = null;
  if (state.parties[state.units[selectedUnitId]?.partyId]?.deployment)selectedUnitId=null;
  if (!state.units[selectedUnitId]) selectedUnitId = null;
  if (!state.world.tiles[selectedTileKey]) selectedTileKey = homeLocation();
  const party = state.parties[selectedPartyId];
  reachable = party?.ownerId === controller.playerId && canAct() ? getReachablePartyPaths(state, party) : new Map();
  $('#active-kingdom').textContent = state.gameResult ? '対局終了' : `${state.kingdoms[state.activePlayerId].name}の手番${isAiTurn() ? '（AI）' : ''}`;
  const pending = turnTasksPanel.render(state, controller.playerId, canAct());
  pendingActions = pending;
  $('#end-turn').disabled = !canAct() || pending.length > 0;
  $('#end-turn').textContent = !canAct() ? (state.gameResult ? '対局終了' : '他プレイヤー・NPCの行動中') : pending.length ? `未処理 ${pending.length}件` : 'ターンを終了 →';
  const job = city && productionForecast(city, undefined, state)[0], study = researchForecast(k, state);
  const eta = t => t === null ? '停止' : 'あと' + t + 'T';
  $('#work-outlook').hidden = !city;
  $('#work-outlook').textContent = city ? city.name + '　' + (job ? allItems[job.itemId].name + ' · ' + eta(job.turns) : '生産を選択') : '';
  $('#frontier-open').hidden=!state.frontier;
  for (const line of document.querySelectorAll('.hunt-rules')) line.hidden=!state.frontier;
  $('#hud-view-select [value="frontier"]').hidden=!state.frontier;
  $('#frontier-open').textContent=state.gameResult?.reason==='demon-king'?'魔王討伐':state.frontier && (state.frontier.foes.length||state.exploration?.roamers.length||state.exploration?.camps.length)?'討伐 '+(state.frontier.foes.length+(state.exploration?.roamers.length??0)+(state.exploration?.camps.length??0)):'討伐';
  $('#exp-open').hidden=!state.chronicle;
  if(state.chronicle){
    const fleet=runs(state),pending=fleet.filter(r=>needsOrders(state,r)).length;
    $('#exp-open').textContent='遠征 '+fleet.length+'/'+capacity(state)+(pending?' 要'+pending:'');
    $('#exp-open').title='遠征一覧　要指示 '+pending+'隊';
  }
  $('#study-outlook').hidden = !k.research && !state.chronicle;
  $('#study-outlook').textContent = state.chronicle ? '発展 ' + state.chronicle.completed.length + '/90 · ' + Object.values(state.chronicle.goals).filter(Boolean).length + '系統進行中' : study ? RULESET.technologies[k.research.currentTechnologyId].name + ' · ' + eta(study.turns) :
    k.research?.completedTechnologyIds.length === Object.keys(RULESET.technologies).length ? '全研究完了' : '研究を選択';
  renderScenario();
  renderCrown(state, controller.playerId, canAct(), key => {
    hud.close(false); directing = null; selectedTileKey = key; hoveredKey = null;
    contextKind = selectedPartyId ? 'party' : 'tile'; render(); map.focus(key);
  }, choice => {
    const result = run(issueEdict(controller.playerId, state.currentTurn, choice, controller.nextId(state)), EDICTS[choice].name + 'を発動しました。');
    if (result.ok) hud.close();
  }, collections[state.crown?.version ?? 2], awards, assets, key => {
    run(setPolicy(controller.playerId, state.currentTurn, key, controller.nextId(state)), '国是を「' + policies[key].name + '」に定めました。');
  });
  const continent=state.scenarioId==='continent';
  $('#items-open').hidden=$('#city-items').hidden=$('#hud-view-select [value="items"]').hidden=!state.inventory;
  $('#items-open').title='所持品をユニット・施設に配置';
  $('#faith-open').hidden=$('#hud-view-select [value="faith"]').hidden=!state.faith;
  $('#discovery-open').hidden=$('#hud-view-select [value="discovery"]').hidden=!state.exploration;
  $('#discovery-open').textContent=state.exploration?.pending?'選択！':'探索';
  $('#realms-open').hidden=$('#hud-view-select [value="realms"]').hidden=!state.realms;
  $('#hud-view-select [value="continent"]').hidden=!continent;
  if (continent) {
    $('#crown-center').textContent='大陸情勢';
    $('#crown-score').dataset.hudOpen='continent';
    $('#crown-score').setAttribute('aria-label','大陸情勢');
  }
  $('#turn').textContent = state.currentTurn; $('#seed').textContent = `固定シード ${state.seed} · ${Object.keys(state.world.tiles).length}セル`;
  $('#city-name').textContent = city?.name ?? '所有都市なし'; $('#population').textContent = city ? `人口 ${city.population}` : '';
  $('#plan-icon').replaceChildren(assets.icon('building-monument', 'unit-art'));
  $('#resources').replaceChildren(...Object.entries({ ...k.stockpiles, science: k.progress.science, culture: k.progress.culture }).map(([name, value]) => stat(name, value)));
  $('#military').textContent = k.derived.militaryPower; $('#governance').textContent = k.derived.governanceCapacity; $('#load-value').textContent = k.derived.governanceLoad;
  if (city) {
    const rates = revised(state) ? council(state,k) : null;
    const yields = { ...projectedCity.yieldSummary };
    if (rates) {
      yields.food += rates.food;
      yields.production = Math.max(0,yields.production + rates.production);
    }
    $('#yields').replaceChildren(...Object.entries(yields).map(([name, value]) => { const node = document.createElement('span'); node.append(assets.icon(assetId(name)), `${labels[name]} +${value}`); return node; }));
    if (state.world.landVersion) {
      $('#city-development').value = policyFor(city);
      $('#city-development').disabled = !canAct();
      renderDevelopment($('#development-note'), $('#development-impact'), state, projectedCity, yields, rates);
    }
    const foodCost = growthCost(city);
    $('#food-label').textContent = `${city.foodStorage} / ${foodCost}`; $('#food-bar').style.width = `${Math.min(100, city.foodStorage / foodCost * 100)}%`;
    $('#culture-label').textContent = `${city.localCultureProgress} / ${RULESET.cultureExpansionCost}`; $('#culture-bar').style.width = `${Math.min(100, city.localCultureProgress / RULESET.cultureExpansionCost * 100)}%`;
    $('#city-art').replaceChildren(assets.icon('building-city', 'unit-art')); $('#buildings').replaceChildren();
    for (const id of city.buildings) {
      const label=document.createElement('span');
      label.append(assets.icon('building-'+id),allItems[id].name+'建設済み');
      $('#buildings').append(label);
    }
    const item = city.production.currentItemId && allItems[city.production.currentItemId];
    $('#production-status').textContent = item ? `${item.name}: ${city.production.progressByItem[item.itemId] ?? 0} / ${item.productionCost}` : '生産対象を選択してください';
  } else {
    for (const id of ['yields', 'buildings', 'city-art']) $(`#${id}`).replaceChildren();
    $('#food-label').textContent = '—'; $('#culture-label').textContent = '—';
    $('#food-bar').style.width = '0%'; $('#culture-bar').style.width = '0%';
    $('#production-status').textContent = '所有都市なし';
  }
  document.querySelectorAll('[data-produce]').forEach(button=>{
    const item=allItems[button.dataset.produce], row=button.closest('.production-item');
    const estimate=city && productionForecast(city,[item.itemId],state)[0].turns;
    button.textContent=estimate?'生産 '+estimate+'T':'生産';
    button.setAttribute('aria-label',item.name+'を生産');
    row.querySelector('.production-item-name').replaceChildren(
      assets.icon((item.category==='unit'?'unit-':'building-')+item.itemId,'unit-art'),item.name);
    renderEffect(row.querySelector('.production-effect'),city && productionEffect(state,city,item.itemId));
  });
  $('#party-status').replaceChildren();
  if (party) {
    const ship=transported(state,party)?'輸送船':vesselOf(state,party)?state.units[party.leaderUnitId].typeId:null;
    $('#party-status').append(assets.icon(`unit-${ship??state.units[party.leaderUnitId]?.typeId??'warrior'}`, 'unit-art'), (ship?ship+' · '+partyName(party,state):`${partyName(party,state)} · ${party.unitIds.length}体`) + (revised(state) ? ' · 士気 ' + party.morale : '')); $('#party-detail').textContent = `HP ${party.unitIds.reduce((n,id) => n + state.units[id].currentHp, 0)} · 移動力 ${party.movementRemaining}/${party.movementMaximum} · 攻撃回数 ${party.attacksRemaining}/${party.attacksMaximum}`; }
  else { $('#party-status').textContent = selectedUnitId ? `${unitName(state.units[selectedUnitId])} ${selectedUnitId} · ${isActiveUnit(state.units[selectedUnitId]) ? '待機中' : '戦闘不能の記録'}` : '部隊・Unitを選択してください'; $('#party-detail').textContent = '地図の駒または上の一覧から選べます。'; }
  if (party?.stance) $('#party-status').append(' · ' + stanceStatus(state, party));
  if (!party && selectedUnitId) $('#party-status').prepend(assets.icon('unit-'+state.units[selectedUnitId].typeId,'unit-art'));
  $('#deselect-party').disabled = !party && !selectedUnitId; $('#focus-party').disabled = !party && !selectedUnitId;
  $('#map-mode').textContent = party ? `${partyName(party,state)} 選択中` : selectedUnitId ? '待機Unit 選択中' : 'セル確認';
  renderFounding(); renderRoster(); formationPanel.render(state, party); partyCare.render(state, party, controller.playerId); abilityPanel.render(state, party, controller.playerId, canAct()); reorganization.render(state, party, controller.playerId); renderInspection(); updateHover(); drawMap();
  combatPanel.render(state, selectedPartyId, selectedEnemyId, controller.playerId);
  const soundtrack=musicForState(state, state.parties[selectedEnemyId]?.status === 'active');
  void audio.setMusic(soundtrack);
  $('#music-name').textContent = soundtrack ? '戦場の曲　' + SCORE_BANK[soundtrack].title : '対局終了';
  document.querySelectorAll('[data-produce],[data-buy]').forEach(button => { const id = button.dataset.produce ?? button.dataset.buy; const reason = itemResearchError(state, controller.playerId, id, city); button.hidden = id === 'walls' && !hasCityDefense(state) || !!allItems[id].requiredTechnology && !hasResearch(state) && !state.chronicle; button.title = reason ?? ''; button.disabled = button.hidden || !city || !canAct() || !!reason || !!(button.dataset.produce && city.production.muster) || allItems[id].category === 'building' && city.buildings.includes(id); });
  document.querySelectorAll('.production-item').forEach(row => { row.hidden = [...row.querySelectorAll('button')].every(button => button.hidden); });
  renderHud();
}

function renderHunt() {
  const inspect = key=>{
    selectedTileKey=key; contextKind=selectedPartyId?'party':'tile';
    renderInspection(); drawMap(); renderHud(); map.focus(key);
    $('#hud-drawer-body').scrollTop=0;
  };
  renderFrontier($('#frontier-panel'),state,controller.playerId,selectedPartyId,selectedTileKey,{
    canAct:canAct(),inspect,
    loot:()=>{
      Object.assign(bag,newBag(),{tab:'vault',group:'宝物'});
      hud.open('items');
    },
    locate:key=>{hud.close(false);inspect(key);},
    choose:(id,key)=>{selectParty(id,false);inspect(key);},
    march:(id,route,key)=>{
      selectParty(id,false);
      const r=run(controller.moveParty(state,id,route.prefix),'討伐目標へ進軍しました。');
      if (!r.ok) return;
      const goal=route.steps.at(-1).key;
      destinations.delete(id);
      if (state.parties[id].location!==goal) destinations.set(id,goal);
      inspect(key);
      map.focus(state.parties[id].location);
    },
    attack:(partyId,tileKey,ward,shortcut)=>{
      selectParty(partyId,false);
      selectedTileKey=tileKey;
      const r=run(command('AssaultFrontier',controller.playerId,state.currentTurn,{partyId,tileKey,ward,shortcut},controller.nextId(state)),'討伐を実行しました。');
      if (!r.ok) return;
      destinations.delete(partyId);
      if (!state.gameResult && state.frontier.siege?.stage===3 && tileKey===state.frontier.vault && frontierTarget(state,state.frontier.castle)) selectedTileKey=state.frontier.castle;
      render(); map.focus(tileKey);
      if(r.events.some(e=>e.treasureId))$('#hud-drawer-body').scrollTop=0;
    },
  });
}
function renderHud() {
  if(hud.view==='items')renderItems($('#items-panel'),state,bag,{
    enabled:canAct()&&!state.exploration?.pending,
    issue:(type,payload,notice)=>{
      const r=run(command(type,controller.playerId,state.currentTurn,payload,controller.nextId(state)),notice);
      if(r.ok&&['PlaceItem','UseItem'].includes(type))$('#hud-drawer-body').scrollTop=0;
    }
  });
  if(hud.view==='faith')renderFaith($('#faith-panel'),state,{
    canAct:canAct(),showing:viewPicker.value==='beliefs',
    issue:(type,payload,notice)=>run(command(type,controller.playerId,state.currentTurn,payload,controller.nextId(state)),notice),
    map:()=>{viewPicker.value=viewPicker.value==='beliefs'?'storybook':'beliefs';drawMap();renderHud();}
  });
  if (hud.view==='discovery') renderDiscovery($('#discovery-panel'),state,state.parties[selectedPartyId],{
    choose:(tileKey,gift)=>{
      const r=run(command('ChooseGift',controller.playerId,state.currentTurn,{tileKey,gift},controller.nextId(state)),'報酬を受け取りました。');
      if(r.ok&&!state.exploration.pending)hud.close(false);
    },
    focus:key=>{hud.close(false);selectedTileKey=key;render();map.focus(key);},
    hunt:key=>{selectedTileKey=key;hud.open('frontier');}
  });
  if (hud.view==='realms' && state.realms) {
    renderRealms($('#realm-panel'),state,controller.playerId,realmView,{
      canAct:canAct(),
      issue(type,payload,notice) {
        const r=run(command(type,controller.playerId,state.currentTurn,payload,controller.nextId(state)),notice);
        const levy=r.events.find(e=>['FreeCityOrder','RealmAction'].includes(e.type) && e.partyId);
        if (levy) {destinations.delete(levy.partyId);hud.close(false);selectParty(levy.partyId);map.focus(state.parties[levy.partyId].location);}
      },
      focus(key) {
        hud.close(false);selectedTileKey=key;contextKind=selectedPartyId?'party':'tile';
        renderInspection();renderHud();drawMap();map.focus(key);
      }
    });
  }
  if (hud.view==='continent' && state.scenarioId==='continent') {
    renderContinent($('#nations'),state,key=>{
      hud.close(false);selectedTileKey=key;contextKind='tile';
      renderInspection();renderHud();drawMap();map.focus(key);
    });
  }
  if (hud.view==='frontier') renderHunt();
  const party = state.parties[selectedPartyId], unit = state.units[selectedUnitId], city = currentCity();
  const kind = contextKind === 'city' && city ? 'city' : party ? 'party' : unit ? 'unit' : 'tile';
  $('#map-mode').textContent = kind === 'city' ? '都市を操作中' : party ? `${partyName(party,state)} 選択中` : unit ? '待機Unit 選択中' : 'セル確認';
  // Enemy inspection must not replace the friendly party that owns move/attack orders.
  const inspected = unit?.partyId && unit.partyId === selectedEnemyId && unit.ownerId !== controller.playerId ? state.parties[unit.partyId] : party;
  if (hud.view === 'party') {
    renderPartyDetails($('#party-details'), state, inspected, controller.playerId, assets, {
      onUnit: id => { selectedUnitId = id; renderInspection(); hud.open('unit'); },
      onRoster: () => hud.open('roster'),
      onOwn: party && party !== inspected ? () => openPartyDetails(party.id) : null,
    });
  }
  $('#party-status').hidden = kind === 'city'; $('#party-detail').hidden = kind === 'city' || kind === 'tile';
  $('#hud-city-status').hidden = kind !== 'city';
  $('#hud-city-status').textContent = city ? `${city.name} · 人口 ${city.population}` : '';
  $('#hud-context-hint').textContent = kind === 'city' ? (city.production.currentItemId ? `生産: ${allItems[city.production.currentItemId].name}` : '生産未選択') : kind === 'tile' ? '地図から都市・部隊・セルを選択してください' : '';
  document.querySelectorAll('#hud-context-actions [data-context]').forEach(button => {
    button.hidden = !button.dataset.context.split(' ').includes(kind);
    if (button.hasAttribute('data-needs-action')) button.disabled = !canAct() || kind === 'party' && party?.ownerId !== controller.playerId;
    const view = button.dataset.hudOpen;
    if (view==='reorganization') button.textContent=state.unified?(party?.unitIds.length>1?'部隊化・解体':'部隊化'):'再編';
    if (view === 'party') {
      button.hidden ||= !inspected;
      button.textContent = inspected && inspected.ownerId !== controller.playerId ? '敵部隊詳細' : '部隊詳細';
    }
    if (view === 'founding') button.hidden ||= $('#founding-panel').hidden;
    if (view === 'siege') button.hidden ||= $('#capture-panel').hidden;
    if (view === 'bombardment') button.hidden ||= $('#city-bombardment').hidden;
  });
  renderFieldActions(kind==='party' ? party : null);
  const orders = canAct() && (isCrown(state)||state.frontier) ? marchOrders(state,controller.playerId,destinations) : [];
  $('#continue-marches').hidden = !orders.length;
  $('#continue-marches').textContent = '一括進軍 ' + orders.length + '隊';
  $('#continue-marches').title = '現在地と経路が敵の通常射程外の部隊を動かす（M）';
  $('#cancel-march').hidden = !canAct() || kind !== 'party' || !destinations.has(party?.id);
  $('#map-move').hidden ||= !!march;
  $('#march').hidden = !march || kind !== 'party';
  const pending = pendingActions;
  const activeId = kind === 'city' ? selectedCityId : selectedPartyId ?? selectedUnitId;
  const first = state.unified ? currentAction(pending, activeId) : pending[0];
  renderGuide(pending, first);
  $('#next-turn-action').disabled = !canAct() || !first;
  $('#next-turn-action').onclick = () => openTurnTask(first);
  $('#next-turn-action').textContent = taskButton(first);
  $('#skip-rest').hidden = !canAct() || pending.length < 2;
  $('#battle-summary').hidden ||= kind !== 'party';
  $('#quick-form').hidden ||= kind === 'city' && selectedTileKey !== city?.centerHex;
  $('#hud-task-count').textContent = state.gameResult ? '対局終了 · 行動一覧' : `未処理 ${pending.length}件 · 一覧`;
  $('#hud-turn-status').textContent = aiError ? 'AIが停止しました。履歴から再開できます' : !canAct() ? (state.gameResult ? `${$('#scenario-title').textContent} · 履歴で結果を確認` : '他プレイヤー・NPCが行動中') : first ? taskName(first) : '指示が揃いました';
  $('#hud-turn-status').title = $('#hud-turn-status').textContent;
  $('#next-turn-action').hidden = !canAct() || !first;
  $('#skip-current-action').hidden = !canAct() || !first; $('#skip-current-action').disabled = !canAct() || !first;
  $('#skip-current-action').title = first ? `${taskName(first)}を今の手番だけスキップ` : '';
  $('#skip-current-action').onclick = () => { if (first) run(controller.skipTurnAction(state, first.id), `${taskName(first)}をスキップしました`); };
  $('#end-turn').hidden = canAct() && !!first;
  for (const pane of document.querySelectorAll('[data-hud-view]')) {
    let hint = pane.querySelector('.hud-empty');
    const empty = [...pane.children].filter(child => child !== hint).every(child => child.hidden);
    if (empty && !hint) { hint = document.createElement('p'); hint.className = 'hud-empty hint'; hint.textContent = '選択中の対象では利用できません。地図または部隊一覧から対象を選択してください。'; pane.append(hint); }
    if (hint) hint.hidden = !empty;
  }
  const log = $('#hud-event-log'); log.replaceChildren();
  const names = { SetPartyStance:'待機・防御', SellItem:'アイテム売却', UseItem:'アイテム使用', BuyItem:'アイテム購入', PlaceItem:'アイテム配置', FoundFaith:'宗教創始',PatronFaith:'国教変更',SpreadFaith:'布教',ChooseGift:'小屋の報酬', RealmAction:'特別行動', FreeCity:'自由都市', Wonder:'世界遺産', AssaultFrontier:'討伐', Expedition:'迷宮遠征', Study:'研究計画', StartDistrict:'区画着工', AdvanceChronicle:'一括進行', SetPolicy: '国是変更', IssueEdict: '王令発動', StartTurn: '手番開始', SetFormation: '配置変更', SetGuardOrder: '護衛設定', PurchaseTile: '領土購入', RemoveCasualties: '戦闘不能者の離脱', MoveParty: '移動', AttackParty: '攻撃', AttackCity: '攻城', BombardParty: '都市砲撃', CaptureCity: '都市占領', FoundCity: '都市建設', SetCityProduction: '生産設定', PurchaseCityItem: '購入', SelectResearch: '研究選択', UseAbility: '能力', RestParty: '休養', SkipTurnAction: 'スキップ', ResumeTurnAction: 'スキップ取消', EndTurn: '手番終了', CreateParty: '部隊編成', ReinforceParty: '補充', MergeParties: '合流', SplitParty: '分割' };
  for (const command of state.commandLog.filter(c=>!state.viewer||c.playerId===state.viewer).slice(-40).reverse()) {
    const li = document.createElement('li'); li.textContent = `T${command.turn} ${state.kingdoms[command.playerId]?.name ?? command.playerId} · ${names[command.type] ?? command.type}`;
    if (command.type==='SetPartyStance') li.textContent += ' · 第'+command.payload.partyId.slice(6)+'隊　'+stanceNames[command.payload.mode];
    if (command.type==='FreeCity' && state.realms?.sites[command.payload.tileKey])
      li.textContent+=' · '+siteName(state.realms.sites[command.payload.tileKey])+' '+({envoy:'使節',trade:'交易',levy:'徴兵'})[command.payload.action];
    if (command.type==='RealmAction') li.textContent+=' · '+actionNames[command.payload.action];
    if (command.type==='Wonder') li.textContent+=' · '+(wonders[command.payload.wonderId]?.name??'中止');
    if (command.type === 'AssaultFrontier') li.textContent += ' · '+command.payload.tileKey+(command.payload.shortcut?' 抜け道':'')+(command.payload.ward?' 結界':'');
    if (command.type === 'Expedition') li.textContent += ' · ' + expeditionOrders.get(command.payload.action);
    if (command.type === 'Study') li.textContent += ' · ' + (command.payload.track==='reserve'?'最低備蓄 ':'' ) + (command.payload.goal??'一時停止');
    if (command.type === 'StartDistrict') li.textContent += ' · ' + command.payload.itemId;
    if (command.type === 'SetPolicy') li.textContent += ' · ' + policies[command.payload.choice].name;
    if (command.type === 'IssueEdict') li.textContent += ' · ' + EDICTS[command.payload.choice].name;
    log.append(li);
  }
}
for (const button of document.querySelectorAll('[data-produce]')) {
  const id = button.dataset.produce, buy = document.querySelector(`[data-buy="${id}"]`), row = document.createElement('div'), name = document.createElement('span');
  row.className = 'production-item'; name.className = 'production-item-name';
  const effect=document.createElement('div');
  effect.className='production-effect'; effect.id='produce-effect-'+id;
  button.setAttribute('aria-describedby',effect.id);
  buy?.setAttribute('aria-describedby',effect.id);
  button.before(row); row.append(name, button); if (buy) row.append(buy);
  row.append(effect);
}

// On touch devices the first permitted activation can be the release.
// Let the sound button handle its own click so it never unlocks then mutes.
function gesture(event) {
  if (audio.waiting && !event.target.closest?.('#quick-sound,#audio-toggle')) void audio.unlock();
}
for (const type of ['pointerdown','pointerup','touchend','click','keydown']) {
  document.addEventListener(type,gesture,{capture:true,passive:true});
}
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); if (targeting) armOrder(targeting); else if (!hud.close()) deselect(); } });
document.querySelectorAll('[data-produce]').forEach((button) => { button.onclick = () => run(controller.setProduction(state, currentCity()?.id, button.dataset.produce, queueForSelection(currentCity(), button.dataset.produce)), `${allItems[button.dataset.produce].name}の生産を開始しました`); });
document.querySelectorAll('[data-buy]').forEach(button => {
  const item=allItems[button.dataset.buy];
  button.textContent='購入 '+item.purchaseOptions.gold;
  button.setAttribute('aria-label',item.name+'を購入 · Gold '+item.purchaseOptions.gold);
  button.onclick=()=>{
    const message=item.category!=='unit' ? item.name+'を建設しました。生産キューを更新しました。' :
      item.name+'を購入しました。'+(state.unified?'すぐに行動できます。':'待機Unitに追加しました。');
    const r=run(controller.purchaseItem(state,currentCity()?.id,item.itemId),message);
    const arrival=r.events.find(e=>e.type==='TroopsDeployed' && e.source==='purchase');
    if (arrival) { hud.close(false); selectParty(arrival.partyId); }
    if (r.events.some(e=>e.type==='DeploymentQueued')) show(item.name+'を購入しました。空きマスができ次第、出撃します。');
  };
});
$('#founding-settler').onchange = event => { selectedUnitId = event.target.value; renderInspection(); renderFounding(); };
$('#found-city').onclick = () => {
  const result = run(controller.foundCity(state, selectedPartyId, $('#founding-settler').value), '都市を建設しました');
  if (result.ok) {
    const event = result.events.find(event => event.type === 'CityFounded');
    selectedUnitId = state.parties[selectedPartyId]?.leaderUnitId ?? null;
    formationPanel.clear(); inspection.clear(); selectCity(event.cityId);
    show(`${state.cities[event.cityId].name}を建設しました。収入は全プレイヤーの行動後のターン精算から発生します。`);
  }
};
for (const [id, policy] of Object.entries(developmentPolicies)) {
  $('#city-development').add(new Option(policy.name, id));
}
$('#city-development').onchange = event => {
  const city = currentCity(), policy = event.target.value;
  const result = run(command('SetCityDevelopment', controller.playerId, state.currentTurn,
    { cityId: city.id, policy }, controller.nextId(state)), city.name + 'の発展方針を「' + developmentPolicies[policy].name + '」に変更しました。');
  if (!result.ok) event.target.value = policyFor(city);
  else $('#development-impact').scrollIntoView({ block: 'nearest' });
};
$('#city-select').onchange = event => selectCity(event.target.value);
$('#deselect-party').onclick = deselect;
$('#map-move').onclick = () => moveTo(selectedTileKey);
$('#zoom-in').onclick = () => map.zoomBy(1); $('#zoom-out').onclick = () => map.zoomBy(-1);
$('#focus-city').onclick = () => { selectedTileKey = homeLocation(); renderInspection(); renderHud(); drawMap(); map.focus(selectedTileKey); };
$('#focus-party').onclick = () => map.focus(state.parties[selectedPartyId]?.location ?? state.units[selectedUnitId]?.location);
$('#next-party').onclick = () => {
  if (state.unified && canAct()) {
    const waiting = pendingActions.filter(t => t.kind === 'party' || t.kind === 'unit');
    if (waiting.length) {
      const index = waiting.findIndex(t => t.entityId === (selectedPartyId ?? selectedUnitId));
      focusRequested = false;
      selectMapTask(waiting[(index + 1) % waiting.length]);
      map.focus(selectedTileKey);
      return;
    }
  }
  const parties = Object.values(state.parties).filter((p) => p.ownerId === controller.playerId && p.status === 'active'&&!p.deployment);
  if (!parties.length) return reject('操作できる部隊がいません。待機Unitから部隊を作成してください。');
  const index = parties.findIndex((p) => p.id === selectedPartyId); selectParty(parties[(index + 1) % parties.length].id);
};
$('#end-turn').onclick = () => run(controller.endTurn(state), () => `${state.kingdoms[state.activePlayerId].name}の手番です（ターン ${state.currentTurn}）`);
const slotFor=mode=>mode==='continent'?'kingdom-continent-v1':mode==='chronicle'?'kingdom-chronicle-v1':'kingdom-m1-save';
const slotOf=s=>s.unified?'kingdom-unified-v1':slotFor(s.scenarioId);
function refreshSlots(selected) {
  if (scenarioPicker) return;
  const slot=$('#save-slot');
  slot.options.length=1;
  try {
    for (const [id,label] of [['continent','大陸争覇'],['chronicle','年代記'],['single','旧セーブ']]) {
      if (storage?.getItem(slotFor(id))) slot.add(new Option(label+'（以前のルール）',slotFor(id)));
    }
  } catch { /* browser storage disabled */ }
  $('#slot-controls').hidden=slot.options.length===1;
  if(selected) slot.value=selected;
}
refreshSlots();
function lockStorage(locked) {
  for (const id of ['#save','#load','#continue-crown']) $(id).disabled=locked;
}
$('#save').onclick = async () => {
  const snapshot=game;
  lockStorage(true);
  try {
    if (!storage) throw new Error();
    const packed=packChronicle(snapshot);
    const raw=serializeGameState(snapshot.unified?.orders && destinations.size?
      {...packed,fieldMarch:[...destinations]}:packed);
    const data=snapshot.world.radius>10 ? await compressSave(raw) : raw;
    storage.setItem(slotOf(snapshot),data);
    refreshSlots(slotOf(snapshot));
    show('ブラウザへセーブしました'); void audio.play('se-save');
  } catch { reject('セーブできませんでした。ブラウザの空き容量と保存設定を確認してください。'); }
  finally { lockStorage(false); }
};
try { $('#continue-crown').hidden = !storage?.getItem('kingdom-crown-auto'); } catch { /* storage disabled */ }
$('#continue-crown').onclick = () => loadSave('kingdom-crown-auto');
$('#load').onclick = () => loadSave(scenarioPicker?slotFor(modePicker.value):$('#save-slot').value);
async function loadSave(slot) {
  let save;
  const generation=aiGeneration;
  lockStorage(true);
  try {
    save=storage?.getItem(slot);
    if (!save) return reject('セーブデータがありません');
    if (packedSave(save)) save=await decompressSave(save);
  } catch { return reject('セーブデータを読み取れませんでした'); }
  finally { lockStorage(false); }
  if (generation!==aiGeneration) return;
  const before = game, selection = { selectedCityId, selectedPartyId, selectedUnitId, selectedTileKey, hoveredKey, selectedEnemyId, contextKind, playerId: controller.playerId };
  try {

    const routes=new Map();
    const restored = enableTurnFlow(restoreGameState(save,routes));
    awards = null; clearTargeting(); destinations.clear(); effects.clear(); audio.stop(); $('#achievement').hidden = true;
    for (const [id,key] of routes) destinations.set(id,key);
    // Loaded games own their terrain. A legacy save must not opt future games out of layers.
    if (restored.world.landVersion) {
      landMode.value = 'layers';
      $('#land-seed').value = restored.seed;
    }
    configureViews(restored);
    if (restored.chronicle || restored.scenarioId==='continent') {
      $('#field-size').value=String(restored.world.radius);
      if (restored.scenarioId==='continent') {
        $('#realm-mode').value=restored.realms?.all?'all':restored.realms?.version===2?'draw':'classic';
        $('#nation-count').value=String(restored.turnOrder.length);
        $('#land-seed').value=restored.seed;
      }
    }
    if (isCrown(restored)) { $('#crown-edition').value = restored.crown.version; $('#difficulty').value = restored.crown.level; $('#battle-seed').value = restored.seed; }
    hud.close(false); contextKind = 'city'; cancelAi(); directing = null; game=restored; state=playerView(game); chroniclePanel.reset(); controller.playerId = viewerId(); selectedCityId = state.kingdoms[controller.playerId].cityIds[0]; selectedEnemyId = null; modePicker.value = Object.hasOwn(factories, state.scenarioId) ? state.scenarioId : state.turnOrder.length > 1 ? 'duel' : 'single'; selectedPartyId = null; selectedUnitId = null; selectedTileKey = homeLocation(); hoveredKey = null;
    musterPanel.reset(); reorganization.clear(); formationPanel.clear(); inspection.clear(); combatPanel.reset(); abilityPanel.clear(); map.camera.zoom = preview&&state.unified?2:1; render();
    if (state.unified && canAct() && !state.exploration?.pending && isMapTask(pendingActions[0])) selectMapTask(pendingActions[0]);
    map.focus(selectedTileKey, { instant: true });
    describeMode(); if(state.exploration?.pending&&canAct())hud.open('discovery'); if(runs(state).length||state.chronicle?.dungeon?.queue.length)openExpeditions();else if (state.chronicle && !state.unified) hud.open('research'); show(state.world.landVersion || !scenarioPicker ? 'セーブをロードしました' : 'セーブをロードしました（従来の地図）。三層地図はメニューの新規開始で選べます。'); void audio.play('se-load'); scheduleAi();
  } catch (error) { game=before; state=playerView(game); ({ selectedCityId, selectedPartyId, selectedUnitId, selectedTileKey, hoveredKey, selectedEnemyId, contextKind } = selection); controller.playerId = selection.playerId; render(); reject(error.message || 'セーブをロードできませんでした'); }
};
$('#reset').onclick = () => { if (!scenarioPicker) describeMode(); restart(false); };
$('#parallel-start').onclick = () => {
  modePicker.value='chronicle';landMode.value='layers';$('#land-seed').value=117;
  restart(true);
};
function restart(parallel) {
  if (modePicker.value!=='crown' && (useLayers()||modePicker.value==='continent') && (!$('#land-seed').value || !$('#land-seed').reportValidity())) {
    reject('地図番号には1から999999の整数を入れてください。'); return;
  }
  if (modePicker.value === 'crown' && (!$('#battle-seed').value || !$('#battle-seed').reportValidity())) {
    reject('戦場番号には1から999999の整数を入れてください。'); return;
  }
  awards = null; clearTargeting(); destinations.clear(); effects.clear(); audio.stop(); $('#achievement').hidden = true;
  hud.close(false); contextKind = 'party'; cancelAi(); guiding = true; directing = null; describeMode(); game = parallel?prepareExpedition(newGame('chronicle',true),true):newGame(modePicker.value); state=playerView(game); selectedCityId = state.kingdoms[controller.playerId].cityIds[0]; selectedEnemyId = null; selectedPartyId = 'party-1'; selectedUnitId = 'unit-1'; selectedTileKey = state.parties[selectedPartyId].location; hoveredKey = null;
  musterPanel.reset(); reorganization.clear(); formationPanel.clear(); inspection.clear(); combatPanel.reset(); abilityPanel.clear(); map.camera.zoom = preview&&state.unified?2:1; render();
  map.focus(isCrown(state) && window.innerWidth >= 850 ? '0,0,0' : selectedTileKey, { instant: true });
  chroniclePanel.reset();
  if(parallel){openExpeditions();show('2隊が入場しました。各隊を選び、隣の部屋へ進みましょう。');return}
  if (state.chronicle && !state.unified) hud.open('research');
  show(state.exploration?'部隊を進めて探索しましょう。最初の小屋は首都の近くにあります。':state.scenarioId==='continent' ? '大陸争覇　'+state.turnOrder.length+'か国。「大陸情勢」で他国の位置と兵力を確認できます。' : state.chronicle ? '年代記を開始。三つの分野で行き先を選びます。' : isCrown(state) ? (revised(state) ? '聖域を選んで進軍。王冠戦を開いて国是を選べます。' : '聖域に部隊を置き、隣接マスを含む兵の合計HPで敵を上回れば得点です。') : state.scenarioId === 'ai-conquest' ? '都市争奪戦を開始しました。敵都市の城壁と耐久を0にし、中心へ部隊を進めて都市占領を実行します。全都市制圧または魔王討伐で勝利です。' : state.scenarioId === 'ai-reinforcements' ? 'AIとの増援戦を開始しました。AIは国庫の範囲で兵を生産・購入し、増援部隊を編成します。敵の全活動部隊を撃破すると勝利です。' : state.scenarioId === 'ai-skirmish' ? 'AIとの遭遇戦を開始しました。敵の全活動部隊を撃破すると勝利です。ターン終了でAIが行動します。' : state.scenarioId === 'settlement' ? '開拓者と護衛で開始しました。部隊を既存都市から4ヘクス以上離れた未所有の土地へ移動し、移動力を1以上残して都市を建設してください。' : state.scenarioId === 'two-cities' ? '二都市の運営を開始しました。操作都市を切り替えると、生産・購入・領土取得の対象が変わります。' : state.turnOrder.length > 1 ? '二国対戦を開始しました。敵部隊を選んで攻撃できます。ターン終了で操作する王国を交代します。' : '331セルの新規マップで開始しました。最初の部隊を操作できます。'); void audio.play('se-turn-start');
};
$('#ai-resume').onclick = () => { aiError = null; render(); scheduleAi(); };
const library = $('#listen-track');
for(const [name,test] of [
  ['王冠戦と従来のBGM', id=>id.startsWith('bgm-')],
  ['終局', id=>['se-victory','se-draw','se-defeat'].includes(id)],
  ['戦闘・魔法', id=>/^se-(melee|ranged|pierce|miss|siege|breach|wave|bolt|defeated|loss|recovery|combat-hit|guard)$/.test(id)],
  ['聖域・王令・都市', id=>!!SCORE_BANK[id].mix],
  ['操作・通知', ()=>true],
]) {
  const group = document.createElement('optgroup'); group.label=name;
  for(const [id,score] of Object.entries(SCORE_BANK)) {
    if(!test(id) || [...library.options].some(o=>o.value===id))continue;
    group.append(new Option(score.title+' · '+(score.frames/score.sampleRate).toFixed(1)+'秒',id));
  }
  library.append(group);
}
library.value='bgm-crown-dawn';
audio.onPreview=playing=>{
  $('#listen').textContent=playing?'停止':'試聴';
  $('#listen').setAttribute('aria-pressed',String(playing));
};
library.onchange = () => audio.stopPreview();
$('#listen').onclick = () => {
  if(audio.previewing){audio.stopPreview();return;}
  void audio.preview(library.value);
  updateAudioControls();
};
function updateSoundButtons() {
  const ready=!audio.muted && !audio.waiting;
  $('#quick-sound').textContent = audio.muted ? '音 OFF' : ready ? '音 ON' : '音を再生';
  $('#quick-sound').setAttribute('aria-pressed',String(ready));
  $('#audio-toggle').textContent = audio.muted ? '音声をオン' : ready ? '音声をオフ' : '音声を再生';
  $('#audio-toggle').setAttribute('aria-pressed',String(ready));
}
audio.onPlaybackChange=updateSoundButtons;
function updateAudioControls() {
  for(const [id,value] of [['music',audio.musicVolume],['effect',audio.effectVolume]]) {
    $('#'+id+'-volume').value=Math.round(value*100);
    $('#'+id+'-percent').textContent=Math.round(value*100)+'%';
  }

  updateSoundButtons();
  $('#volume').value = Math.round(audio.volume * 100); $('#volume-value').textContent = `${Math.round(audio.volume * 100)}%`;
}
$('#audio-toggle').onclick = () => {
  if (audio.waiting) void audio.unlock();
  else void audio.setMuted(!audio.muted);
  updateAudioControls();
};
$('#audio-retry').onclick = () => { void audio.retry(); };
$('#music-volume').oninput = $('#effect-volume').oninput = () => {
  audio.setMix(Number($('#music-volume').value)/100,Number($('#effect-volume').value)/100);updateAudioControls();
};
$('#volume').oninput = (event) => { audio.setVolume(Number(event.target.value) / 100); updateAudioControls(); };
audio.hidden=document.hidden;
document.addEventListener('visibilitychange', () => audio.setHidden(document.hidden));
window.addEventListener('pagehide', () => { cancelAi(); audio.setHidden(true); });
window.addEventListener('pageshow', event => {
  if (event.persisted) audio.setHidden(document.hidden);
  scheduleAi();
});
window.addEventListener('resize', () => { map.stopFocus(); map.draw(); });
$('#quick-sound').onclick = () => $('#audio-toggle').click();
$('#danger').onclick = () => {
  danger = !danger; intel = null;
  $('#danger').setAttribute('aria-pressed', String(danger));
  show(danger ? '赤は敵の現在地から届く通常攻撃と城壁砲撃の範囲です。移動・魔法・残り回数は含みません。' : '敵の射程を非表示にしました。');
  drawMap();
};
function replayCrown(same) {
  if (!isCrown(state) || !state.gameResult) return;
  if (!scenarioPicker) return hud.open('menu');
  modePicker.value = 'crown';
  if (same) landMode.value = state.world.landVersion ? 'layers' : 'classic';
  $('#crown-edition').value = state.crown.version;
  $('#difficulty').value = state.crown.level;
  $('#battle-seed').value = same ? state.seed : 1 + (state.seed + Math.floor(Math.random() * 999998)) % 999999;
  $('#reset').click();
}
$('#rematch').onclick = () => replayCrown(true);
$('#new-front').onclick = () => replayCrown(false);
$('#setup-crown').onclick = () => {
  if (!scenarioPicker) return hud.open('menu');
  modePicker.value = 'crown'; describeMode(); hud.open('menu');
  $('#difficulty').focus({ preventScroll:true });
};
$('#cancel-march').onclick = () => {
  if (!canAct() || !destinations.delete(selectedPartyId)) return;
  selectedTileKey = state.parties[selectedPartyId].location;
  render(); show('進軍の目的地を解除しました。');
};
$('#continue-marches').onclick = () => {
  if (!canAct()) return;
  const group = marchOrders(state,controller.playerId,destinations);
  let count = 0;
  for (const {id} of group) {
    const order = marchOrders(state,controller.playerId,new Map([[id,destinations.get(id)]]))[0];
    if (!order) continue;
    if (!run(controller.moveParty(state,id,order.path),'進軍しました。').ok) break;
    count++;
  }
  show(count + '隊が進軍しました。敵の射程内にいる部隊は個別に指示してください。');
};
$('#reroll').onclick = () => { $('#battle-seed').value = 1 + Math.floor(Math.random() * 999999); };
$('#skip-rest').onclick = () => {
  if (!canAct()) return;
  const tasks = pendingTurnTasks(state);
  if (!tasks.length) return;
  // Run every existing validation, then publish only one render. Never EndTurn.
  let working = game;
  for (const task of tasks) {
    const result = RuleSystem.execute(working, controller.skipTurnAction(working, task.id));
    if (!result.ok) return reject(result.reason);
    working = result.state;
  }
  game=working; state=playerView(game); directing = null; focusRequested = false;
  show(tasks.length + '件を保留しました。一覧から個別に取り消せます。');
  render(); void audio.play('se-ui-confirm');
};
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey
    || event.target.closest?.('select,input,textarea,[contenteditable]') || hud.view) return;
  const key = event.key.toLowerCase();
  if (key === 'enter' && event.target.closest?.('button,a')) return;
  if (key==='v' && state.unified) {
    viewPicker.value=viewPicker.value==='storybook'?'natural':'storybook';viewPicker.onchange();event.preventDefault();return;
  }
  if (Object.hasOwn(stanceKeys,key)) {
    const b = $('#stance-actions [data-stance="' + stanceKeys[key] + '"]');
    if (b && !b.disabled) { event.preventDefault(); b.click(); }
    return;
  }
  const shortcut = { g:'#hex-grid', m: '#continue-marches', n: '#next-turn-action', s: event.shiftKey && !$('#skip-rest').hidden ? '#skip-rest' : '#skip-current-action', d: '#danger', y: '#toggle-yields', enter: '#end-turn' }[key];
  if (key === 'c' && isCrown(state)) {
    event.preventDefault(); hud.open('crown');
  } else if (key === 'p' || key === 'r') {
    event.preventDefault(); hud.open(key === 'p' ? 'production' : 'research');
  } else if (shortcut && !$(shortcut).hidden && !$(shortcut).disabled) {
    event.preventDefault(); $(shortcut).click();
  }
});
if(preview && state.unified){
  map.camera.zoom=2;
  map.camera.centerOn(state.world.tiles[selectedTileKey]);
}
updateAudioControls(); render();
if(state.scenarioId==='continent') {
  map.focus(selectedTileKey, { instant: true });
  show(state.exploration?'「探索」で発見した小屋を確認できます。部隊で小屋のマスを通ると報酬を受け取れます。':preview&&state.unified?(innerWidth<700?'「絵地図」で表示を切替。ツール列は横にスクロールできます。':'川は浅瀬で渡れます　Vで景観に切替　Gでマス目　Yで産出'):state.unified?'「研究」で研究・魔力・文化の目標を選べます。全都市制圧か魔王討伐で勝利です。':'大陸争覇　全都市制圧または魔王討伐で勝利。「大陸情勢」で各国の位置を確認できます。');
}
if(atEntrance)openExpeditions();else if (state.chronicle && !state.unified) hud.open('research');
if (isCrown(state)) {
  show((revised(state) ? '聖域を選んで進軍。王冠戦を開いて国是を選べます。' : '聖域に部隊を置き、隣接マスを含む兵の合計HPで敵を上回れば得点です。'));
  if (window.innerWidth < 650) map.focus(selectedTileKey);
}
let repaint;
void assets.load({ onProgress: () => { cancelAnimationFrame(repaint); repaint = requestAnimationFrame(render); } }).then(() => {
  render(); $('#asset-status').textContent = assets.failed.size ? '一部の画像を読み込めませんでした。簡易表示で続行します。' : ''; void audio.unlock();
});
