---
name: ui-review
description: UI 変更（features/・app/・components/）を配置・stories・検証・見た目（DESIGN.md）の規約でレビューする手順の正本。自分で見直すときに読む。別 context に任せるときは ui-conventions-reviewer。認可は扱わない。
---

# UI 変更のレビュー

`git diff` と未追跡ファイルの UI の変更（`.tsx`・CSS・stories・fixture・spec・文言）を、次の規範に照らす。先に読み、指摘の根拠には該当箇所を示す。

- [コード配置と命名](../../../docs/development/conventions.md#コード配置と命名)と[UI](../../../docs/development/conventions.md#ui)、[テスト方針](../../../docs/development/testing.md)
- 見た目は [DESIGN.md](../../../DESIGN.md)、文言は[用語集](../../../docs/glossary.md)

lint・型・`check:feature-layout`・`lint:boundaries` で分かることは読み直さない。検査に出ない次を中心に見る。

1. **stories**: 追加・変更した UI 部品に stories があり、実際の Props で変更した状態を再現しているか
2. **検証の層**: 振る舞いの変更に、その不具合を観測できる層のテストがあるか。親の DOM テストで検知できるなら子の専用 spec を求めない。色・アニメーション・固定 px だけを確かめる browser テストは stories へ移すよう指摘する。存在しない loading / empty / error を要求しない
3. **fixture とモック**: 生のテストデータや固定コンテンツをコンポーネントに書いていないか
4. **見た目**: 定数の文字列に書いた既定パレット（lint が見ない）や、DESIGN.md の文章にしかない基準（主色は次にやることだけ、状態色は役割ごとに 1 色、付箋に常時の枠を付けない、押せないボタンは破線、ダイアログに説明を足さない等）

認可・可視性は `authz-security-reviewer` の担当。

## 出力

日本語で、各指摘に `must-fix` / `should-fix` / `nit` と `ファイルパス:行番号`、根拠の文書と節を付ける。欠けている検証は「どの不具合を検知できないか」で書く。人の目が要る見た目は、確かめる story と状態を挙げる。
