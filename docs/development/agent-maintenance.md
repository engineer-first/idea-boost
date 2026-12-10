# エージェント指示の保守

チームでの導入と、指示・skill・hookを変更するときに使う。通常の実装では毎回読む必要はない。入口は[AGENTS.md](../../AGENTS.md)、作業別規範は[開発規約](conventions.md)、検証の選択は[テスト方針](testing.md)。採用理由と実走結果は[2026年9月以降の保守記録](../archive/agent-guidance-maintenance-2026-09.md)に残す。

## チームで使い始める

1. Gitのsymlinkを保持してcloneし、`mise install` と `npm ci` で開発環境を揃える。
2. `npm run check:agent-harness` で共有スキルの正本・Claude用symlink・frontmatter・本文の相対リンクを確認する。CIでも同じ検査を行う。
3. リポジトリを作業ディレクトリとしてCodex / Claude Codeを起動し、スキル一覧に対象が1件ずつ現れることを確認する。Codexは `$ci-triage`、Claude Codeは `/ci-triage` のように呼び出す。
4. Codexの `/hooks` で [.codex/hooks.json](../../.codex/hooks.json) の内容を確認して信頼する。定義が変わった場合も再確認する。ユーザー設定に同じ整形hookがある場合は、重複実行を避けるためどちらを使うか選ぶ。

| 作業                           | 共有する入口                                                                                                                                                                                                                                             |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI失敗の原因・保証範囲を調べる | [ci-triage](../../.agents/skills/ci-triage/SKILL.md)                                                                                                                                                                                                     |
| 作業Issueを起票する            | [create-work-issue](../../.agents/skills/create-work-issue/SKILL.md)                                                                                                                                                                                     |
| PBIを一緒に考える              | [pbi](../../.agents/skills/pbi/SKILL.md)                                                                                                                                                                                                                 |
| UI部品・境界・migrationを作る  | [new-component](../../.agents/skills/new-component/SKILL.md)、[ui-review](../../.agents/skills/ui-review/SKILL.md)、[contract-change](../../.agents/skills/contract-change/SKILL.md)、[create-migration](../../.agents/skills/create-migration/SKILL.md) |
| ローカル起動で確認する         | [verify](../../.agents/skills/verify/SKILL.md)、[サーバーの期限と停止](dev-server-lifecycle.md)                                                                                                                                                          |
| PR・リリース・貢献記録を作る   | [write-pr](../../.agents/skills/write-pr/SKILL.md)、[release](../../.agents/skills/release/SKILL.md)、[sprint-contribution](../../.agents/skills/sprint-contribution/SKILL.md)                                                                           |

Codexのhookは、stage済み・未stage・未追跡の対象ファイルの作業ツリーを整形する。
indexの自動更新はしないため、stage後に整形された差分は確認してからstageし直す。
`.mts` / `.cts` も対象で、ファイル自体がsymlinkならスキップする。
対象はまとめて `scripts/format-file.sh` へ渡し、Biome・remark をファイル数によらず1回ずつ起動する。
対象の選択と実際の整形は `scripts/format-changed-files.spec.ts` と
`scripts/format-file.spec.ts`、下位ディレクトリからの呼出しは
`scripts/codex-hooks.spec.ts` で検証する。

