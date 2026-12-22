# 黎明王国　遊び方と実装資料

[単独出撃・部隊化・部隊生産](PARTY_MANAGEMENT.md)　都市で生産・購入した兵はすぐに動かせます。「部隊化」で地図の＋印か一覧から陸路3マス以内の仲間を選べます。

[宗教と信仰](FAITH.md)　地図上部の「宗教」から、創始・布教・国教の変更を行える。土着信仰と都市で自然発生する宗教が共存し、他国AIも複数の宗教を創始する。各都市の主流は産出・人心に、国教は軍の戦力に影響する。

[4か国で遊ぶ](https://tomtomyoung.github.io/kingdom/) ・ [6か国で遊ぶ](https://tomtomyoung.github.io/kingdom/?radius=24&nations=6) ・ [図鑑を検索](https://tomtomyoung.github.io/altchan-pages/kingdom-guide.html)

標準は地図117、半径18の1,027マス、自国とAI 3か国。メニューで地図番号、広さ、国数、自由都市・遺産の配置を変更できる。半径24の1,801マス、6か国でも研究、都市建設、戦争、外交、迷宮遠征が同じ対局で進む。

他国の都市をすべて制圧するか、魔王ヴェルガに最後の一撃を与えると勝利する。自由都市は制圧対象外。最後の自都市を失うと敗北し、第120ターン終了時に未決着なら引き分け。

[Wikiで用語と操作を引く](../wiki/README.md) ・ [自由都市・遺産54件を検索](https://tomtomyoung.github.io/altchan-pages/kingdom-atlas.html)

研究90項目と、陸上兵種111・区画42・都市施設20・区画内施設165の解禁、生産、基本性能を実装済み。開拓者と[海軍3種](MARITIME.md)は別枠。軍師の常時強化、暗殺専用の指定攻撃、転職と経験継承、一部の固有効果は構想段階。

## 遊び方と総覧

- [Kingdom の始め方](UNIFIED.md)
- [アイテム34種・共通スロット・傑作と遺物](ITEMS.md)
- [黎明王国の現行実装](CURRENT_IMPLEMENTATION.md)
- [発展・建設・迷宮遠征](CHRONICLE.md)
- [研究・魔力・文化の全90項目](RESEARCH.md)
- [陸上兵種111種・開拓者・海軍3種](UNITS.md)
- [区画42種の建設条件と産出](DISTRICTS.md)
- [都市施設20種と区画内施設165種](BUILDINGS.md)
- [雪原・ツンドラ・砂漠と三層地図の産出](LAND.md)
- [架橋・乗船・上陸・海戦と軍艦の建造費](MARITIME.md)
- [都市別の領土・市民作業・操作](CITY_MANAGEMENT.md)
- [生産予約と建設地](PRODUCTION_QUEUE.md)
- [蛍石の迷宮　遠征の手引き](EXPEDITION.md)
- [探索・小屋の報酬・狩猟犬・放浪者](EXPLORATION.md)
- [魔王討伐と魔境](FRONTIER.md)
- [大陸争覇と大きな地図](CONTINENT.md)
- [大陸争覇の手引きと図鑑](CONTINENT_GUIDE.md)
- [大陸図鑑　自由都市・自然遺産・世界遺産](REALM_ATLAS.md)
- [自由都市・自然遺産・世界遺産](REALMS.md)
- [Kingdom 進捗と既知の課題](STATUS.md)
- [Kingdom 開発ハンドオフ](HANDOFF.md)

## 操作と戦闘

- [戦士の治癒と使用回数](ACTIVE_ABILITIES.md)
- [開拓と他国の都市拡張](AI_EXPANSION.md)
- [AIの発展と都市投資](AI_INFRASTRUCTURE.md)
- [国家AIと勝敗](AI_SCENARIOS.md)
- [魔力波と横列の選択](AREA_MAGIC.md)
- [都市砲撃の射程](CITY_BOMBARDMENT.md)
- [都市占領と制圧勝利](CITY_CONQUEST.md)
- [都市の反撃と城壁](CITY_RETALIATION.md)
- [城壁と攻城](CITY_SIEGE.md)
- [部隊詳細と照準](COMBAT_OPERATIONS.md)
- [弓兵の魔弾と抵抗](MAGIC_ABILITIES.md)
- [地図・広域表示と移動](MAP_OPERATIONS.md)
- [部隊の補充・合流・分割](PARTY_MANAGEMENT.md)
- [休養と戦闘不能者の離脱](PARTY_RECOVERY.md)
- [遠隔攻撃と参加兵](RANGED_COMBAT.md)
- [行動順と決算](TURN_FLOW.md)
- [操作画面とショートカット](UI_LAYOUT.md)

## 設計資料と実装範囲

- [Kingdom 行動システムの実装範囲](ACTION_SYSTEM.md)
- [Civilization VI 準拠点の調査記録の実装範囲](CIV6_REFERENCE.md)
- [Kingdom 戦闘システムの実装範囲](COMBAT_SYSTEM.md)
- [Kingdom 9グリッド・ダメージ配分の実装範囲](DAMAGE_GRID.md)
- [Kingdom Party・Formationの実装範囲](PARTY_FORMATION.md)
- [Kingdom 人心・加入・忠誠の実装範囲](POPULAR_SUPPORT.md)
- [Kingdom 資源・軍事力・統治力の実装範囲](RESOURCE_MODEL.md)
- [Kingdom 目標の実装範囲](SPECIFICATION.md)

## 過去の試験と制作記録

新規対局の保存枠は `kingdom-unified-v1`。旧セーブだけは保存時のルールで再開する。開始URLに以前の `mode` 指定を付けても新規対局のルールは変わらない。

- [開発記録　Kingdom 素材総点検・制作適用台帳](ASSET_AUDIT.md)
- [開発記録　素材接続の検証記録](ASSET_INTEGRATION_QA.md)
- [開発記録　Kingdom 素材制作一覧](ASSET_LIST.md)
- [開発記録　Kingdom 初回素材プレビュー](ASSET_PREVIEW.md)
- [開発記録　大陸争覇の長期戦と魔王討伐](CONTINENT-BALANCE.md)
- [開発記録　王冠戦　　三聖域の覇権](CROWN.md)
- [開発記録　王冠戦の音楽・効果音・ドット絵](CROWN_AUDIO.md)
- [開発記録　蛍石の迷宮　試験記録](EXPEDITION_TESTS.md)
- [開発記録　Kingdom 旧Phaser版の実装調査（保存資料）](LEGACY_IMPLEMENTATION.md)
- [開発記録　水門の王冠](SLUICE_CROWN.md)

[大陸の試合記録](continent-matches.csv) ・ [都市と遺産の試合記録](realms-matches.csv)

## 一覧の検証

リポジトリのルートで `node tools/build-reference.mjs --check` を実行する。ゲーム定義の変更後は `node tools/build-reference.mjs` で4表を再生成し、`--json` で外部図鑑用の値を確認できる。
