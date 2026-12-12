# テスト方針

検知したい不具合を先に定め、その不具合を観測できる最小の層で検証する。
テスト件数や query API の種類だけで、追加・維持・削除を判断しない。
振る舞いを変えるときの red → 実装 → green の順序は
[AGENTS.md の開発と検証](../../AGENTS.md#開発と検証) に従う。

## テスト名

`describe` と `it` / `test` を合わせて、対象・条件や操作・期待結果が分かる名前にする。
日本語の自然な文を使い、対象が `describe` から分かる場合は繰り返さない。

- 「従来」「新しい実装」「develop と同じ」など、開発履歴を知らないと読めない比較は、
  現在の入力条件・値・結果に置き換える。変更理由は PR やコミットに残す。
- 「正しく動く」「既存の処理を呼ぶ」ではなく、受理・拒否・表示・送信など、
  assertion が実際に確認する結果を書く。検証していない結果を名前に含めない。
- 互換性の入力は「旧形式」だけで済ませず、省略フィールド・バージョン・保存形式を具体化する。
  操作順序や遅延応答の前後関係、migration の移行元バージョンは検証条件として残す。
- パラメーター化したテストは、失敗した条件を識別できる値を名前に含める。
  関数名・フィールド名・数値も、対象や境界条件の説明に必要なら使う。

根拠は [Google のテスト命名指針](https://testing.googleblog.com/2014/10/testing-on-toilet-writing-descriptive.html)
と [Microsoft の単体テスト指針](https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-best-practices#follow-test-naming-standards)。
上記は、それらの条件・期待結果を明示する考え方を、このリポジトリへ適用した規約とする。

## 検証する層を選ぶ

| 検知したい不具合                                                   | 主な検証先                                   | 残すべき境界                                                                       |
| ------------------------------------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------- |
| 入力検証、集計、状態遷移、表示条件の判定が誤る                     | Vitest の純関数・reducer・hook               | 条件の分岐と結果。UI への接続は別途確認する                                        |
| クリックが届かない、callback の引数が違う、送信中も操作できる      | Vitest + Testing Library の DOM テスト       | 実際の操作から callback・送信・遷移までの接続、無効化やエラー時の結果              |
| 受け取ったデータが表示されない、別人の値や古い値が出る             | DOM テスト                                   | 入力データと表示結果の対応。招待コード・投稿本文・集計値等は文言で照合してよい     |
| 権限や状態に応じた説明・操作の表示が切り替わらない                 | DOM テストと、条件を持つ純関数・hook         | 表示する場合と隠す場合、状態変更後の表示。説明文の全文一致は必須ではない           |
| 不正な操作を受理する、非公開データを配信する                       | Worker / RoomDO テスト                       | 認証認可・可視性・永続化・配信。ボタンを隠す DOM テストでは認可を保証できない      |
| 色・余白・文章の折り返しなどの見た目が変わる                       | stories と公開 Storybook の表示レビュー      | 対象状態を story で再現し、変更後の表示を確認する                                  |
| 重なって押せない、画面外へ出る、スクロールやフォーカス移動が壊れる | Vitest から Playwright を使う browser テスト | 実ブラウザの寸法・到達性・キーボード操作。CSS クラスの一致だけでは保証できない     |
| 説明の意味や手順が伝わらない                                       | 文面と実画面を人がレビュー                   | 意味の正確さ・読みやすさ・実際の操作との対応。スナップショットだけでは判断できない |

純関数のテストが通っても、その結果が DOM に渡るとは限らない。
一方、同じ不具合を親の DOM テストで検知できるなら、子ごとの専用 spec は必須ではない。
境界をモックしているテストは、モックより先の保証として数えない。

## UI 変更の判断

- 文言・CSS・配置だけを変える場合は、story と表示レビューを基本にし、固定文言や
  クラスの存在だけを写す専用 DOM テストを原則増やさない。文言配列の全文一致にも同じ基準を使う。
  クリックの到達性、表示条件、データの対応、フォーカス等を変える場合は振る舞いの変更として扱う。
- browser テストは、重なり・画面外・スクロール・フォーカス・キーボード到達など
  実ブラウザでしか分からない不具合に限る。色・影・アニメーションの秒数や軌跡・固定の px 寸法・
  別画面との位置の完全一致は、意図した見た目の変更のたびに壊れて不具合を検知しないため、
  browser テストに書かず stories と表示レビューで確かめる。同じ振る舞いを DOM テストで
  検知できるなら browser テストを足さない。全工程を 1 工程ずつ繰り返す検査は、同じ部品・条件を
  繰り返すものだけ代表の工程に絞り、工程ごとに部品が異なる配置・到達性の検査は全工程分残す。
- `getByText` や `toHaveClass` を一律に禁止・削除しない。どの不具合を検知するかで判断する。
  操作対象には role と accessible name 等を使い、表示データにはテキスト照合を使える。
  投票対象・基準や誤操作防止の説明など、内容自体が PRD の要件なら必要部分の一致と表示条件を残す。
  全文を固定する場合は要件や過去の不具合を根拠として示す。
  クラスが操作可否等の仕組みに関わる場合も、可能なら結果の振る舞いを検証する。
- すべての UI コンポーネントの stories は [UI 規約](conventions.md#ui) に従って作る。
  story の存在や Storybook 公開の成功だけで、操作・認可・説明の分かりやすさを保証したとしない。
  振る舞いを保証するには、操作と結果を検査するテストを実際に実行する。
- データに依存する UI は、適用される loading / empty / success / error の振る舞いを検証する。
  例として、送信中の二重操作防止、空状態の案内と操作、取得データの表示、失敗時の通知や再試行を扱う。
  状態を持つ container・view 等でカバーし、子部品ごとの専用 spec や存在しない 4 状態は要求しない。
  各状態の見た目も stories で再現する。

## 宣伝ページ（LP）の検証

未ログインでも見られる宣伝・説明ページ（`features/landing`）は、訴求の見直しで文言・
配置・装飾を大きく書き換える一方、守るべき振る舞いは少ない。固定内容のテストは書き換えの
たびに直すだけで不具合を検知しにくいため、自動テストは利用開始の導線に絞る。

- 自動で検証する: ログイン状態や招待に応じた CTA の遷移先と DOM への接続、
  狭い画面での横溢れと末尾 CTA へのスクロール・Tab 到達、
  `prefers-reduced-motion` で装飾の動きが止まること。
- 文言・見出し・配置・装飾アニメーション・外部リンクの URL は、stories と表示レビュー、
  コードレビューで確認し、専用テストを増やさない。
- 導線に新しい分岐を加える場合は、通常どおり失敗するテストから始める。

## 既存テストを整理するとき

PR でテスト（`it`・`test`）が正味で減ると、CI の lint が止める（[check-test-count.mts](../../scripts/check-test-count.mts)。`skip`・`todo`・`skipIf`・`runIf`・`describe.skip` への書き換えも減ったと数える。`it.each` のデータを減らしたときは数えない）。整理で減らすときは、commit に `Tests-removed: <理由>` の行を書く。

削除・統合する assertion が守っていた不具合を挙げ、残る検証先と対応づける。
同じ保証がないなら振る舞いの検証を残すか補う。表示データ・表示条件・DOM の接続まで
「表示のテスト」とまとめて削除しない。静的な文言や装飾だけの重複は、対応する story と
レビュー方法を確認して整理する。件数削減やカバレッジ数値を目的にしない。

## 実行経路

コマンドの正本は [package.json](../../package.json)。変更範囲に必要な検証を実行する。

- unit / DOM: `npm run test`（[vitest.config.mts](../../vitest.config.mts)、jsdom）
  jsdom の `toHaveStyle` は computed style を見る。`var()` を含む式や、文書から外した要素の inline style を確かめるときは
  `toHaveInlineStyle`（[vitest.setup.ts](../../vitest.setup.ts)）を使う。
- Worker / RoomDO: `npm run test:workers`（[vitest.workers.config.mts](../../vitest.workers.config.mts)、`@cloudflare/vitest-plugin`）
- browser: Storybook を起動または build して配信し、`npm run test:browser`
  （[vitest.browser.config.mts](../../vitest.browser.config.mts)、`tests/browser/`）。
  配信先は `STORYBOOK_TEST_URL`、既定は `http://127.0.0.1:6006`。
  スマホ幅（600px 未満）の検査は `BROWSER_MOBILE=1` のときだけ含める（`tests/browser/viewports.ts`）。

## 手元の hooks で止める

CI で落ちて往復する前に、手元で確実に止められて速い検査を hooks で回す。全件の保証は CI が持つ。

| いつ                                     | 何を                                                                                                                                   | 目安      |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 編集のたび（Claude Code）                | 整形、import の境界、守るファイルの書き換え・`--page` なしの Cookie とストレージの消去を止める                                         | 0.1 秒    |
| commit（`pre-commit`）                   | stage したファイルの Biome・ast-grep・remark・秘密の走査（gitleaks）、変えた場所の構成の検査（配置・ADR・migration・指示書の参照など） | 0.3 秒    |
| 返答の終わり（Stop）・push（`pre-push`） | develop から分かれた後の変更に関係する lint・型・テスト（[verify-changes.sh](../../scripts/verify-changes.sh)）                        | 15 秒前後 |

- 関係するテストは import を逆にたどって選ぶ（[related-specs.mts](../../scripts/related-specs.mts)）。`vitest related` と違い、テストの共通の準備（`vitest.setup.ts`）から辿れるだけの変更で全件を回さない。近似なので、取りこぼしは CI の全件が拾う。
- 通った作業ツリーは記録し、Stop の後の push や同じ状態での Stop では回し直さない。
- git の hooks は `core.hooksPath=.githooks` で入る。Claude Code の SessionStart と `scripts/setup-worktree.sh` が入れ、`--no-verify` と `core.hooksPath` の書き換えは Claude Code の hook が止める。

## CI で回すタイミング

CI の基準はリリース時に致命的な不具合がないこと（[ADR 0030](../adr/0030-ci-release-fatal-bug-bar.md)）。
PR の待ち時間を短くするため、重い検査は変更範囲で回すかを決める。判定は
[scripts/ci-scope.mts](../../scripts/ci-scope.mts)、判定できない場所の変更は回す側に倒す。
エージェントは push 前に、変更範囲に必要な検査をローカルで実行する（[AGENTS.md](../../AGENTS.md#開発と検証)）。

| 検査                                      | PR                                                          | develop へのマージ後 | リリース（deploy gate）             |
| ----------------------------------------- | ----------------------------------------------------------- | -------------------- | ----------------------------------- |
| lint・型                                  | 毎回                                                        | 毎回                 | 毎回                                |
| unit / DOM・build                         | 毎回（`docs/` の文書だけの PR は省く。`docs/site` は回す）  | 毎回                 | 毎回                                |
| Worker / Preview / verification テスト    | `workers/`・`contracts/`・`lib/`・`scripts/` 等の変更       | 毎回                 | `test:workers` だけ                 |
| browser（PC・iPad・スマホ幅）             | 画面を変えた PR で関係する spec だけ（PC・iPad、1回再試行） | なし                 | 毎回（落ちたファイルを1回やり直す） |
| smoke（本番構成の疎通・トップとログイン） | 依存・ツールの版、ビルド設定、Worker に入るコードの変更     | 毎回                 | 毎回                                |

- [CI](../../.github/workflows/ci.yml) は lint・test・build・smoke を実行する。
  lint は、PR か push の範囲の commit の秘密の走査（gitleaks、[.gitleaks.toml](../../.gitleaks.toml)）と、指示書（AGENTS.md・docs/loop・skill・agent）が指す npm script・パス・リンクの実在（`check:agent-harness`）も見る。
  [Browser](../../.github/workflows/browser.yml) は PR でも develop へのマージ後でも回さず、
  本番の便ごとに [Deploy](../../.github/workflows/deploy.yml) の gate と並べて、出す commit で回す（[ADR 0050](../adr/0050-browser-before-release-train.md)）。
  落ちたテストのファイルだけを1回やり直し、2回とも落ちたテストを本物、やり直しで通ったテストを揺れとして Summary に出す（[ADR 0054](../adr/0054-train-browser-flaky-and-culprits.md)）。
  本物があると本番を変える前に止まり、Deploy の `browser-report` が本物の画面に近い順に原因の PR の候補を出す（[scripts/browser-train-report.mts](../../scripts/browser-train-report.mts)）。
- 画面を変えた PR では、`layout (1/2)`・`layout (2/2)` が関係する browser の spec だけを PC・iPad 幅で回し、
  必須チェック `test` にまとめる（[ADR 0053](../adr/0053-layout-check-on-ui-prs.md)）。選び方は
  [scripts/browser-related.mts](../../scripts/browser-related.mts)：PR の差分から import を逆にたどり、それを使う stories を開く spec と
  spec が読むファイルの spec を選ぶ。Storybook の設定・全体の CSS・依存の変更では全部を回す。選ぶ spec が無い PR は手順を飛ばして通る。
- 手元では `npm run test:browser:related` で同じ spec をスマホ幅込みで回せる（未 commit の変更も含む。`-- --list` で選ぶだけ）。
  全部を CI で確かめたいときは `gh workflow run browser.yml --ref <ブランチ>` で回せる。
- unit は4つ（`unit (1/4)`〜`unit (4/4)`）、Worker 系は2つ（`workers (1/2)`・`workers (2/2)`）、browser は3つに分けて並列に回す。
  必須チェック `test` は unit・Worker 系・layout の成功をまとめて報告する（[ADR 0036](../adr/0036-loop-auto-merge-parallel-ci.md)）。
  分けた先で落ちたときは、`unit (3/4)` や `workers (2/2)` のジョブのログを読む。
  手元で同じ分け方を再現するときは `npm run test -- --shard=3/4` のように渡す。
- unit は `pool: "threads"` で回す（子プロセスより起動が軽い。ファイルごとの分離は保つ）。
- CI の各ジョブは [install](../../.github/actions/install/action.yml) で、`package-lock.json` と `mise.toml` が同じなら
  前の `npm ci` の node_modules を取り出して使い、`npm ci` を飛ばす。
- ループの PR は必須チェックを待たずに auto-merge を予約し、落ちた PR は次の build が拾う
  （[ループ開発のマージの決まり](../loop/README.md#マージの決まり)）。
- 対象外の検査は、ステップを飛ばしてジョブを成功で終える。ジョブごと skipped にはしない
  （skipped は成功扱いで、検査が走っていないことが結果から読めない。[ADR 0041](../adr/0041-pr-smoke-before-merge.md)）。
  必須チェックが pending で残らないようにするため。範囲の判定に失敗したら省かずにジョブを落とす。
- smoke は PR でも Cloudflare に資源を作らず、runner の中の `wrangler dev`（ローカルの workerd）で起動する。
  build を待たずに並列に走るので、PR の待ち時間は延びない。PR で省いた変更（文書・CI 以外の workflow・Renovate の設定）が
  develop の smoke を赤くしたら、mend ループ（毎時 :05 起動）が直すか原因の PR を戻す
  （[ループの一覧](../loop/reference.md)、[mend](../loop/prompts/mend.md)）。
- スマホ縦の対応の下限は幅 390px（iPhone 17 世代の 402〜440 を含む）。それ未満は崩れても直さず、幅 360 の既存検査が落ちたら 390 へ上げてよい。
- develop へのマージ後に Worker テストが落ちたら、その PR の作業者が直す。
  便の前の browser が落ちたら、release ループが原因の PR を直すか revert する（[release の指示書](../loop/prompts/release.md)）。
- 公開後は deploy の health-check が、API の疎通に加えてトップとログイン画面が 200 を返すことを確かめる。

## 公開 Storybook で表示を確認する

[Chromatic の workflow](../../.github/workflows/chromatic.yml) は develop への push のときだけ Storybook を公開する。
PR では走らせない（PR は週 180 本ほどあり、撮影枠と待ち時間を使うため。2026-12-05 のオーナー判断）。
最新 develop の版は固定 URL <https://develop--6a4bbd16fb0c79d61671a5d4.chromatic.com> で開き、
loading / empty / success / error などの状態を確認する。
`Schema/*` と `Dependencies/*` の生成図も同じ版に含まれる。
PR の見た目を人が確かめたいときは、手元で `npm run storybook` を起動するか、
PR に `preview` ラベルを付けて実アプリの [PR Preview](../operations/preview.md) を開く。

Chromatic のプロジェクト設定は **UI Tests と UI Review の両方を OFF** にする。
[公式のよくある質問](https://www.chromatic.com/docs/faq/disable-ui-tests-and-or-review/)のとおり、
片方でも ON なら撮影が続き、両方 OFF なら撮影・画像比較を止めて公開を続けられる。
撮影対象の追跡、差分の Accept / Deny、ベースラインの自動承認は行わない。
公開全体を止める `skip: true` は指定しない。

workflow の成功は公開完了を示し、画面比較の合格を示さない。
ビルド・アップロードの失敗は公開失敗として workflow のログから調べる。
過去コミットの UI Tests が pending のまま残る場合は、そのコミットの検査状況として扱い、
新コミットの公開結果・撮影実績とは区別する。新コミットでも撮影や UI Tests / UI Review の
保留が発生したら、両設定が OFF になっているかを確認し、対象コミットのビルドも調べる。
Vitest・Worker・browser の操作・レイアウト検査は [CI](../../.github/workflows/ci.yml) で継続する。
図解と確認例は [公開 Storybook の運用ガイド](../site/vrt-operations/index.html) を参照する。