構造検査はhookの発火やモデルの判断品質を保証しない。hookを利用しない環境でも
手動のlint・テストとCIを実行する。Codexには毎ターン全テストを走らせるStop hookを追加しない。
Claudeの既存hooksは [.claude/settings.json](../../.claude/settings.json) で別途管理する。
ClaudeのSessionStart hook（[mise-env.sh](../../.claude/hooks/mise-env.sh)）は、`mise env` の結果を `CLAUDE_ENV_FILE` へ書き、
以後のBashが `mise.toml` で固定したNode・npmを使うようにする。Claude CodeのBashは起動時のPATHを使い続け、
ディレクトリごとの `mise.toml` を読まないため（[依存関係の保守](dependencies.md#nodejsとnpm)）。
ClaudeのStop hook（[verify-on-stop.sh](../../.claude/hooks/verify-on-stop.sh)）とgitの `pre-push` は、
同じ [verify-changes.sh](../../scripts/verify-changes.sh) で、developから分かれた後の変更に関係するlint・型・テストを回す。
`pre-commit` はstageしたファイルのlintと構成の検査だけを回す。回す中身と時間の目安は[テスト方針](testing.md#手元の-hooks-で止める)。
失敗時は型エラーの行か失敗したテストだけを最大80行返し、長いログを読み込ませない。全件の保証はCIで行う。
プロジェクト層とhook定義の信頼、実行時のcwdについては
[Codex公式Hooks](https://learn.chatgpt.com/docs/hooks) を参照する。

個人のCodex履歴、認証情報、ユーザースキル、実行中の引き継ぎ文書は配布物に含めない。
履歴から採用した判断と検証結果だけを保守記録へ残す。

ADRを書く・レビューする際の規約は[ADR運用](../adr/README.md)を正本とする。指示・skillへ複製せず、`npm run check:adr`で構造・索引・相対リンクを検査する。

メンバーの AI エージェント（Hermes Agent など）は作業ディレクトリの指示ファイルを1種類だけ読み、`AGENTS.md` が確実に読まれるのはルートだけなので、メンバー向けの踏みやすい決まり（ループとの境界・公開・秘密）を `AGENTS.md` の「メンバーとその AI エージェントが作業するとき」に置く。

## 保守する場所

- 常時必要な判断はAGENTS、作業別知識は参照先へ置く。静的検査できる細則は[ast-grep](../../rules/ast-grep/)・[配置検査](../../scripts/check-feature-layout.mts)・[DB lint](../../.tbls/)へ委譲する。
- [Claude設定](../../.claude/settings.json)と[Codex hooks](../../.codex/hooks.json)は別ランタイム。片方の実行結果をもう一方の保証にしない。
- `CLAUDE.md`はAGENTSへのsymlinkを維持する。参照先の移動ではAGENTS・skill・hook・コードコメントの経路を確認する。
- `.eval-loop/`はローカル作業状態。コミットせず、既存状態を削除しない。Markdown整形は変更対象を列挙する。
- Claude互換frontmatterの`argument-hint` / `disable-model-invocation`はCodex用validatorの制約と区別する。形式検証のために削除しない。

## 共有スキルの正本

共有スキルは `.agents/skills/<skill-name>/` に実体を置き、`SKILL.md` と付属する
`scripts/`・`references/`・`assets/`・`agents/` を同じディレクトリで管理する。
編集と文書からのリンクはこの正本へ揃える。Claude Code は各スキルを
`.claude/skills/<skill-name> -> ../../.agents/skills/<skill-name>` の相対 symlink で参照する。
新規追加時も実体と symlink をセットで用意する。

`.codex/skills/` に実体や互換リンクは置かない。Codex は `.agents/skills/` から読む。
OpenCodeも `.agents/skills/` を直接探索するため、`.opencode/skills/` にコピーを追加しない
（[公式の探索場所](https://opencode.ai/docs/skills/#place-files)）。
明示呼び出し専用の条件は Claude Code の `disable-model-invocation: true` と
Codex の `agents/openai.yaml` の `policy.allow_implicit_invocation: false` で保つ。
ツール固有の hooks・設定は従来の場所で管理し、`akapen` などのユーザースキルと
作業成果物は共有しない。採用理由と公式仕様は [ADR 0005](../adr/0005-shared-skills.md)を参照する。

移動・追加後は `npm run check:agent-harness` を実行する。この検査はinline Markdownリンクの
ファイル存在までを扱い、URLの到達性・アンカー・reference形式のリンクは読み合わせで確認する。
両ランタイムのスキル一覧で対象が1件ずつ読み込まれること、
symlink にリンク切れがないこと、付属ファイルと文書リンクが両経路から解決できることを確認する。
Issue 作成は `--dry-run`、リリース操作は fake operator を使い、検証のための公開操作は行わない。

## 参照ルーティングを確認する

ルートから次の経路を読み合わせ、必要な制約に到達することを確認する。これはagentの実走評価を代替しない。

| 作業               | 到達する規範                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| READMEの文言       | 文書のリンク・記載内容・整形検証                                                                                   |
| Issue作成・編集    | Issue運用の種類・PBI整理・sprint自動割当・Project状態・PR対応・App権限                                             |
| Nextの付箋UI       | 配置・Next同梱ガイド・UI・テスト方針。red先行、container/view、stories、適用される状態。共有状態変更なら認可も読む |
| ガイドの固定文言   | テスト方針からstory・文章・表示レビュー。表示条件の変更ならred先行                                                 |
| ボタンとhookの接続 | UI・テスト方針からDOM操作とcallback・状態変化                                                                      |
| 新しいUI部品       | new-componentからUI・テスト方針・DESIGN.md。storiesを維持し、親と専用specの重複を判断                              |
| UI変更のレビュー   | ui-review（Claudeは`ui-conventions-reviewer`経由）からUI・テスト方針・DESIGN.md。規約を書き写さない                |
| APIの閲覧権限      | 配置・API・共有状態と認可。否定系、visibleTo、Workerテスト                                                         |
| RoomDOのカラム     | 配置・Migration。red先行、マージ済みSQLの不変性、新規SQL、生成物非コミット、DB lint・Workerテスト                  |

リンク・アンカー・npm scriptの存在、symlink、再整形の差分ゼロ、`git diff --check`、`git check-ignore .eval-loop/`を確認する。コマンドとCIの正本は[package.json](../../package.json)と[CI](../../.github/workflows/ci.yml)。

## releaseとPRの入口

[release](../../.agents/skills/release/SKILL.md)は明示呼び出し専用。変更時は`$release`と`$release 今回の変更を確認したい`で本文が選択され、リリース相談・次版の要望・ノートレビュー・デプロイ説明では選択されない6入力を再確認する。外部操作はfake operatorへ差し替え、公開の副作用を起こさない検証を行う。

[write-pr](../../.agents/skills/write-pr/SKILL.md)からPRテンプレートとGitHub上の画面資料へ到達することを確認する。Issueの画面イメージと追加の再現資料の置き方は[Issue運用](../team/issues.md)を参照する。
