import { COMMAND_TYPES } from './commands.js';

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const identifier = (value) => typeof value === 'string' && value.trim().length > 0;
const fields = {
  StartMuster:['cityId'], CancelMuster:['cityId'], RallyUnits:['partyId'], DisbandParty:['partyId'],
  PlaceItem:['pieceId','destination'], BuyItem:['kind'], SellItem:['pieceId'], UseItem:['pieceId'],
  FoundFaith:['cityId','kind'], PatronFaith:['faithId'], SpreadFaith:['targetId','faithId'],
  ChooseGift:['tileKey','gift'], BuildBridge:['partyId','tileKey'], LaunchShip:['bankKey','tileKey','ship'],
  RealmAction: ['source','action','target'], FreeCity: ['tileKey','action'], Wonder: ['cityId','wonderId'],
  AssaultFrontier: ['partyId','tileKey'],
  SetCityDevelopment: ['cityId', 'policy'],
  SetPolicy: ['choice'], IssueEdict: ['choice'],
  SkipTurnAction: ['taskId'], ResumeTurnAction: ['taskId'],
  UseAbility: ['partyId', 'casterUnitId', 'abilityId', 'targetUnitId'],
  Expedition: ['partyId','action'], AdvanceChronicle: [], Study: ['track'], StartDistrict: ['cityId','itemId','tileKey'],
  SelectResearch: [],
  SetPartyStance: ['partyId','mode'], RestParty: ['partyId'], RemoveCasualties: ['partyId'],
  BombardParty: ['cityId', 'defenderPartyId'],
  AttackCity: ['partyId', 'cityId', 'attackType'],
  CaptureCity: ['partyId', 'cityId'],
  StartTurn: [], EndTurn: [], SetGuardOrder: ['partyId', 'guardUnitId', 'mode'],
  SetCityProduction: ['cityId'],
  PurchaseCityItem: ['cityId', 'itemId', 'currency'],
  PurchaseTile: ['cityId', 'tileKey'], SetWorkPriority: ['cityId', 'tileKey'],
  ReinforceParty: ['partyId'], MergeParties: ['sourcePartyId', 'targetPartyId'], SplitParty: ['partyId', 'location'],
  CreateParty: ['location'], FoundCity: ['partyId', 'settlerUnitId'],
  SetFormation: ['partyId'], MoveParty: ['partyId'],
  AttackParty: ['attackerPartyId', 'defenderPartyId', 'attackType'],
};

