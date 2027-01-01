# テスト方針

検知したい不具合を先に定め、その不具合を観測できる最小の層で検証する。テストの件数や query API の種類で、追加・維持・削除を決めない。
振る舞いを変えるときの red → 実装 → green は [AGENTS.md の開発と検証](../../AGENTS.md#開発と検証) に従う。

## どこを締めるか

テストは開発の速さと引き換えなので、壊れたときの痛さで厚さを変える（2026-12-29 のオーナーの方針）。検出率や件数を上げるためだけのテストは足さない。

| 厚さ | 場所 | 書くテスト |
| - | - | - |
| 締める | 壊れると戻せない・漏れる所：権限、公開範囲、ログイン、付箋や投票の消失、保存と同期 | 拒む側・ほかのデータを巻き込まないことまで。変異テストを使うのはここだけ |
| ふつう | 直せば戻る所：進行、集計など | 主な動きだけ。変異テストの合格ラインは置かない |
| 締めない | 見た目、文言、宣伝ページ、試作中の機能 | 増やさず、人の目で見る（例外は[UI 変更の判断](#ui-変更の判断)） |

- 試作中（develop に入れる前の試し）は書かず、先にテストを書く決まりの例外とする。develop に入れるときに、上の厚さで書く。
- PR とリリース前に回す検査は [CI で回すタイミング](#ci-で回すタイミング)のとおり。
- 本番で不具合が出たら、直す PR で、同じ不具合を止めるテストを 1 つ足す（見た目・文言は除く）。

## テスト名

`describe` と `it` を合わせて、対象・条件や操作・期待結果が分かる自然な日本語にする。

- 「従来」「新しい実装」「develop と同じ」など、開発履歴を知らないと読めない比較や、「正しく動く」を使わない。assertion が確かめる結果を書く。
- 「旧形式」だけで済ませず、省略フィールド・バージョン・保存形式を具体化する。操作順序・遅延応答の前後・migration の移行元は条件として残す。
- パラメーター化したテストは、失敗した条件を識別できる値を名前に含める。

## 検証する層を選ぶ

| 検知したい不具合 | 主な検証先 |
| - | - |
| 入力検証・集計・状態遷移・表示条件の判定が誤る | Vitest の純関数・reducer・hook。UI への接続は別に確かめる |
| クリックが届かない、callback の引数が違う、送信中も操作できる、別人や古い値が出る、権限や状態で表示が切り替わらない | DOM テスト（Vitest + Testing Library） |
| 不正な操作を受理する、非公開データを配信する | Worker / RoomDO テスト。ボタンを隠す DOM テストでは認可を保証できない |
| 色・余白・折り返しなどの見た目が変わる | stories と表示レビュー |
| 重なって押せない、画面外へ出る、スクロールやフォーカス移動が壊れる | browser テスト（Playwright）。CSS クラスの一致では保証できない |
| 部品もサーバーも正しいのに、画面とサーバーのつなぎ先や形がずれて使えない | [通しの E2E](#通しの-e2e)（1 本だけ） |
| 説明の意味や手順が伝わらない | 文面と実画面を人がレビュー |

同じ不具合を親の DOM テストで検知できるなら、子ごとの専用 spec は要らない。境界をモックしたテストは、モックより先の保証に数えない。

## UI 変更の判断

- 文言・CSS・配置だけの変更は、story と表示レビューで確かめる。固定文言やクラスの存在を写すだけの DOM テストを増やさない。クリックの到達性・表示条件・データの対応・フォーカスを変えるなら振る舞いの変更として扱う。
- 投票対象・基準や誤操作防止の説明など、内容自体が PRD の要件なら、必要な部分の一致と表示条件をテストに残す。
- browser テストは、実ブラウザでしか分からない重なり・画面外・スクロール・フォーカス・キーボード到達に限る。色・影・アニメーションの秒数・固定の px・別画面との位置の完全一致は、意図した変更のたびに壊れるので書かない（例外は、ほかの人が動かす付箋の動き。背景と上限を変えてよい条件は[柵の台帳](guardrails.md)）。同じ部品・条件を繰り返す検査は代表の工程に絞り、工程ごとに部品が違う配置・到達性は全工程分残す。
- browser テストで行数や位置を測る前は、中身が出てから Web フォントを待つ（[drawnWithFonts](../../tests/browser/story.ts)）。`goto` の直後の `document.fonts.ready` は、要求が 1 本も無いまま終わる（#2323）。
- データに依存する UI は、適用される loading / empty / success / error を、状態を持つ container・view で検証し、見た目を stories で再現する。子部品ごとの spec や存在しない状態は要求しない。
- 宣伝ページ（`features/landing`）の自動テストは、ログイン状態や招待に応じた CTA の遷移先、狭い画面の横溢れと末尾 CTA への到達、`prefers-reduced-motion` に絞る。文言・配置・装飾・外部リンクは stories とレビューで確かめる。
- スマホ縦の対応の下限は幅 390px。それ未満は崩れても直さず、幅 360 の既存検査が落ちたら 390 へ上げてよい。

## 通しの E2E

本番と同じ形のビルドを手元か CI の中で起動し、2 人がルームに入る → 付箋を書く → 投票する → 読み直しても残っている、を 1 本だけ通す（`npm run test:e2e`、[two-people-vote.spec.ts](../../tests/e2e/two-people-vote.spec.ts)）。

- 背景：部品と統合のテストは、画面とサーバーのつなぎ間違いに気づけない（2027-01-01 のオーナーの決定、[ADR 0078](../adr/0078-short-e2e-before-release-train.md)）。前の E2E は、全工程を通り文言と演出に頼っていたため、画面が変わって使えなくなった（[ADR 0030](../adr/0030-ci-release-fatal-bug-bar.md)）。
- 2 本目を作らない。文言・見た目・座標・秒数を確かめず、`data-testid`・data 属性・フォームの `name`・入れた本文で探す。ほかの不具合は、上の表の小さい層で止める。
- 落ちたら `test-results/e2e/`（CI は artifact の `e2e`）の全員の画面と `server.log` を読む。ログイン・ルーム作成・招待・フリーボードの流れを変えた PR は、手元で 1 回回す。
- 外してよい条件：本物の不具合でない理由で、1 か月に 2 回便を止めたとき（便を止める役目から外すか、消す）。

## 既存テストを整理するとき

テストの正味の減少・`skip` への書き換えと、既存の `expect(...)` の期待値だけの書き換えは、CI の lint が止める（[check-test-count.mts](../../scripts/check-test-count.mts)）。落ちたテストの期待値を実装に合わせず、実装か前提を疑う。正当なら commit に `Tests-removed: <理由>`・`Tests-changed: <理由>` を書く。

削除・統合する assertion が守っていた不具合を挙げ、残る検証先と対応づける。同じ保証がないなら残すか補う。

## ミューテーションテスト

認可・可視性・セッションの純粋なロジックは、`npm run test:mutation`（[stryker.config.json](../../stryker.config.json)）で変異を入れ、テストが気づくかを測る。検出率が 90% を下回ると CI の unit が落ちる。

- 生き残った変異には、その振る舞いを確かめるテストを足す。結果が同じになる書き換えは追わない。
- 一覧から消す・一覧の中を書き換える処理は、対象でない要素も入れた 2 件以上のデータで確かめる。1 件だけだと、全部を消す・全部を書き換える誤りに気づけない（2026-12-29 に、ペンの線・枝・投票シールなどで見つかった）。
- 道具は StrykerJS だけを使う。`@mizchi/mutator` 0.5.15 も同じ対象で比べたが、共通の変異 1,287 件で判定の違いが無く、速くもなかった。PR の差分だけを回す `--since` も、2 ファイルの変更で約 2 分かかるので CI に入れない（2026-12-29）。
- 対象を足すときは、純粋な関数とテストを `stryker.config.json` の `mutate` と [vitest.mutation.config.mts](../../vitest.mutation.config.mts) の `include` に足す。`contracts/`・`lib/`・`workers/` の外なら `ignorePatterns` に `!/<場所>` も足す。

## 実行経路

コマンドの正本は [package.json](../../package.json)。unit / DOM は `npm run test`、Worker / RoomDO は `npm run test:workers`、型は `npm run typecheck`。

- jsdom の `toHaveStyle` は computed style を見る。`var()` を含む式や、文書から外した要素の inline style は `toHaveInlineStyle`（[vitest.setup.ts](../../vitest.setup.ts)）で確かめる。
- browser は `npm run test:browser:related`（変更に関係する spec だけをスマホ幅込みで回す。`-- --list` で選ぶだけ）。直接回す `npm run test:browser` は、配信した Storybook を `STORYBOOK_TEST_URL`（既定 `http://127.0.0.1:6006`）で読み、スマホ幅は `BROWSER_MOBILE=1` のときだけ含める。

## 手元の hooks で止める

全件の保証は CI が持つ。手元では速い検査だけを hooks で回す。

| いつ | 何を |
| - | - |
| 編集のたび（Claude Code） | 整形、import の境界、守るファイルの書き換え・`--page` なしの Cookie とストレージの消去を止める |
| commit（`pre-commit`。5 秒以内） | stage したファイルの lint・秘密の走査と、変えた場所の構成の検査 |
| 返答の終わり（Stop） | 変更に関係する lint・型・unit（[verify-changes.sh](../../scripts/verify-changes.sh)、2 分以内） |
| push（`pre-push`。30 秒以内） | 上に加えて関係する Worker のテスト（通った分は回し直さない） |

`--no-verify` と `core.hooksPath` の書き換えは Claude Code の hook が止める。

## CI で回すタイミング

基準はリリース時に致命的な不具合がないこと（[ADR 0030](../adr/0030-ci-release-fatal-bug-bar.md)）。重い検査は変更範囲で回すかを決め（[ci-scope.mts](../../scripts/ci-scope.mts)）、判定できない場所は回す側に倒す。

| 検査 | PR | develop へのマージ後 | リリース（deploy gate） |
| - | - | - | - |
| lint・型 | 毎回 | 毎回 | 毎回 |
| unit / DOM・build・ミューテーション | 毎回（`docs/site` 以外の `docs/` だけの PR は省く） | 毎回 | 毎回（ミューテーションを除く） |
| Worker / Preview / verification テスト | `workers/`・`contracts/`・`lib/`・`scripts/` 等の変更 | 毎回 | `test:workers` だけ |
| browser（PC・iPad・スマホ幅） | 画面を変えた PR で関係する spec だけ（PC・iPad） | Train check（実行中は取り消さず、待つのは最新の 1 つ） | 毎回（落ちたファイルを1回やり直す） |
| 通しの E2E（1 本） | なし | Train check（同上） | 毎回（落ちたら1回やり直す） |
| smoke（本番構成の疎通） | 依存・ツールの版・ビルド設定・Worker に入るコードの変更 | 毎回 | 毎回 |

- 必須チェック `test` は `unit (N/4)`・`workers (N/2)`・`layout (N/4)` をまとめて報告する。落ちたら分けた先のジョブのログを読み、手元では `npm run test -- --shard=3/4` のように再現する。
- 対象外の検査は、ステップを飛ばしてジョブを成功で終える。ジョブごと skipped にすると、走っていないことが結果から読めない（[ADR 0041](../adr/0041-pr-smoke-before-merge.md)）。
- 便の前の browser（[ADR 0050](../adr/0050-browser-before-release-train.md)）は、2回とも落ちたテストを本物、やり直しで通ったテストを揺れとし、本物があると本番を変える前に止まる（[ADR 0054](../adr/0054-train-browser-flaky-and-culprits.md)）。全部を先に確かめたいときは `gh workflow run browser.yml --ref <ブランチ>`。
- Train check（[train-check.yml](../../.github/workflows/train-check.yml)、[ADR 0081](../adr/0081-run-train-gate-checks-on-develop.md)）は、便の門の browser と E2E を develop で先に回す。文書とエージェントの指示だけのマージでは回さない。落ちたら mend が直す。通っても、便の門は省かない。
- develop の Worker テストが落ちたら、その PR の作業者が直す。smoke などの赤と Train check は [mend](../loop/prompts/mend.md)、便の前の browser は [release](../loop/prompts/release.md) のループが直すか戻す。

## 公開 Storybook で表示を確認する

develop への push のときだけ [Chromatic の workflow](../../.github/workflows/chromatic.yml) が Storybook を公開する（<https://develop--6a4bbd16fb0c79d61671a5d4.chromatic.com>）。PR では走らせない（撮影枠と待ち時間のため。2026-12-05 のオーナー判断）。PR の見た目は手元の `npm run storybook` か、`preview` ラベルの [PR Preview](../operations/preview.md) で見る。

Chromatic の **UI Tests と UI Review は両方 OFF** にし、画像比較をしない（片方でも ON だと撮影が続く）。workflow の成功は公開の完了だけを示す。撮影や保留が出たら、両方 OFF かを確かめる。運用の図解は[ガイド](../site/vrt-operations/index.html)。
