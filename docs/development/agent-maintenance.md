# エージェント指示の保守

指示・skill・hook を変えるときに使う。採用理由と過去の実走結果は[2026年9月以降の保守記録](../archive/agent-guidance-maintenance-2026-09.md)。

## 何を書くか

- 1 行ずつ「無いと実際に間違えるか」で決める。コードや設定を読めば分かる事、モデルが言わなくてもできる事、CI・lint・テスト・hook が守る事、終わった話は書かない。残す決まりは、理由ごと短くする。
- 毎回要る判断だけを `AGENTS.md` に置く。作業ごとの知識は参照先、特定の画面や文言の決まりは ADR・[開発規約](conventions.md)・DESIGN.md に置く。機械で検査できる細則は [ast-grep](../../rules/ast-grep/)・[配置検査](../../scripts/check-feature-layout.mts)・[DB lint](../../.tbls/) に任せる。
- 柵（hook・CI の検査・GitHub の保護）は、背景と外してよい条件を[柵の台帳](guardrails.md)に書く。ADR の書き方は [writing.md](../adr/writing.md) が正本で、指示や skill に写さない。
- メンバーの AI エージェントは作業ディレクトリの指示ファイルを 1 種類だけ読み、確実に読まれるのはルートの `AGENTS.md` だけなので、メンバー向けの決まりもそこに置く。
- `AGENTS.md` の末尾の Next.js の節は `next dev` が書き戻すので消さない。

## 入る量を週 1 回見直す

`npm run context:usage` が、この PC に残る会話の記録から、起動時の内訳（実測の合計つき）・都度読まれた物・指示書の大きさを、前の 7 日と並べて出す（期間は `-- --days 14`、保存は `-- --json`）。CI の検査や柵にはしない。見るのは次の 4 つで、当てはまった物だけを直す。

| 見る所 | 直す目安 | 直し方 |
| - | - | - |
| 起動時の「実測の合計」 | ループが 30,000、人が見る会話が 40,000 を超えた。または前の週より 3,000 以上増えた | 超えたら、使わない物を外す設定が起動に間に合っていない。Orca の Hooks が [README](../../README.md#orca-の-worktree) の形かを見る。増えた時は、増えた種類を内訳で探す。コネクタ・plugin・skill の説明・道具なら `scripts/trim-agent-startup.sh` に足す |
| 都度の「合計」の上位 5 つ | 前の週の 1.5 倍を超え、会話の数は増えていない | 全文を読ませている参照を節への参照に変えるか、用途の違う内容を別の文書に分ける |
| 指示書の大きさ | `AGENTS.md` が 2,500 を超えた、ほかが前の週より 2 割増えた | 上の「何を書くか」で 1 行ずつ見る |
| 見積もりの合計と実測の差 | 1 割を超えた | 知らない種類が増えたか、モデルが替わった。`estimateTokens` の係数を測り直す |

指示書を短くするときは、代表の仕事を前と後で 2 回ずつさせて出来を比べる。新しいモデルに替えたときも同じ仕事で比べ、差が出ない行を消す。

## 共有スキルの正本

スキルは `.agents/skills/<skill-name>/` に実体を置き、`.claude/skills/<skill-name>` から相対 symlink で参照する（[ADR 0005](../adr/0005-shared-skills.md)）。`CLAUDE.md` は `AGENTS.md` への symlink。開発のエージェントは Claude Code に絞る（[ADR 0051](../adr/0051-claude-code-only-dev-agent.md)）。個人の履歴・認証情報・ユーザースキル・`.eval-loop/` はコミットしない（`.eval-loop/` の既存の状態は消さない）。

変えた後は `npm run check:agent-harness` を回す。見るのは、共有スキル・AGENTS.md・docs/loop・`.claude/agents` の symlink・frontmatter・リンク先のファイル・`npm run` の実在だけ。アンカー、URL、hook の発火、モデルの判断は見ないので、見出しを変えたらリポジトリの中を検索する。

明示呼び出し専用のスキルは `disable-model-invocation: true` にする。[release](../../.agents/skills/release/SKILL.md) を変えたら、`/release` だけで本文が選ばれ、リリースの相談・ノートのレビューでは選ばれないことを確かめる。検証で Issue の作成（`--dry-run`）や公開（fake operator）の副作用を起こさない。

## hooks

Claude の hooks は [.claude/settings.json](../../.claude/settings.json)、git の hooks は `.githooks/`。回す中身は[テスト方針](testing.md#手元の-hooks-で止める)。
SessionStart の [mise-env.sh](../../.claude/hooks/mise-env.sh) は、Claude Code の Bash が起動時の PATH を使い続けて `mise.toml` を読まないため、`mise env` の結果を `CLAUDE_ENV_FILE` へ書く（[依存関係の保守](dependencies.md#nodejsとnpm)）。
