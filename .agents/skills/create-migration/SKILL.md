---
name: create-migration
description: D1 migration を規約（連番採番・戻せる意図・最小スコープ）に沿って作成し、ローカル適用と worker テストまで検証する
argument-hint: <変更内容の説明>
disable-model-invocation: true
---

# D1 migration 作成

`$ARGUMENTS` の D1 migration を作り、ローカル適用まで検証する。

- **本当に D1 か。** ルームの中の真実（メンバー・付箋）は RoomDO が持ち、D1 の rooms 行は「招待コード -> ルーム解決」のディレクトリにすぎない。RoomDO のデータなら、この手順ではなく [Migration](../../../docs/development/conventions.md#migration) に従う
- API 境界に現れる変更は、先に [contract-change](../contract-change/SKILL.md) の手順で `contracts/` を変える

1. D1 に触れる spec に期待する振る舞いを足し、`npm run test:workers -- <spec のパス>` で失敗を確かめる
2. `workers/migrations/` に `NNNN_snake_case_name.sql`（既存の最大番号 + 1）を作る。1 ファイル 1 意図。additive（`CREATE TABLE` / `ADD COLUMN`）を優先し、`IF NOT EXISTS` で冪等に見せかけない
3. 破壊的変更（`DROP` / データ変換）は別の migration に分け、適用前にユーザーへ確認する
4. `npm run check:migrations`（番号の重複）、`npm run db:migrate`（ローカル適用）、同じ spec の green、`npm run test:workers` を確かめる
