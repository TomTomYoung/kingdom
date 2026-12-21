// The original six entries of each kind are also the v1 save catalogue.
export const ports = {
  bastion: { name:'鉄門砦', units:['warrior','warrior','warrior'], income:{gold:2}, trade:{gold:28} },
  estuary: { name:'潮待ち港', units:['warrior','archer','archer'], income:{gold:1,mana:1}, trade:{gold:15,mana:6} },
  grove: { name:'弦森郷', units:['archer','archer','archer'], income:{culture:2}, trade:{culture:14,gold:8} },
  spire: { name:'灯晶院', units:['warrior','warrior','archer'], income:{mana:2}, trade:{mana:14} },
  foundry: { name:'轟輪市', units:['warrior','warrior','ballista'], income:{science:1}, trade:{science:7,gold:10} },
  ford: { name:'白鷺の渡し', units:['warrior','archer','ballista'], income:{culture:1,science:1}, trade:{science:4,culture:8} },
};
export const landmarks = {
  salt: { name:'鏡塩湖', find:{gold:40}, income:{gold:5} },
  flame: { name:'蒼炎の噴気孔', find:{mana:18}, income:{mana:4} },
  trees: { name:'逆さ樹海', find:{science:10}, income:{science:3} },
  bells: { name:'千鈴峡', find:{culture:16}, income:{culture:4} },
  dawn: { name:'夜明けの石環', find:{popularSupport:8}, income:{popularSupport:1} },
  stars: { name:'星砂の浜', find:{gold:18,mana:8}, income:{gold:3,mana:2} },
};
export const wonders = {
  forum: { name:'百旗の議場', tech:'writing', cost:32, income:{popularSupport:1} },
  archives: { name:'雲海の書庫', tech:'writing', cost:22, income:{science:3,culture:3} },
  harbor: { name:'双潮の船渠', tech:'agriculture', cost:30, income:{gold:9} },
  garden: { name:'月汲みの庭', tech:'agriculture', cost:34, income:{mana:6} },
  beacon: { name:'六道の烽火台', tech:'engineering', cost:36, bonus:'新たな徴兵の契約期間が2ターン延長' },
  lens: { name:'天球観測殿', tech:'engineering', cost:26, bonus:'自然遺産の駐留収入が2倍' },
};
export const prices = { envoy:6, trade:5, levy:12 };
export const goods = {gold:'金',mana:'魔力',science:'科学',culture:'文化',popularSupport:'人心'};
export const rewardText = bundle => Object.entries(bundle).map(([id,n])=>goods[id]+'+'+n).join('・');
export const classic = [ports,landmarks,wonders].map(group=>Object.keys(group));

const W='warrior', A='archer', B='ballista';
function port(name,corps,units,income,trade,service,traits={}) {
  return {name,corps,units,income,trade,service,traits};
}
Object.assign(ports,{
  lion:port('赤獅子傭兵団領','重装傭兵',[W,W,W],{gold:2},{gold:20},'自国の赤獅子隊との契約を金20で2ターン延長できる。契約中に1回。',{armor:4,melee:4}),
  khara:port('草原都市群カラハ','騎馬弓兵',[A,A,A],{gold:1,culture:1},{gold:14},'徴兵隊は移動力4。交易で全自軍の次の3手番の移動力＋1。',{speed:4}),
  blackiron:port('黒鉄山塞','装甲砲兵',[W,B,B],{science:1},{gold:12},'交易で自国の常備軍全員の防御力＋2。累計＋6まで。',{armor:3}),
  veterans:port('百戦ヶ原','軍師と近衛兵',[W,W,A],{culture:2},{culture:10},'交易で常備軍全員の近接・遠隔の得意な攻撃＋2。累計＋6まで。',{melee:5,ranged:5}),
  merida:port('黄金商都メリダ','商隊護衛',[W,A,W],{gold:3},{gold:35},'人心を使わず金60を借りられる。各決算で最大金12、計72を返済。'),
  republic:port('七港共和国','海兵隊',[W,A,B],{gold:2},{gold:16,mana:4},'人心5で自国都市にいる1部隊を港へ輸送。到着時に行動終了。',{speed:3}),
  bazar:port('石工都市バザル','工兵隊',[W,W,B],{science:1},{science:5},'交易で自国の着工済み世界遺産すべてに生産力8を加算。決算で完成。'),
  milea:port('豊穣都市ミレア','開拓護衛隊',[W,A,W],{gold:1,culture:1},{gold:10},'交易で自国の全都市に食料8を備蓄。'),
  magi:port('魔導自治学院','魔術師団',[A,A,A],{mana:2},{mana:15},'交易で魔弾・魔力波の残り回数を全回復。魔術師団は魔力＋12。',{magic:12}),
  abyss:port('迷宮都市アビス','迷宮案内人',[W,A,A],{science:1,mana:1},{mana:8},'徴兵隊は抜け道の反撃増加を無効化。交易後5ターンは自国の全部隊にも適用。',{speed:3}),
  hospice:port('白衣の聖都','治療師団',[W,W,W],{mana:1,culture:1},{mana:6},'交易で全部隊の生存者をHP25回復し、治癒の残り回数を全回復。'),
  narca:port('千面都市ナルカ','諜報隊',[A,W,A],{gold:1,science:1},{science:8},'交易で各国の研究内容と戦力を調査。人心10で他国の遺産工事を8遅らせる。',{speed:3})
});

