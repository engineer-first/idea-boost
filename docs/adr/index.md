# ADRの一覧

探し方は[README](README.md)。ADRを足したら、ここにも1行足す。

置き換えたADRは、判断の後ろに後継を示す。

| ADR | 判断 |
| - | - |
| [0001](0001-cloudflare-room-authority.md) | Cloudflare構成でRoomDOを共有状態の権威にする |
| [0002](0002-feature-boundaries.md) | 機能単位で分割し公開境界を持つ |
| [0003](0003-feature-bands.md) | feature内部を依存方向の5帯にする |
| [0004](0004-custom-board.md) | 付箋ボードを自前で実装する |
| [0005](0005-shared-skills.md) | 共有スキルの正本を .agents/skills に統一する |
| [0006](0006-move-transactions.md) | 共有付箋の移動をRoomDOのtransactionとして確定する |
| [0007](0007-room-creation-retries.md) | ルーム作成要求を削除後も保持する（[0008](0008-room-creation-expiry.md)に置き換え） |
| [0008](0008-room-creation-expiry.md) | 作成受付と回復情報の寿命を分ける |
| [0009](0009-websocket-session-expiry.md) | WebSocketにも署名検証済みセッション期限を適用する |
| [0010](0010-room-entry-authentication.md) | 入室前だけ認証を準備し、元操作を一度引き継ぐ |
| [0011](0011-pr-preview-identity.md) | PR PreviewをAccess本人ログインと共通APIで動かす（[0012](0012-pr-preview-full-stack.md)に置き換え） |
| [0012](0012-pr-preview-full-stack.md) | PR Previewの画面・API・保存先をPRごとに分ける |
| [0013](0013-pr-preview-migration-reset.md) | PR Previewはmigration変更時に保存先を作り直す |
| [0014](0014-account-display-name.md) | 認証名から独立した共通の表示名 |
| [0015](0015-account-room-participation.md) | アカウント単位でルーム参加の切り替えを管理する |
| [0016](0016-account-participation-index.md) | 参加候補を索引化し、WS操作から全ルーム照合を外す |
| [0017](0017-move-current-groups.md) | 付箋移動はドロップ時の分類から確定する |
| [0018](0018-websocket-message-order.md) | 同じ接続のWS操作を受信順に処理する |
| [0019](0019-queue-local-note-moves.md) | 保存待ちの共有付箋移動をローカルで受け付ける |
| [0020](0020-sprint-review-day-policy.md) | Sprintのreview日を含む割当期間をversionで区別する |
| [0021](0021-guest-session-identity.md) | ゲスト本人を署名付きCookieで保持する |
| [0022](0022-guest-session-refresh.md) | ゲストは入室前に同じ本人のCookieを更新する |
| [0023](0023-guest-google-link-same-identity.md) | ゲストの本人IDへGoogleを後付けで連携する |
| [0024](0024-pbi-shared-manual-order.md) | PBIの優先順をProjectの共通手動順で管理する |
| [0025](0025-room-without-host.md) | ルームにホストを置かず、退出を本人だけの操作にする |
| [0026](0026-account-session-refresh-on-entry.md) | Googleの本人も入室時にCookieを自動で更新する |
| [0027](0027-color-tokens-and-lint.md) | 色と角丸はDESIGN.mdの名前で書き、色の直書きはBiome公式の2ルールだけで止める |
| [0028](0028-vote-sticker-display-names.md) | 投票シールの画面の名前を「イチオシ！」「需要ありそう」にし、内部の種別名は変えない |
| [0029](0029-step-guide-seen-per-user.md) | ステップガイドの既読は本人×ステップ×案内の版で端末に残し、ルームをまたいで再表示しない |
| [0030](0030-ci-release-fatal-bug-bar.md) | CIはリリース時の致命的な不具合を止めることを基準にし、PRでは変更範囲に応じて検査を絞る |
| [0031](0031-loop-development.md) | エージェントのループで改善から本番公開までを回し続ける |
| [0032](0032-vote-sticker-label-by-phase.md) | 3票のシールは課題・問いでは「いいね」、アイデアでは「需要ありそう」と呼ぶ |
| [0033](0033-note-move-never-fails.md) | 共有付箋の移動は本人の操作を優先し、失敗を数えて減らし続ける |
| [0034](0034-loop-work-queue-on-issues.md) | 待ち行列を Issue に置き、beads へ移さない（[0043](0043-loop-work-queue-on-beads.md)に置き換え） |
| [0035](0035-loop-asks-humans-for-what-only-humans-can-do.md) | ループは人にしかできない作業だけを人に頼み、頼んだことを確実に届ける |
| [0036](0036-loop-auto-merge-parallel-ci.md) | ループは必須チェックを待たずに auto-merge を予約し、PR の必須チェックは分割して並列に回す |
| [0037](0037-advance-notice-instead-of-ready.md) | 完了の表明をやめ、誰でも進められる予告つきの進行にする（投票の完了を待つ点は[0069](0069-advance-without-waiting-for-votes.md)で変更） |
| [0038](0038-loop-does-not-wait-for-owner-approval.md) | ループとオーナーのセッションは、オーナーの承認を待たずにマージと公開まで進める |
| [0039](0039-advance-notice-even-when-alone.md) | 1人で使うときも、次のステップへ進む前に予告を出す |
| [0040](0040-pr-preview-on-label.md) | PR Previewは preview ラベルを付けたPRだけに作る |
| [0041](0041-pr-smoke-before-merge.md) | Workerに入る変更のPRでは、マージ前に本番構成のsmokeを回す |
| [0042](0042-prd-character-level-coediting.md) | 成果の PRD は Yjs で文字単位に同時に書き、文書の真実を RoomDO に置く |
| [0043](0043-loop-work-queue-on-beads.md) | ループの作業の待ち行列を beads に移す（[0061](0061-loop-work-queue-back-on-issues.md)に置き換え） |
| [0044](0044-canvas-continuation-room.md) | 成果からキャンバスで続けるときは、別の続きのルームを 1 つだけ作る |
| [0045](0045-room-flow-as-ordered-steps.md) | ルームの流れを、ルームごとに持つステップの並びにする |
| [0046](0046-board-images-in-room-do.md) | フリーボードに貼る画面の案は、RoomDO に BLOB で持つ（HTML を描かない点は[0066](0066-render-pasted-screen-html-in-sandbox.md)で変更） |
| [0047](0047-stitch-prompt-template.md) | 依頼文の雛形は画面で組み立て、下書きと例だけを RoomDO に持つ |
| [0048](0048-free-board-presentation.md) | フリーボードの発表は、くじの順番を RoomDO の 1 行に持ち、本流の共有とは別にする |
| [0049](0049-free-presentation-investment.md) | 発表ごとの投資は、途中の額を本人にだけ返し、締め切ったら案ごとの合計に畳んで残す |
| [0050](0050-browser-before-release-train.md) | 実ブラウザの配置の検査は PR で回さず、本番の便の前で回す |
| [0051](0051-claude-code-only-dev-agent.md) | 開発のエージェントを Claude Code に絞り、手元の検査を hooks で保証する |
| [0052](0052-prd-card-on-continuation-canvas.md) | 続きのキャンバスの PRD の札は成果の PRD を開く窓にし、盤面の材料は人が押したときに文字として写す |
| [0053](0053-layout-check-on-ui-prs.md) | 画面を変えた PR だけ、関係する配置の検査を必須チェック test の中で回す |
| [0054](0054-train-browser-flaky-and-culprits.md) | 便の前の browser は1回やり直して揺れと本物を分け、落ちたら原因の候補を出して臨時の便で出す |
| [0055](0055-own-ai-participant-seat.md) | つないだ AI を、進む条件に数えない AI の席としてルームに入れる |
| [0056](0056-writing-interview-for-solo-writing.md) | 1 人のルームの個人で書くステップで、AI がインタビューのように聞くカードを出す |
| [0057](0057-wait-for-my-ai-requests.md) | 自分の AI への依頼は続きのルームに残し、つないだ本人の AI が待ち受けの道具で受け取って答える |
| [0058](0058-no-selection-bar-on-step-flow.md) | ステップで進める本流では、付箋を選んでも操作の帯を出さない |
| [0059](0059-outcome-graph-cards-on-continuation-canvas.md) | 続きのキャンバスに元の成果の AI と PRD のカードを出し、盤面の位置だけを続きのルームに持つ |
| [0060](0060-board-shapes-in-room-do.md) | フリーボードの文字・図形・線・矢印を、付箋と別の物として RoomDO に持つ |
| [0061](0061-loop-work-queue-back-on-issues.md) | ループの待ち行列を GitHub の Issue とラベルに戻し、beads をループから外す |
| [0062](0062-loop-scope-focus-and-cost.md) | ループが自分で決める体験の改善を絞り、注力を管理画面と成果画面に置く |
| [0063](0063-keep-ai-results-and-regenerate-only-on-request.md) | AI の結果は消さず黙って作り直さないが、人が押す「作り直す」は残す |
| [0064](0064-not-open-source-in-public-text.md) | 外向けの文章でこのリポジトリをオープンソースと称さない |
| [0065](0065-light-loop-issues.md) | ループの Issue は短い自由記述にし、ラベルの無い Issue を拾わない |
| [0066](0066-render-pasted-screen-html-in-sandbox.md) | 板に貼った画面の HTML は、貼った人のタブで焼き固め、別の origin でスクリプトなしに描く |
| [0067](0067-browser-api-direct-to-api-worker.md) | ブラウザからの /api は、アプリの Worker を通さず api-worker へ直接届ける |
| [0068](0068-prd-card-size-width-by-person-height-by-content.md) | 盤面の PRD の札は幅だけを覚え、高さは中身で決め、文字ごと拡大する |
| [0069](0069-advance-without-waiting-for-votes.md) | 投票の完了を待たず、誰でも次のステップへ進められるようにする |
| [0070](0070-anonymous-note-comments.md) | 付箋のコメントは RoomDO に持ち、書き手を配らずに付箋に載せて届ける |
| [0071](0071-admin-origin-behind-access.md) | 管理の画面と API は、公開とは別のオリジン・別の Worker に置き、手前に Cloudflare Access を置く |
| [0072](0072-complete-with-advance-notice.md) | 最後の完了も予告で進め、全員の画面で同時に完成を見せる |
| [0073](0073-prerendered-public-pages-from-small-worker.md) | 公開ページは先に描いておき、小さい入口の Worker から返す |
| [0074](0074-touch-screens-as-own-parts-in-continuation-room.md) | AI が返す画面は決めた部品の名前と中身だけで受け取り、自作の部品で描いて、続きのルームで部品 1 つずつ直す |
| [0075](0075-card-requests-to-waiting-ai.md) | グラフのカードと触れる画面案の直しも待ち受けの AI に頼み、人が直した今の形を渡して、選んだ部品だけ直させる |
| [0076](0076-voice-input-device-first-then-workers-ai.md) | 声は端末の中で文字にできればそこで行い、できないブラウザだけ Workers AI の Whisper へ送る |
| [0077](0077-production-watch-without-new-service.md) | 本番の見張りを、今ある記録と GitHub だけで作り、判断の前後に AI を使わない |
| [0078](0078-short-e2e-before-release-train.md) | 本物の画面とサーバーを通す短い E2E を 1 本だけ作り、本番の便の前で回す |
| [0079](0079-keep-nextjs-opennext-over-vinext.md) | 画面の土台は Next.js と OpenNext のまま保ち、vinext へは移さない |
| [0080](0080-keep-server-action-ids-across-releases.md) | 操作の ID を公開をまたいで同じ値にし、開いたままの画面から続けて操作できるようにする |
| [0081](0081-run-train-gate-checks-on-develop.md) | 便の門の browser と E2E を develop へのマージの後にも回し、落ちたら mend が便より前に直す |
