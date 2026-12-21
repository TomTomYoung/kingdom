# Kingdom 開発資料

[Kingdom の始め方と統合仕様](UNIFIED.md)　研究、建設、遠征、他国との戦争、自由都市・遺産、魔王討伐を一つの対局で進めます。新規ゲームでモードを選ぶ操作はありません。

## 実装履歴

以下は各機能を導入した当時の記録です。現在の開始方法と保存先は上の統合仕様を参照してください。

[大陸図鑑　自由都市・自然遺産・世界遺産](REALM_ATLAS.md)　各18件の効果、協定と再編入の条件。

2026-12-21　[大陸争覇と大きな地図](CONTINENT.md)を追加しました。4か国・6か国のAI対戦と、年代記の地図サイズ選択に対応しています。

2026-12-20　[魔王討伐と魔境](FRONTIER.md)を年代記、王冠戦、AIとの都市争奪戦に追加しました。

2026-12-21　[大陸争覇の手引きと図鑑](CONTINENT_GUIDE.md)に、最初の徴兵、自由都市・自然遺産・世界遺産の基本18件と追加36件の違い、[本編の対戦記録](REALMS.md)をまとめました。

2026-12-17　[三層地図と資源配分](LAND.md)を追加しました。2026年12月18日から当時の全10モードの新規開始で三層地図が標準です。

2026-12-17　[年代記](CHRONICLE.md)で[蛍石の迷宮](EXPEDITION.md)へ出発できるようになりました。[試験記録](EXPEDITION_TESTS.md)に再現方法があります。

2026-12-16　[王冠戦の音楽・効果音・ドット絵と試聴室](CROWN_AUDIO.md)を追加しました。現在は画像35点、BGM5曲、終止曲を含む効果音40点です。

2026-12-16　[王冠戦の遊び方・難易度・検証](CROWN.md)を追加しました。上部の「王冠戦」から開始できます。既存8モードの勝敗条件と手動保存枠を維持しています。

- [魔力波・範囲魔法の配分と合算](AREA_MAGIC.md)
- [魔弾・魔法被害と抵抗](MAGIC_ABILITIES.md)
- [地図中心の画面構成と操作の入口](UI_LAYOUT.md)
- [手番の未処理行動・個別スキップ・終了精算](TURN_FLOW.md)

確認・更新日　2026-12-21

新規ゲームは全11モードです。国づくりと迷宮探索は[年代記](CHRONICLE.md)、30ターンで聖域を競うなら[王冠戦](CROWN.md)、国家AIと戦う長期戦なら[大陸争覇](CONTINENT_GUIDE.md)を選びます。[水門の王冠](SLUICE_CROWN.md)は専用の入口がある独立戦役です。

## 現在地と読み方

開拓者の生産・購入、都市建設、護衛の維持、新都市選択と保存互換を利用できます。都市別の領土・市民作業・文化／Gold取得、二都市運営と都市切替・産出内訳も利用できます。弓兵・弩砲と7攻撃、敗北非占有、旧37セル保存を維持します。戦術AIと部隊撃破・40ターン期限の遭遇戦勝敗を追加しました。増援戦のAIは兵の生産・購入・編成も行います。新規版では護衛付き都市拡張AIも利用できます。三層地図では都市ごとに7種類の発展方針を選択できます。年代記では[最大4隊の並行遠征](EXPEDITION.md)と地上の命令が同じターンで進みます。

まず[現行実装](CURRENT_IMPLEMENTATION.md)、[課題](STATUS.md)、[次作業](HANDOFF.md)を確認してください。操作は[戦闘操作](COMBAT_OPERATIONS.md)と[地図操作](MAP_OPERATIONS.md)、定義・配分・保存互換は[遠隔仕様](RANGED_COMBAT.md)にあります。都市操作・所属・保存移行は[CITY_MANAGEMENT.md](CITY_MANAGEMENT.md)、[AIと遭遇戦](AI_SCENARIOS.md)も参照してください。[部隊再編](PARTY_MANAGEMENT.md)の補充・合流・分割とAIの補充・合流判断も実装済みです。[都市占領と都市争奪戦](CITY_CONQUEST.md)も追加しました。[都市耐久・城壁・攻城](CITY_SIEGE.md)も実装しました。[都市反撃と城壁建設AI](CITY_RETALIATION.md)を版2の新規対局に追加しました。[休養・回復・戦闘不能者の離脱](PARTY_RECOVERY.md)も新規対局で利用できます。[生産キュー編集UI](PRODUCTION_QUEUE.md)も実装済みです。[能動的な都市砲撃](CITY_BOMBARDMENT.md)も新規版3で実装しました。[研究の選択・進捗・施設解禁](RESEARCH.md)を新規版に追加しました。[解禁施設へのAI投資](AI_INFRASTRUCTURE.md)を新規増援戦・都市争奪戦へ追加しました。[都市拡張AI](AI_EXPANSION.md)も新規版に追加しました。[治癒と能動能力](ACTIVE_ABILITIES.md)の最小実装も新規増援戦・都市争奪戦へ追加しました。[攻撃魔法の魔弾](MAGIC_ABILITIES.md)も新規版2へ追加しました。[横列の範囲魔法・魔力波](AREA_MAGIC.md)を新規版3へ追加しました。次工程候補は有限チャージの補充手段1件です。

起動は `npm run dev`、検証は `npm test`、`npm run check`、`npm run check:assets`。Canvas 2D／DOM・ES Modules・Node標準テストを使い、Phaser／Vite／Vitestは使いません。プレイヤー向け名称・費用・操作は[Kingdom Wiki](../wiki/README.md)で確認できます。