function landmark(name,size,find,income,effect) {return {name,size,find,income,effect};}
Object.assign(landmarks,{
  tree:landmark('世界樹',7,{mana:20},{mana:3},'決算で区域内とその隣の部隊の生存者をHP12回復。中心から4マス以内の都市に食料と魔力各2。'),
  dragon:landmark('竜の墓場',4,{science:12},{mana:4},'発見国は竜骨を獲得し、神殺しの大炉の威力が上がる。駐留中は3ターンごとに骨竜が現れる。'),
  sky:landmark('天空の浮遊群島',5,{mana:30,science:14},{science:4},'工学で進入を解禁。浮遊鉱石の発見で大転移宮の転移費用を免除。'),
  falls:landmark('神々の大瀑布',3,{gold:25},{gold:4},'中心から4マス以内の全都市に毎回食料3。工房があれば生産力も2増加。'),
  giants:landmark('巨人の足跡',6,{science:8},{science:2},'6地点を踏破すると科学30と文化20を獲得。調査進捗は国別に記録。'),
  frost:landmark('永久吹雪の霊峰',4,{mana:20},{science:3},'農業の研究で防寒装備を解禁。発見国は討伐時に結界を使うと反撃がさらに20％減る。'),
  volcano:landmark('赤月の火口',7,{gold:30,mana:12},{gold:6,mana:3},'6ターンごとに噴火。区域と隣接マスの兵に20ダメージ。HPは1残る。'),
  dead:landmark('死者の海',6,{culture:14},{mana:4},'周囲3マスで戦死者が出ると亡者が出現。発見国は戦死者1人につき魔力2を得る。'),
  tide:landmark('海割れの瀬',5,{gold:35},{gold:5},'6ターン周期の最初の2ターンだけ通行可能。工学習得後はいつでも通行できる。'),
  coral:landmark('七色の珊瑚礁',4,{gold:24,mana:6},{gold:4,culture:2},'発見国は自由都市との交易ごとに珊瑚を売却して金12を追加取得。'),
  pit:landmark('地底世界の大穴',3,{science:10,mana:8},{science:2,mana:1},'区域にいる部隊は、発見済みの別の自然遺産の中心へ地下通路で移動できる。'),
  titan:landmark('眠れる大地の巨獣',7,{gold:40},{gold:6},'駐留して採掘するたびに覚醒度が1増える。3で巨獣が出現し都市へ進む。魔力で鎮静、誘導、部隊で討伐可能。')
});
function wonder(name,tech,cost,condition,bonus) {return {name,tech,cost,condition,bonus};}
Object.assign(wonders,{
  tomb:wonder('王祖の巨大墳墓','writing',30,'周囲2マスに丘陵','常備軍の兵が倒れるたびに人心2と文化4を獲得。'),
  temple:wonder('千柱の大神殿','writing',36,'モニュメント','毎ターン人心＋2。占領都市の独立を防ぐ。'),
  roads:wonder('七王の大街道','engineering',40,'自国都市3以上','国内で手番を始めた部隊は移動力＋2。自国領の移動コストは1。'),
  silo:wonder('大陸の穀倉','agriculture',28,'穀物庫','各都市に食料2を追加し、人口の多い都市から少ない都市へ食料を融通。'),
  rampart:wonder('不落の大城壁','engineering',42,'城壁','敵が自国領を通るときの移動コストを2にし、全都市の既存の城壁を毎回10補修。'),
  market:wonder('万国交易市場','writing',38,'自国都市2以上','単独首位でなくても全自由都市と交易できる。交易に使う人心は3。禁輸は有効。'),
  round:wonder('英傑の円卓','writing',40,'人口3以上','常備部隊の隊長を英雄に任命。手番開始時に隊長の得意な攻撃＋6、最大HPと現在HP＋20。各人1回。'),
  base:wonder('深淵探索者の大本営','engineering',38,'自然遺産を2か所発見','全部隊が迷宮の抜け道を安全に利用でき、魔境内の生存者は毎回HP10回復。'),
  tower:wonder('天穿つ魔導塔','engineering',48,'図書館','魔力24で建設都市から8マス以内の敵1部隊全員に30ダメージ。HPは1残る。3ターンに1度。'),
  gates:wonder('双門の大転移宮','engineering',44,'自国都市2以上','魔力8で自国都市間を1部隊が即時移動。到着時に行動終了。毎ターン1回。'),
  shrine:wonder('不死者の霊廟','writing',44,'自然遺産を3か所発見','常備部隊の倒れた隊長1人を3ターン後にHP半分で復活。全滅した部隊は建設都市で再編。'),
  forge:wonder('神殺しの大炉','engineering',52,'工房','討伐に出る各部隊の先頭の戦闘員1人の威力を2倍にする。竜骨があれば3倍。')
});
export const buildingPool=s=>s.realms.pool??classic[2];
export const siteKey=(s,key)=>s.realms?.zones?.[key]??key;
export const siteAt=(s,key)=>s.realms?.sites[siteKey(s,key)];
export const knownSite=(s,player,id)=>Object.values(s.realms?.sites??{}).some(t=>t.id===id && t.seen?.includes(player));
export const hasWonder=(s,player,id)=>!!player && s.cities[s.realms?.built[id]]?.ownerId===player;
export const sizes=(radius,all)=>all?[18,18,18]:radius===24?[9,10,14]:[6,6,10];
