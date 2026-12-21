# Kingdom Party・Formationの実装範囲

[遊び方](UNIFIED.md) ・ [総目次](README.md)

3行3列の隊列に最大5人。初期部隊は戦士2人・弓兵2人・弩砲1基。「部隊詳細」で構成員、現在HP、射程、士気、結束、効果を確認する。部隊戦力は生存戦闘員の現在HP合計。開拓者は合計HPには含まれるが攻撃には参加しない。

[現行の仕様](CURRENT_IMPLEMENTATION.md) ・ [機能別の資料](README.md)

設計資料には未採用の仕様と開発時の数値を含む。新規対局に適用される数値は次の一覧を参照。

[発展90項目](RESEARCH.md) ・ [陸上兵種110種・開拓者・海軍3種](UNITS.md) ・ [区画42種](DISTRICTS.md) ・ [都市施設20種と区画内施設165種](BUILDINGS.md)

<details>
<summary>統合前の仕様・試験条件を読む（当時の画面名と操作を含む）</summary>

以下は旧セーブの保守と開発経緯のための記録。旧画面の起動手順は現在の新規対局には使えない。[当時の原文](https://github.com/TomTomYoung/kingdom/blob/1a8536d79360afd2f2dcef25529d62f7fb555cab/doc/PARTY_FORMATION.md)

更新日: 2026-10-30（現行実装の区分のみ更新。目標仕様は維持）

## 0. 現行実装との区分

本文は目標モデルです。現行実装は [CURRENT_IMPLEMENTATION.md](./CURRENT_IMPLEMENTATION.md)、未修正課題は [STATUS.md](./STATUS.md) を参照してください。開始基準はmain / 78cd406（PR #6）とPR #7の97285c1です。遠隔戦闘・敗北非占有・開拓者・AIに加え、補充・合流・分割を追加しました。

CreateParty、SetFormation、MoveParty、AttackParty、SetGuardOrderを実装しています。作成Commandは同じ場所の自国未編成Unitを1〜5体に制限します。実キーはid、unitIds、formation、movementMaximum、attacksMaximumで、本文のpartyId／memberUnitIds等と同名ではありません。

UIは選択セルの未編成Unitを1〜5体選んで作成、部隊・Unit選択、経路移動、3×3配置編集、詳細表示、敵選択・照準・予測・攻撃・護衛設定・ログに対応します。戦士・弓兵・弩砲を生産購入でき、各国5体の遠隔対戦から7攻撃定義を試せます。Unit／Slot指定、横列・縦列・十字・貫通とTaunt／Coverを実装し、正面・公開配置を前提とします。待機兵の補充・合流・分割を実装しました。解散・任意離脱・手動Leader設定・Inventory／Supplies／Expeditionは未実装です。

最大移動力は固定2、攻撃回数は1です。能力集約は参加Unitの平均×cohesionで、遠隔は攻撃定義の兵種と各Unit自身の射程を検証します。Leader・軍師・Formation・loyalty・補給などによる目標の相乗効果は未実装です。K-10を修正し、活動中Partyだけが地図を占有します。敗北PartyはUnit・HP0・所属・配置・位置を保持した履歴となり、同じセルへの進入・通過・新規部隊作成を妨げません。死者復活・自動進軍・戦利品取得は追加していません。

2026-10-30: ReinforceParty／MergeParties／SplitPartyを追加しました。関係部隊の移動・攻撃・反応を終了し、HP・容量・所属と配置を維持します。隣接・地形費・5体上限・護衛の扱いなど暫定規則は[部隊再編](PARTY_MANAGEMENT.md)を参照してください。

## 1. 定義

Partyは最大5名のUnitを束ねて移動、補給、探索、戦闘する永続的な運用単位であり、それ自体を一つのUnitとして扱います。FormationはParty内部のUnit配置、役割、指揮関係です。最大5Unitを3×3 Gridへ置き、対象選択とDamage配分に使用します。

## 2. 階層

1. Unit

   人物、小隊、兵器、魔物などの最小運用単位です。Individual、Detachment、Construct、Monster、SwarmのscaleClassを持ちます。

2. Party

   Unitの集合、指揮官、Inventory、Supplies、移動状態を持ちます。

3. Formation

   構成員をFront、Middle、RearとLeft、Center、Rightからなる9Slotへ割り当てます。GridはDamage配分専用です。

WorldMapではPartyを一つのTokenとして扱い、戦闘またはDungeonでFormationを展開します。

## 3. Partyデータ

partyId、ownerId、partyType、leaderUnitId、memberUnitIds、formationId、location、mode、movementMax、movementRemaining、attacksMax、attacksRemaining、abilityStates、buildCharges、reactionCharges、activationState、commandCapacity、supplies、inventory、carriedLoot、morale、loyalty、supportUpkeep、statusEffects、expeditionIdを持ちます。memberUnitIdsは0から5件とし、6件目の加入を拒否します。

## 4. Party操作

CreateParty、DisbandParty、AddUnitToParty、RemoveUnitFromParty、SplitParty、MergeParties、SetLeader、SetFormation、MoveParty、EnterDungeon、ExitDungeon、ResupplyPartyをCommandとして実装します。

## 5. Party種別

1. Army Party
2. Expedition Party
3. Scout Party
4. Convoy Party
5. Religious Mission
6. Cultural Mission

種別ごとに許可Unit、行動、維持、Formation、目的をRulesetで変えます。

## 6. Formation

FormationDefinitionはformationId、gridSlots、allowedRoles、requiredRoles、minMembers、maxMembers、statModifiers、targetingRules、damagePatterns、guardRules、movementModifier、retreatModifier、supplyModifier、manaCost、commandCost、prerequisitesを持ちます。

3×3 GridはDamage解決だけに使用します。Grid内距離をWorldMap Movement、Dungeon Movement、射程、行動順として扱いません。

## 7. Damage Grid

GridはFrontLeft、FrontCenter、FrontRight、MiddleLeft、MiddleCenter、MiddleRight、RearLeft、RearCenter、RearRightの9Slotです。最大5Unitを任意に配置します。

Frontは通常攻撃を優先して受けます。GuardはDamageの一部を肩代わりし、InterceptはPrimary Targetを自分へ変更し、Tauntは対象未指定攻撃を引きつけます。

攻撃側はAttack Definitionが許可する場合、Unit、Slot、Roleを指定できます。後列を直接狙う場合もCover、Guard、Accuracy、Evasion、Stealthを解決します。

Row、Column、Cross、Adjacent、All、Pierce、ChainのDamage Patternを同じGrid上で処理します。詳細は DAMAGE_GRID.md を参照してください。

## 8. 移動と維持

WorldMapのParty movementは構成Unit、Formation、地形、道路、輸送、Suppliesから算出します。初期規則では最も遅い必須Unitを基準にします。

全Party共通のactionsRemainingは持たせません。通常攻撃は一ターン一回、移動はmovementRemainingの範囲、建設と特殊能力は個別ChargeとAbilityDefinitionに従います。通常攻撃後は行動終了とし、追加攻撃や攻撃後移動は専用Abilityで許可します。

PartyはUnitごとのgold upkeep、Supplies、必要に応じてmanaと人心維持費を消費します。人心維持費は所属人物の野心、希少性、価値観、遠征環境、Leaderとの相性から算出します。Leaderのcharisma、戦勝、十分な補給、約束履行は維持費またはloyalty低下を軽減します。大規模Partyと高度FormationはCommand CapacityとGovernanceCapacityを要求します。

## 9. 戦闘

地上戦ではParty対Partyを基本とし、Partyを単一CombatUnitとして解決します。戦闘規則の正本は COMBAT_SYSTEM.md です。PartyParameterは構成員の能力を集約した後、Leader、軍師、charisma、Formation、役割充足、相性、士気、loyalty、補給、mana支援のModifierを適用します。このため、算出結果は構成Unitパラメータの単純合計を上回ることも下回ることもあります。Dungeon戦では同じPartyをSlotへ展開し、UnitごとのSkill、対象、位置、状態を詳細に扱います。

地上用とDungeon用に同じUnitを複製してはいけません。行動規則は ACTION_SYSTEM.md を参照してください。

## 10. 後続バランス調整

最大5Unit・9Slot・共有Resolverという主要な構造は確定済みです。BaseAggregationの具体式や実装上の詳細は残るため、現行の平均値を最終仕様とせず、次の数値を実装テスト後に調整します。

1. scaleClass混成時のcommandCost
2. Formationごとの具体的Modifier
3. 戦闘中RepositionのAbility Cost
4. Formation解禁に必要なscience、culture、institution、訓練値
5. 援軍参加時の次ターンPenalty
6. CriticalからDeadへ至る確率と救命難度

</details>