目標仕様の受入条件は実装完了の宣言ではありません。旧Phaser版の調査は[保存資料](LEGACY_IMPLEMENTATION.md)です。過去のテスト・素材記録はSTATUSと素材QAの各日付の節に保持しています。

## 文書

1. [SPECIFICATION.md](./SPECIFICATION.md): 目標となる規範仕様
2. [RESOURCE_MODEL.md](./RESOURCE_MODEL.md): 軍事力、統治力、mana、人的資源
3. [PARTY_FORMATION.md](./PARTY_FORMATION.md): PartyとFormation
4. [POPULAR_SUPPORT.md](./POPULAR_SUPPORT.md): 人心、加入、忠誠、維持
5. [ACTION_SYSTEM.md](./ACTION_SYSTEM.md): Civ6準拠の移動、攻撃、チャージ、特殊行動
6. [DAMAGE_GRID.md](./DAMAGE_GRID.md): Party内9グリッドとダメージ配分
7. [COMBAT_SYSTEM.md](./COMBAT_SYSTEM.md): 戦闘力、ダメージ、反撃、負傷、士気、回復
8. [CURRENT_IMPLEMENTATION.md](./CURRENT_IMPLEMENTATION.md): 現行ES Modules版の挙動・API・UI・制約
9. [STATUS.md](./STATUS.md): 実装段階・現行の既知課題・テスト結果
10. [HANDOFF.md](./HANDOFF.md): 次作業・修正優先度・受入条件
11. [CIV6_REFERENCE.md](./CIV6_REFERENCE.md): Civ6準拠点と独自分岐の調査記録
12. [LEGACY_IMPLEMENTATION.md](./LEGACY_IMPLEMENTATION.md): 旧Phaser版の調査・旧不具合（保存資料）
13. [ASSET_LIST.md](./ASSET_LIST.md): AIPaint・AIMusicを使う素材制作一覧と優先順位
14. [ASSET_PREVIEW.md](./ASSET_PREVIEW.md): 初回27素材の画像一覧・音声ファイル・検査状況
15. [ASSET_AUDIT.md](./ASSET_AUDIT.md): 既存を含む全必要素材、制作・適用順、最新進捗
16. [ASSET_INTEGRATION_QA.md](./ASSET_INTEGRATION_QA.md): 接続32点の動作検証と残る聴取確認

17. [COMBAT_OPERATIONS.md](COMBAT_OPERATIONS.md): 二国交互操作・遠隔照準・護衛・予測
18. [RANGED_COMBAT.md](RANGED_COMBAT.md): 新兵種・7攻撃定義・payload・命中・範囲配分・保存互換
19. [CITY_MANAGEMENT.md](CITY_MANAGEMENT.md): 都市別の領土・市民作業・取得・都市切替・旧保存移行

20. [AI_SCENARIOS.md](AI_SCENARIOS.md): 戦術AI・増援AI・勝敗と保存
21. [PARTY_MANAGEMENT.md](PARTY_MANAGEMENT.md): 補充・合流・分割のCommand・行動終了・参照修復

22. [CITY_CONQUEST.md](CITY_CONQUEST.md): 都市占領・所有権移管・都市支配目標・都市0の敗者

## 確定した目標方針（実装完了を意味しません）

1. ソロでは敵対王国をAIが操作します。
2. マルチでは各王国をHumanまたはAIへ割り当てます。
3. 資源処理はターン開始時です。
4. 都市Productionはターン進捗、Gold等は全額即時購入です。
5. UnitとPartyの行動はCiv6準拠とし、移動力、攻撃回数、有限チャージ、Ability固有コストを分離します。
6. WorldMapの運用単位としてPartyを持ちます。
7. Party内部の配置としてFormationを持ちます。
8. manaを正式資源とします。
9. science、production、gold、mana、人的資源がMilitaryPowerを形成します。
10. religion、culture、制度、統治人材がGovernanceCapacityを形成します。
11. foodは国内人口とnativeHumanResourcesを生みます。
12. religionとcultureは国外Affiliate、移民、専門家、英雄候補を獲得できます。
13. Religion、Culture、Scienceの独立勝利は設けません。
14. 全システムは軍事力、統治力、国家間競争、Dungeon攻略へ収束します。
15. Partyは最大5名で、それ自体を一つの戦闘Unitとして扱います。
16. 人心は人物やPartyの加入時に支払い、毎ターン維持にも使う王国資源です。
17. 人心不足は個別の忠誠を段階的に悪化させ、命令拒否、離脱、離反を引き起こします。
18. WorldMapではPartyを行動主体とし、内部Unitを個別移動させません。
19. 通常攻撃は一ターン一回で行動終了とし、追加攻撃や攻撃後移動はAbilityで例外化します。
20. Party最大5Unitを3×3 Gridへ配置し、Gridは対象選択、庇護、狙撃、範囲、Damage配分にだけ使います。
21. UnitはIndividual、Detachment、Construct、Monster、Swarmの尺度を持ちます。
22. 通常攻撃は原則命中し、近接攻撃は相互Damage、Named CharacterはHP0で原則Downedになります。

## 過去の調査記録（2026-10-16）

既存doc・Wikiと現行ソースを照合し、現在地・課題・再開手順を更新しました。ゲーム本体、目標ルール、素材は変更していません。既存資料にある画像の目視・音声解析結果は過去の制作記録であり、今回素材検査を再実行したわけではありません。


## 2026-11-01 都市拡張AI

新規増援戦・都市争奪戦に、開拓者の確保・護衛・安全な経路・都市建設を追加しました。旧版なし保存のAIは変更しません。6生存兵、購入後Gold72以上、同時開拓者1体、暫定3都市までの方針です。[条件・操作・制約・検証](AI_EXPANSION.md)。
