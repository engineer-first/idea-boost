# 設計判断の記録（ADR）

ADRは、このプロジェクトで重要な選択を必要とした事情、選んだ方針と理由、その代償を後から検証する記録。現在の構成は[構成概要](../architecture/overview.md)、要求は[PRD](../prd.md)、実装規則は[開発規約](../development/conventions.md)を参照する。

## 作る基準

構成、状態の権威、認可境界、永続化、主要依存など、後の変更を長く制約する選択を1件1判断で残す。通常の機能追加、既存方式に従う権限付与、文言修正、作業の進捗には増やさない。要求はPRD・詳細仕様、実行方法は運用文書、作業はIssueへ置く。

粒度に迷ったら「実現方式を別方式に置き換えたとき、ADR本文の書き換えが必要か」と問う。方針を変えずに関数・設定・照合方法を変えただけで書き換えが必要なら、その記述は仕様書・運用文書・PR本文へ移す。基盤や権威そのものを選ぶ判断まで抽象化して消さない。

## 記載規約

MUSTは必須、SHOULDは原則。SHOULDを外す場合は理由を説明できるようにする。

| ID     | 強度   | 規約                                                                                                                                                                                                                        |
| ------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ADR-01 | MUST   | [テンプレート](template.md)を使い、実ファイルは既存と同じ4桁ID・`NNNN-kebab-case.md`にする。frontmatterに`id`・`date`を持ち（`status`は置かない）、タイトルは`ADR NNNN: 判断`とする。本文・説明は日本語、節名は英語にする。 |
| ADR-02 | MUST   | Contextには、このプロジェクトで実際に起きた問題・制約を中立的な事実で書く。一般論や採用案の正当化だけにしない。単体で判断の必要性が読めるようにする。                                                                       |
| ADR-03 | MUST   | Decisionは「〜する」と能動態で方針と選択理由を書く。関数名・環境変数名・照合手順・型の構造は仕様またはPRへ置く。末尾に`### 本ADRで決定しないこと`を設け、実在する委譲先を名指しする。                                       |
| ADR-04 | MUST   | Consequencesには良い影響・悪い影響・中立の影響と、見直す条件を書く。保証しない範囲と受け入れるリスクを明記する。単なる実装完了報告にしない。                                                                                |
| ADR-05 | MUST   | 事実を実コード・一次資料と照合し、確認日と出典をReferencesへ記す。本人の希望、本人の採用判断、AIの提案・推測、実装済みの事実を区別する。会話や会議だけを技術的事実の根拠にしない。                                          |
| ADR-06 | MUST   | Issue/PR番号とADR以外へのリンクは末尾のReferencesに置く。本文に移行計画・進捗・タスク表を書かない。関連ADRはRelated ADRs、全体の置換はSupersession節にまとめる。部分変更はRelated ADRsに対象と残る判断を示す。              |
| ADR-07 | MUST   | 人の承認を待つ状態を作らない。ADRは通常のPRのレビューを通ればそのまま記録になる。判断の出どころ（オーナーの決定、AIの提案）はReferencesかConsequencesに分けて書き、根拠不明は推測で補わず確認できなかった点を書く。         |
| ADR-08 | MUST   | 判断を置き換えるときは新ADRを作り、元ADRのSupersession節と本索引の行に後継へのリンクを置く。部分変更なら置き換えにせず関連として残す。旧判断の背景を現在の仕様で上書きしない。                                              |
| ADR-09 | SHOULD | Alternatives Consideredには実際に比較した候補だけを書く。不採用理由の記録がなければ未確認とし、比較を創作しない。任意節を埋めるための案を作らない。                                                                         |
| ADR-10 | SHOULD | おおむね1ページで、後から読む人が選択理由と代償を追える長さにする。複数の独立した判断は分割し、既存IDとファイル名を付け直さず新番号を追加する。                                                                             |

## 日付と更新

