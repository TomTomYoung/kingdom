# Wikiの更新方法

[Wiki入口](README.md) ・ [総目次](../doc/README.md)

新規対局の入口は [createKingdomGame](../src/core/continent.js)。旧セーブの復元処理、企画時の説明、試験用の開始条件と区別する。能力は数値、実際の処理、画面の順で確認する。

発展と生産物を変えたら、リポジトリのルートで `node tools/build-reference.mjs` を実行し、`node tools/build-reference.mjs --check` で差分を検出する。目次、用語、個別項目、外部図鑑とNotionの対応表も確認する。

ゲーム側の変更を伴う場合はテストと新規開始、保存・再開を確認する。古い検証結果には対象を明記する。

[統合前の記録](https://github.com/TomTomYoung/kingdom/blob/1a8536d79360afd2f2dcef25529d62f7fb555cab/wiki/EDITING.md)
