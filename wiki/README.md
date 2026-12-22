# 黎明王国 Wiki

[単独出撃・部隊化・部隊生産](../doc/PARTY_MANAGEMENT.md)　都市で生産・購入した兵はすぐに動かせます。「部隊化」で地図の＋印か一覧から陸路3マス以内の仲間を選べます。

[アイテム34種と共通スロット](../doc/ITEMS.md)　地図の「アイテム」から、ユニット3枠、施設ごとに2枠へ配置できます。領土外のユニットは同じ部隊内でのみ移動・交換できます。盗賊の宝は「倉庫・売却」で装備・展示・売却を選べます。

[宗教と信仰](../doc/FAITH.md)　地図上部の「宗教」から、創始・布教・国教の変更を行える。土着信仰と都市で自然発生する宗教が共存し、他国AIも複数の宗教を創始する。各都市の主流は産出・人心に、国教は軍の戦力に影響する。

[4か国で遊ぶ](https://tomtomyoung.github.io/kingdom/) ・ [6か国で遊ぶ](https://tomtomyoung.github.io/kingdom/?radius=24&nations=6) ・ [図鑑を検索](https://tomtomyoung.github.io/altchan-pages/kingdom-guide.html)

標準は地図117、半径18の1,027マス、自国とAI 3か国。メニューで地図番号、広さ、国数、自由都市・遺産の配置を変更できる。半径24の1,801マス、6か国でも研究、都市建設、戦争、外交、迷宮遠征が同じ対局で進む。

他国の都市をすべて制圧するか、魔王ヴェルガに最後の一撃を与えると勝利する。自由都市は制圧対象外。最後の自都市を失うと敗北し、第120ターン終了時に未決着なら引き分け。

[最初の手番](../doc/UNIFIED.md) ・ [用語集](GLOSSARY.md) ・ [仕様と実装](../doc/README.md) ・ [編集方法](EDITING.md)

## 一覧

[発展90項目](../doc/RESEARCH.md) ・ [陸上兵種111種・開拓者・海軍3種](../doc/UNITS.md) ・ [区画42種](../doc/DISTRICTS.md) ・ [都市施設20種と区画内施設165種](../doc/BUILDINGS.md)

[発展ツリー](technologies/README.md) ・ [兵種](units/README.md) ・ [区画](districts/README.md) ・ [施設](buildings/README.md) ・ [能動能力](abilities/README.md) ・ [地形と地質](terrain/README.md) ・ [資源](resources/README.md)

[自由都市・遺産54件](../doc/CONTINENT_GUIDE.md) ・ [魔王・蛮族・魔物の巣](../doc/FRONTIER.md)

## ルール

- [行動と保留](rules/actions.md)

- [全体ターンと手番](rules/turns.md)

- [他国のAI](rules/ai-development.md)

- [都市と建設](rules/cities.md)

- [通常戦闘と攻城](rules/combat.md)

- [二つの迷宮](rules/dungeons.md)

- [能動能力](rules/abilities.md)

- [開拓と他国の動き](rules/expansion.md)

- [編成と部隊詳細](rules/parties.md)

- [人口と作業地](rules/population.md)

- [休養と離脱](rules/recovery.md)

- [目標を選ぶ](rules/research.md)

- [都市の領土](rules/territory.md)

- [勝利と敗北](rules/victory.md)

- [軍事力・統治力・負荷](rules/governance.md)

研究90項目と、兵種110・区画42・都市施設20・区画内施設165の解禁、生産、基本性能を実装済み。開拓者は別枠。軍師の常時強化、暗殺専用の指定攻撃、転職と経験継承、一部の固有効果は構想段階。

新規対局の保存枠は `kingdom-unified-v1`。旧セーブだけは保存時のルールで再開する。開始URLに以前の `mode` 指定を付けても新規対局のルールは変わらない。