ADRに`Proposed`・`Accepted`のような状態は持たせない。ADRはAIの提案でもオーナーの決定でも、PRのレビューを通ってマージされた時点で現在の判断の記録になり、人の承認を待たない。採用の確かさは状態の札ではなく、Referencesに書いた判断の出どころで読む。見直すときは新しいADRで置き換える。

`date`は確認できる決定日。決定日が不明なら最初の記録日を使い、その意味をReferencesまたはConsequencesで説明する。書き直し日を過去の決定日に見せない。確認日はReferencesに書く。

新規作成・変更時は、一次資料とコードを照合し、通常のPRでレビューする。既存方式を変えるときは新ADRを作り、元ADRに`## Supersession`節を足して後継へリンクし、本索引の行にも後継を書く。独立した判断であれば関連として残し、元の判断を消さない。

ADRはチームで共有する記録なので、Referencesにはチームの誰もが開けるIssue・PR・コード・公開資料だけを置く。個人のPCにしかないAIエージェントとの会話・セッションID・ローカルパスは、チームが参照できないため書かない。Issue・PRに残っていない本人の決定は、日付と決めた内容だけを書き、必要ならIssue・PRに記録してから参照する。AIが本人名義で投稿したIssue/PRもあるため、投稿者名やマージだけで本人の元発言とみなさない。

外した実装詳細は、既存の仕様・運用文書を先に探し、そこから辿れるPRの詳細と対応づける。既存文書にも元PRにもない必要な詳細は用途に合う文書へ移してから削る。今回の書き直しでは、元ADRの固定コミットへのリンクもReferencesに残し、情報が辿れなくなることを避けた。

## 一覧

置き換えたADRは、判断の後ろに後継を示す。

