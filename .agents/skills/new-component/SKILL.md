---
name: new-component
description: features/・app/・components/ に新しい UI 部品（.tsx）を作るときの手順。
argument-hint: <component-name> [配置先ディレクトリ]
---

# 新規 UI コンポーネント作成

先に[コード配置と命名](../../../docs/development/conventions.md#コード配置と命名)・[UI](../../../docs/development/conventions.md#ui)・[テスト方針](../../../docs/development/testing.md)・[DESIGN.md](../../../DESIGN.md) を読む。

1. 配置先を決める。ドメイン UI は `features/<feature>/`（5 箱なら `molecules/` を起点）、汎用部品は `components/ui/`、1 ルート専用の組み立てだけ `app/`
2. 親の DOM テストや既存 spec で不具合を検知できるなら、専用 spec を作らず既存を拡張する
3. 実装 `<name>.tsx`・`<name>.stories.tsx`・必要なら `<name>.fixture.ts` を同居させる。spec と stories は fixture を共有する
4. 見た目は DESIGN.md のトークン名と既存の部品（付箋・ボタン・ダイアログ等）に合わせる
5. [ui-review](../ui-review/SKILL.md) の観点で見直す
