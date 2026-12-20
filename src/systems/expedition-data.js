// One passage per generation. Names, effects and explanations are also used
// in the city catalogue and in the party preparation screen.
export const depths = [
  ['蛍石の洞窟','苔むした岩鬼','星刻の骨笛'],
  ['水没した参道','青銅の番犬','潮読みの盃'],
  ['忘れられた街道','石の百人隊長','旅人の石版'],
  ['鐘の鳴る地下城','鐘楼の騎士','暁の聖印'],
  ['逆さの書庫','頁を喰らう竜','宙に浮く写本'],
  ['灰の鋳造所','炉心の巨人','消えない火種'],
  ['無人の停車場','鉄路の番人','真鍮の時刻表'],
  ['夢を見る機関室','水晶の演算機','記憶の歯車'],
  ['折り重なる天空','鏡像の飛竜','裏返る羅針盤'],
  ['世界樹の根','名を失った古神','最初の王冠'],
];

export const passages = [[0,1],[0,2],[1,3],[1,4],[2,4],[2,5],[3,6],[4,6],[4,8],[5,8],[6,7],[8,7]];
export const rooms = {
  gate:'入口', cache:'宝箱', trap:'仕掛け', tablet:'壁画', beast:'魔物', well:'泉',
  relic:'祭壇', keeper:'守護者', crystal:'晶洞',
};
export const cargoNames = { cache:'金細工', trap:'歯車', tablet:'拓本', beast:'魔石', crystal:'魔晶', relic:'遺物', keeper:'王印' };
export function floorRooms(floor) {
  const map = ['gate','cache','trap','tablet','beast','well','relic','keeper','crystal'];
  // Fixed within a floor so that scouting remains useful on a later visit.
  for (const [a,b,bit] of [[1,2,1],[3,5,2],[6,8,4],[3,4,8]]) {
    if ((floor-1)&bit) [map[a],map[b]] = [map[b],map[a]];
  }
  return map;
}

export const roles = new Map([
  ['洞窟案内人',{ food:2, sight:1, disarm:20 }],
  ['薬草師',{ healing:15 }], ['追跡者',{ strike:3 }],
  ['遺跡調査員',{ science:5 }], ['測量士',{ sight:1, science:2 }],
  ['盗賊',{ disarm:45, trade:5 }], ['迷宮斥候',{ sight:2, food:1 }],
  ['遺物鑑定士',{ relic:12 }], ['迷宮技師',{ freight:1, disarm:30 }],
  ['坑道技師',{ slots:3 }], ['機巧破り',{ disarm:100 }],
  ['救難隊員',{ rescue:1, recovery:25 }], ['幻影狩り',{ strike:12 }],
  ['次元探検家',{ lift:1, slots:2, food:2 }],
  ['神域の巡礼者',{ culture:20, healing:20 }], ['真名の狩人',{ strike:20 }],
]);
export const services = new Map([
  ['冒険者ギルド',{ guild:1 }], ['依頼掲示板',{ contract:12 }],
  ['冒険者酒場',{ food:1 }], ['地図屋',{ sight:1 }], ['道具屋',{ disarm:20 }],
  ['買取所',{ trade:8 }], ['冒険者訓練所',{ strike:5 }],
  ['鑑定屋',{ relic:8 }], ['救助隊本部',{ rescue:1 }], ['英雄の館',{ culture:8 }],
  ['迷宮開発区',{ slots:1 }], ['入口管理所',{ freight:1 }], ['地下倉庫',{ slots:2 }],
  ['地下宿営地',{ camp:1 }], ['昇降機',{ lift:1 }], ['地下輸送路',{ freight:3 }],
  ['魔物研究所',{ biology:8 }], ['魔物飼育場',{ mana:6 }], ['遺物研究所',{ science:10 }],
  ['封印管理所',{ ward:8 }], ['深層前哨基地',{ food:3 }], ['博物館',{ exhibit:10 }],
]);
const labels = {
  food:'食料', sight:'見通し', disarm:'解除率', healing:'泉と野営の回復量', strike:'攻撃',
  science:'拓本・遺物の科学', trade:'金細工の売値', relic:'遺物の評価額', slots:'積載枠',
  freight:'別送枠', recovery:'救助時HP', culture:'王印の文化', contract:'魔物討伐の報酬',
  biology:'魔石の科学', mana:'魔石の魔力', ward:'守護者からの被害', exhibit:'展示の文化',
};
const specials = { guild:'洞窟案内人を登用可能', lift:'深層への直行時に食料を消費しない',
  rescue:'救助無料・荷物を全回収', camp:'遠征ごとに一度、全員を野営で回復' };
export function expeditionEffect(name) {
  return Object.entries(roles.get(name) ?? services.get(name) ?? {}).map(([key,n])=>
    specials[key] ?? labels[key]+(key==='ward'?' −':' +')+n+(key==='disarm'?'ポイント':'')).join('、');
}

export const expeditionOrders = new Map([
  ['hold','判断の保留を切替'], ['assist','隣室から援護'], ['extract','他隊を救出'], ['deploy','地上に配置'], ['wait','待機'],
  ['orders','作戦変更'], ['resume','委任再開'],
  ['survey','入口調査'], ['enter','入場'], ['explore','部屋を探索'], ['attack','攻撃'],
  ['guard','防御反撃'], ['disarm','罠の解除'], ['avoid','迂回'], ['descend','下層へ移動'],
  ['ship','別送'], ['camp','野営'], ['replace','積荷の交換'], ['leave','積荷の放棄'],
  ['return','帰還'], ['analyze','解析帰還'], ['flee','緊急撤退'], ['rescue','救助完了'], ['evacuate','人員救出'],
]);