| ADR                                                          | 判断                                                                                               |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| [0001](0001-cloudflare-room-authority.md)                    | Cloudflare構成でRoomDOを共有状態の権威にする                                                       |
| [0002](0002-feature-boundaries.md)                           | 機能単位で分割し公開境界を持つ                                                                     |
| [0003](0003-feature-bands.md)                                | feature内部を依存方向の5帯にする                                                                   |
| [0004](0004-custom-board.md)                                 | 付箋ボードを自前で実装する                                                                         |
| [0005](0005-shared-skills.md)                                | 共有スキルの正本を .agents/skills に統一する                                                       |
| [0006](0006-move-transactions.md)                            | 共有付箋の移動をRoomDOのtransactionとして確定する                                                  |
| [0007](0007-room-creation-retries.md)                        | ルーム作成要求を削除後も保持する（[0008](0008-room-creation-expiry.md)に置き換え）                 |
| [0008](0008-room-creation-expiry.md)                         | 作成受付と回復情報の寿命を分ける                                                                   |
| [0009](0009-websocket-session-expiry.md)                     | WebSocketにも署名検証済みセッション期限を適用する                                                  |
| [0010](0010-room-entry-authentication.md)                    | 入室前だけ認証を準備し、元操作を一度引き継ぐ                                                       |
| [0011](0011-pr-preview-identity.md)                          | PR PreviewをAccess本人ログインと共通APIで動かす（[0012](0012-pr-preview-full-stack.md)に置き換え） |
| [0012](0012-pr-preview-full-stack.md)                        | PR Previewの画面・API・保存先をPRごとに分ける                                                      |
| [0013](0013-pr-preview-migration-reset.md)                   | PR Previewはmigration変更時に保存先を作り直す                                                      |
| [0014](0014-account-display-name.md)                         | 認証名から独立した共通の表示名                                                                     |
| [0015](0015-account-room-participation.md)                   | アカウント単位でルーム参加の切り替えを管理する                                                     |
| [0016](0016-account-participation-index.md)                  | 参加候補を索引化し、WS操作から全ルーム照合を外す                                                   |
| [0017](0017-move-current-groups.md)                          | 付箋移動はドロップ時の分類から確定する                                                             |
| [0018](0018-websocket-message-order.md)                      | 同じ接続のWS操作を受信順に処理する                                                                 |
| [0019](0019-queue-local-note-moves.md)                       | 保存待ちの共有付箋移動をローカルで受け付ける                                                       |
| [0020](0020-sprint-review-day-policy.md)                     | Sprintのreview日を含む割当期間をversionで区別する                                                  |
| [0021](0021-guest-session-identity.md)                       | ゲスト本人を署名付きCookieで保持する                                                               |
| [0022](0022-guest-session-refresh.md)                        | ゲストは入室前に同じ本人のCookieを更新する                                                         |
| [0023](0023-guest-google-link-same-identity.md)              | ゲストの本人IDへGoogleを後付けで連携する                                                           |
| [0024](0024-pbi-shared-manual-order.md)                      | PBIの優先順をProjectの共通手動順で管理する                                                         |
| [0025](0025-room-without-host.md)                            | ルームにホストを置かず、退出を本人だけの操作にする                                                 |
| [0026](0026-account-session-refresh-on-entry.md)             | Googleの本人も入室時にCookieを自動で更新する                                                       |
| [0027](0027-color-tokens-and-lint.md)                        | 色と角丸はDESIGN.mdの名前で書き、色の直書きはBiome公式の2ルールだけで止める                        |
| [0028](0028-vote-sticker-display-names.md)                   | 投票シールの画面の名前を「イチオシ！」「需要ありそう」にし、内部の種別名は変えない                 |
| [0029](0029-step-guide-seen-per-user.md)                     | ステップガイドの既読は本人×ステップ×案内の版で端末に残し、ルームをまたいで再表示しない             |
| [0030](0030-ci-release-fatal-bug-bar.md)                     | CIはリリース時の致命的な不具合を止めることを基準にし、PRでは変更範囲に応じて検査を絞る             |
| [0031](0031-loop-development.md)                             | エージェントのループで改善から本番公開までを回し続ける                                             |
| [0032](0032-vote-sticker-label-by-phase.md)                  | 3票のシールは課題・問いでは「いいね」、アイデアでは「需要ありそう」と呼ぶ                          |
| [0033](0033-note-move-never-fails.md)                        | 共有付箋の移動は本人の操作を優先し、失敗を数えて減らし続ける                                       |
| [0034](0034-loop-work-queue-on-issues.md)                    | 待ち行列を Issue に置き、beads へ移さない（[0043](0043-loop-work-queue-on-beads.md)に置き換え）    |
| [0035](0035-loop-asks-humans-for-what-only-humans-can-do.md) | ループは人にしかできない作業だけを人に頼み、頼んだことを確実に届ける                               |
| [0036](0036-loop-auto-merge-parallel-ci.md)                  | ループは必須チェックを待たずに auto-merge を予約し、PR の必須チェックは分割して並列に回す          |
| [0037](0037-advance-notice-instead-of-ready.md)              | 完了の表明をやめ、誰でも進められる予告つきの進行にする                                             |
| [0038](0038-loop-does-not-wait-for-owner-approval.md)        | ループとオーナーのセッションは、オーナーの承認を待たずにマージと公開まで進める                     |
| [0039](0039-advance-notice-even-when-alone.md)               | 1人で使うときも、次のステップへ進む前に予告を出す                                                  |
| [0040](0040-pr-preview-on-label.md)                          | PR Previewは preview ラベルを付けたPRだけに作る                                                    |
| [0041](0041-pr-smoke-before-merge.md)                        | Workerに入る変更のPRでは、マージ前に本番構成のsmokeを回す                                          |
| [0042](0042-prd-character-level-coediting.md)                | 成果の PRD は Yjs で文字単位に同時に書き、文書の真実を RoomDO に置く                               |
| [0043](0043-loop-work-queue-on-beads.md)                     | ループの作業の待ち行列を beads に移す（[0061](0061-loop-work-queue-back-on-issues.md)に置き換え）  |
| [0044](0044-canvas-continuation-room.md)                     | 成果からキャンバスで続けるときは、別の続きのルームを 1 つだけ作る                                  |
| [0045](0045-room-flow-as-ordered-steps.md)                   | ルームの流れを、ルームごとに持つステップの並びにする                                               |
| [0046](0046-board-images-in-room-do.md)                      | フリーボードに貼る画面の案は、RoomDO に BLOB で持つ                                                |
| [0047](0047-stitch-prompt-template.md)                       | 依頼文の雛形は画面で組み立て、下書きと例だけを RoomDO に持つ                                       |
| [0048](0048-free-board-presentation.md)                      | フリーボードの発表は、くじの順番を RoomDO の 1 行に持ち、本流の共有とは別にする                    |
| [0049](0049-free-presentation-investment.md)                 | 発表ごとの投資は、途中の額を本人にだけ返し、締め切ったら案ごとの合計に畳んで残す                   |
| [0050](0050-browser-before-release-train.md)                 | 実ブラウザの配置の検査は PR で回さず、本番の便の前で回す                                           |
| [0051](0051-claude-code-only-dev-agent.md)                   | 開発のエージェントを Claude Code に絞り、手元の検査を hooks で保証する                             |
| [0052](0052-prd-card-on-continuation-canvas.md)              | 続きのキャンバスの PRD の札は成果の PRD を開く窓にし、盤面の材料は人が押したときに文字として写す   |
| [0053](0053-layout-check-on-ui-prs.md)                       | 画面を変えた PR だけ、関係する配置の検査を必須チェック test の中で回す                             |
| [0054](0054-train-browser-flaky-and-culprits.md)             | 便の前の browser は1回やり直して揺れと本物を分け、落ちたら原因の候補を出して臨時の便で出す         |
| [0055](0055-own-ai-participant-seat.md)                      | つないだ AI を、進む条件に数えない AI の席としてルームに入れる                                     |
| [0056](0056-writing-interview-for-solo-writing.md)           | 1 人のルームの個人で書くステップで、AI がインタビューのように聞くカードを出す                      |
| [0057](0057-wait-for-my-ai-requests.md)                      | 自分の AI への依頼は続きのルームに残し、つないだ本人の AI が待ち受けの道具で受け取って答える       |
| [0058](0058-no-selection-bar-on-step-flow.md)                | ステップで進める本流では、付箋を選んでも操作の帯を出さない                                         |
| [0059](0059-outcome-graph-cards-on-continuation-canvas.md)   | 続きのキャンバスに元の成果の AI と PRD のカードを出し、盤面の位置だけを続きのルームに持つ          |
| [0060](0060-board-shapes-in-room-do.md)                      | フリーボードの文字・図形・線・矢印を、付箋と別の物として RoomDO に持つ                             |
| [0061](0061-loop-work-queue-back-on-issues.md)               | ループの待ち行列を GitHub の Issue とラベルに戻し、beads をループから外す                          |
| [0062](0062-loop-scope-focus-and-cost.md)                    | ループが自分で決める体験の改善を絞り、注力を管理画面と成果画面に置く                               |

## 検証

`npm run check:adr`でfrontmatter（`status`を置いていないこと）、日付、必須節、本文中のIssue/PR番号、索引の行、Supersessionの後継、相対リンクを検査する。負例を含む検査自体のテストは`npx vitest run --config docs/adr/vitest.config.mts`。CIでも同じコマンドを実行する。

`npx prettier --check docs`と`git diff --check`で整形を確認する。機械検査は根拠の正しさ、判断の出どころの書き分け、文中の意味、外部URLの到達性を保証しない。これらはReferencesとコードを読み合わせる。

## References

- [ADRの記載基準を整備した事例](https://zenn.dev/tokium_dev/articles/adr-authoring-guideline)（2026-11-03確認）。本文の責務と、根拠を辿れる書き方の参考にした。
- [GDSのADR方針](https://gds-way.digital.cabinet-office.gov.uk/standards/architecture-decisions.html)。
- [文書の整理基準](../README.md#作る統合する残す基準)。