// Check untrusted command structure before any payload dereference or state clone.
export function validateCommand(state, command) {
  if (state.gameResult || state.phase === 'GAME_OVER') return '対局は終了しています。新規開始で次の対局を始めてください';
  if (!record(command) || !identifier(command.commandId)) return 'commandIdが必要です';
  if (!Object.values(COMMAND_TYPES).includes(command.type)) return '不明なCommandです';
  if (!identifier(command.playerId) || !Object.hasOwn(state.kingdoms, command.playerId)) return '不明なプレイヤーです';
  if (!Number.isInteger(command.turn) || command.turn !== state.currentTurn) return 'ターンが一致しません';
  const isStart = command.type === COMMAND_TYPES.START_TURN;
  if (command.phase !== (isStart ? 'TURN_START' : 'PLAYER_ACTION')) return 'Commandのフェーズが一致しません';
  if (isStart) {
    if (state.phase !== 'TURN_START' && !(state.phase === 'PLAYER_ACTION' && state.lastProcessedTurn === 0)) return '開始処理を実行できるフェーズではありません';
  } else if (state.phase !== 'PLAYER_ACTION') return '行動フェーズではありません';
  const payload = command.payload;
  if (!record(payload)) return 'payloadが必要です';
  if (['StartMuster','RallyUnits'].includes(command.type) && Object.keys(payload).length!==2 ||
      ['CancelMuster','DisbandParty'].includes(command.type) && Object.keys(payload).length!==1) return '部隊操作の指定が不正です';
  if(['BuyItem','PlaceItem','SellItem','UseItem'].includes(command.type)&&Object.keys(payload).length!==fields[command.type].length)return 'アイテムの指定が不正です';
  if (['FoundFaith','PatronFaith','SpreadFaith'].includes(command.type)&&Object.keys(payload).length!==fields[command.type].length)return '宗教の指定が不正です';
  if (command.type === COMMAND_TYPES.SET_PARTY_STANCE && Object.keys(payload).length !== 2) return '部隊と行動を指定してください';
  if (command.type==='ChooseGift' && Object.keys(payload).length!==2) return '小屋と報酬を指定してください';
  if (command.type==='BuildBridge' && Object.keys(payload).length!==2) return '部隊と川を指定してください';
  if (command.type==='LaunchShip' && (Object.hasOwn(payload,'partyId')&&!identifier(payload.partyId)
      || Object.keys(payload).some(k=>![...fields.LaunchShip,'partyId'].includes(k)))) return '進水の指定が不正です';
  if ([COMMAND_TYPES.SET_POLICY, COMMAND_TYPES.ISSUE_EDICT].includes(command.type) && Object.keys(payload).length !== 1) return '国是または王令を一つ指定してください';
  if (command.type === COMMAND_TYPES.USE_ABILITY && Object.keys(payload).some(key => !fields.UseAbility.includes(key))) return '能力の対象と発動者だけを指定してください';
  for (const field of fields[command.type]) {
    if (!Object.hasOwn(payload, field) || !identifier(payload[field])) return `${field}が必要です`;
  }
  if (command.type===COMMAND_TYPES.REALM_ACTION && Object.keys(payload).length!==3) return '特別行動の指定が不正です';
  if ([COMMAND_TYPES.FREE_CITY,COMMAND_TYPES.WONDER].includes(command.type) && Object.keys(payload).length!==2) return '交渉・建設の指示が不正です';
  if (command.type === COMMAND_TYPES.ASSAULT_FRONTIER && (typeof payload.ward!=='boolean' ||
      Object.hasOwn(payload,'shortcut') && typeof payload.shortcut!=='boolean' ||
      Object.hasOwn(payload,'attackType') && !['melee','ranged','magic'].includes(payload.attackType) ||
      Object.keys(payload).some(k=>!['partyId','tileKey','ward','shortcut','attackType'].includes(k)))) return '討伐の指示が不正です';
  if (command.type === COMMAND_TYPES.SET_CITY_DEVELOPMENT && Object.keys(payload).length !== 2) return '都市と発展方針を一つずつ指定してください';
  if (command.type === COMMAND_TYPES.SET_WORK_PRIORITY && (typeof payload.priority !== 'boolean' || Object.keys(payload).length !== 3)) return '作業の指定が不正です';
  if (command.type === COMMAND_TYPES.STUDY && (Object.keys(payload).length !== 2 || !Object.hasOwn(payload, 'goal'))) return '研究の指定が不正です';
  if (command.type === COMMAND_TYPES.START_DISTRICT && Object.keys(payload).length !== 3) return '区画の指定が不正です';
  if (command.type === COMMAND_TYPES.SELECT_RESEARCH && (!Object.hasOwn(payload, 'technologyId') || (payload.technologyId !== null && !identifier(payload.technologyId)))) return 'technologyIdが必要です';
  if (command.type === COMMAND_TYPES.SET_CITY_PRODUCTION) {
    if (!Object.hasOwn(payload, 'itemId') || (payload.itemId !== null && !identifier(payload.itemId))) return 'itemIdが必要です';
    if (!Array.isArray(payload.queue) || !payload.queue.every(identifier)) return '生産キューは対象IDの配列で指定してください';
    if (payload.itemId === null && payload.queue.length) return '生産停止時はキューを空にしてください';
  }
  if (command.type===COMMAND_TYPES.START_MUSTER && (!Array.isArray(payload.types) || !payload.types.every(identifier))) return '兵種の配列を指定してください';
  if ([COMMAND_TYPES.RALLY_UNITS, COMMAND_TYPES.CREATE_PARTY, COMMAND_TYPES.REINFORCE_PARTY, COMMAND_TYPES.SPLIT_PARTY].includes(command.type) && (!Array.isArray(payload.unitIds) || !payload.unitIds.every(identifier))) return 'UnitのIDを配列で指定してください';
  if (command.type === COMMAND_TYPES.MOVE_PARTY && (!Array.isArray(payload.path) || !payload.path.every(identifier))) return '移動経路はタイルIDの配列で指定してください';
  if (command.type === COMMAND_TYPES.SET_FORMATION && !record(payload.formation)) return '配置はslotとUnitの対応で指定してください';
  if (command.type === COMMAND_TYPES.SET_GUARD_ORDER && payload.mode !== 'off' && !identifier(payload.targetUnitId)) return '護衛対象のUnit IDが必要です';
  if (command.type === COMMAND_TYPES.ATTACK_PARTY && Object.hasOwn(payload, 'targeting') && !record(payload.targeting)) return '照準はオブジェクトで指定してください';
  return null;
}
