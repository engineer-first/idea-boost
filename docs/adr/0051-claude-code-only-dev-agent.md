---
id: "0051"
date: "2026-12-10"
---

# ADR 0051: 開発のエージェントを Claude Code に絞り、手元の検査を hooks で保証する

## Context

このリポジトリを開発しているのは、オーナーとメンバー 1 人の Claude Code と、メンバーが併用する Hermes Agent（`AGENTS.md` を読む）だけになった。それでも Codex・OpenCode 向けの整形の hook・設定、スキルの付属ファイル、それらを確かめるテストと文書が残り、同じ整形を 3 か所から呼ぶ作りと、その説明の保守が続いていた。

一方で、git の hooks は無く、手元で止められたはずの lint の落ちが CI まで届いていた（2026-12 の 2 日で 2 本）。Claude Code の Stop の検査は未 commit の変更しか見ないため、途中で commit した変更は手元で検査されずに push されていた。

## Decision

開発で使うエージェントは Claude Code に絞る。Codex・OpenCode 向けの設定と、それを確かめるだけのテスト・文書の記述は持たない。`AGENTS.md` は指示の正本として残し、`CLAUDE.md` はその symlink を保つ。Hermes Agent など `AGENTS.md` を読むエージェントが同じ指示に従えるようにするためである。

共有スキルの置き場所（`.agents/skills` を実体、`.claude/skills` を symlink）は変えない。置き場所を移すと多数の文書のリンクを書き換えることになり、写しの同期は元から無く、確かめる検査も速いためである。

手元で確実に止められて速い検査（format・lint・型・変更に関係するテスト）は、Claude Code の hooks と git の hooks（commit と push の前）で保証する。git の hooks は worktree で共有される設定で入れ、Claude Code から迂回できないようにする。全件の検査は引き続き CI が持つ。

### 本ADRで決定しないこと

hooks で回す検査の中身と時間の目安は [テスト方針](../development/testing.md#手元の-hooks-で止める)、指示とスキルの保守は [エージェント指示の保守](../development/agent-maintenance.md) に委ねる。CI からどの検査を外すかは CI の構成の判断として扱い、本 ADR では決めない。

## Consequences

良い影響は、整形・検査の呼び出し口が Claude Code と git の 2 つになり、保守する設定と文書が減ること。CI で落ちて往復する前に手元で止まり、Stop で通した状態は push で回し直さない。

悪い影響は、Codex・OpenCode で開発すると、編集のたびの整形と Stop の検査が効かないこと。git の hooks は効くので、commit と push の前には止まる。push の前に関係するテストを回すため、push に十数秒かかる。

中立の影響として、関係するテストは import をたどる近似で選ぶので、取りこぼしは CI の全件が拾う。Claude Code 以外のエージェントで開発するメンバーが加わったときと、hooks の時間が push で 30 秒を超えるようになったときに見直す。

## Alternatives Considered

- スキルの実体を `.claude/skills` に移し、symlink と検査をやめる案：文書・指示から `.agents/skills` への参照が多く、書き換えの量に比べて得るものが小さい。Hermes Agent などが `.agents/skills` を探す余地も残せる。

## Related ADRs

- ADR 0005：共有スキルの正本を `.agents/skills` に置く判断。置き場所は残し、Codex が正本を直接読むという理由だけが本 ADR で無くなる。

## References

- 2026-12-10 のオーナーの依頼：「PR のマージまでを速くする。AI の hooks で保証し、hooks の速度自体を速くする。開発しているのはオーナーとメンバーの Claude だけなので、Claude 以外の対応は減らしてよい」。何を消し何を残すか、git の hooks で何を保証するかは AI の提案。
- [PR #2031](https://github.com/engineer-first/idea-boost/pull/2031)：git の hooks と、Stop と push で共有する検査を入れた。lint の落ちの件数は同 PR の依頼時点の集計による。
- 確認日：2026-12-10。[.claude/settings.json](../../.claude/settings.json)、[.githooks](../../.githooks/pre-push)、[verify-changes.sh](../../scripts/verify-changes.sh)
