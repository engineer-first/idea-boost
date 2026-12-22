# 機能の地図

主な機能ごとに、利用者の行き方、早く着く方法、振る舞いを確かめるテストを並べる。
変えた機能の行を見て、手で歩く前に近いテストを回し、足りない所だけ画面で確かめる。
旅（J0〜J6）は[巡回の旅](../../../docs/loop/ux-rubric.md#旅)と同じ番号。

- 画面のテスト（`tests/browser/`）は Storybook の画面を Playwright で操作する（`npm run test:browser -- <ファイル>`、Storybook を 6006 で立てておく）。
- サーバーのテスト（`workers/`）は RoomDO・api-worker を実 WS で動かす（`npm run test:workers -- <ファイル>`）。
- 早道の `/dev/verify` は `npm run dev:verify` で開く（[ローカル検証環境](../../../docs/development/local-verification.md)）。ステップを選ぶと、その状態のルームを作る。

| 機能 | 旅 | 利用者の行き方 | 早道 | 確かめるテスト |
| - | - | - | - | - |
| はじめる・ログイン | J0 | `/` →「はじめる」→ Google かゲストで表示名 → `/home` | `/login` の「開発用ユーザーでログイン」 | [auth-entry](../../../tests/browser/auth-entry.spec.ts)、[room-entry](../../../workers/room-entry.spec.ts) |
| 最近のルーム・過去の成果 | J5 | `/home` の最近のルーム、「過去の成果を見る」→ `/completed-rooms` | dev:verify の「完了を準備」 | [home-history](../../../tests/browser/home-history.spec.ts)、[completed-rooms](../../../tests/browser/completed-rooms.spec.ts)、[completed-rooms](../../../workers/completed-rooms.spec.ts) |
| ルーム作成・招待・参加 | J1 | `/home`「ルームを作成」→ 開始待ちの「リンクをコピー」→ `/invite/<招待コード>` | dev:verify の「開始待ち」（3人参加済み） | [room-lobby](../../../tests/browser/room-lobby.spec.ts)、[invite-sharing](../../../tests/browser/invite-sharing.spec.ts)、[room-participation](../../../workers/room-participation.spec.ts) |
| マイ付箋を書く | J2 | 各フェーズの個人ステップ（1-1・2-1・3-1）でマイ付箋に書き Enter | dev:verify の 1-1 | [private-writing](../../../tests/browser/private-writing.spec.ts)、[visibility](../../../workers/visibility.spec.ts) |
| 共有（発表者の交代） | J2 | 共有ステップ（1-2・2-2）で発表者が付箋を出し「次の人へ」 | dev:verify の 1-2 | [sharing-flow](../../../tests/browser/sharing-flow.spec.ts)、[sharing](../../../workers/room/sharing.spec.ts) |
| 付箋の移動・グループ化 | J2 | 整理ステップ（1-3）で付箋をドラッグしてグループにする | dev:verify の 1-3、`npm run probe:note-move` | [canvas-move-sync](../../../tests/browser/canvas-move-sync.spec.ts)、[move-operations](../../../workers/room/move-operations.spec.ts) |
| 投票（シール） | J2 | 投票ステップで投票パレットのシールを選び、付箋に貼る | dev:verify の 1-4（Member は投票済み） | [vote-palette-feedback](../../../tests/browser/vote-palette-feedback.spec.ts)、[mobile-vote-tap](../../../tests/browser/mobile-vote-tap.spec.ts)、[iterative-workflow](../../../workers/room/iterative-workflow.spec.ts) |
| 付箋のコメント | J2 | 整理・2軸評価・投票・決定のステップかフリーボードで、道具の列の「コメント」→ 付箋を押して書く。付箋の左上の件数の印を押すと中身が出る | dev:verify の 1-3・1-5、2 つの使い捨てのプロファイルで同じルーム | [room-board-view](../../../features/room/templates/room-board-view.spec.tsx)（「付箋のコメント」）、[note-comments](../../../workers/room/note-comments.spec.ts)、[note-comment](../../../contracts/note-comment.spec.ts) |
| 決定・除外・再投票 | J2 | 決定ステップで候補を「除外」、1枚を採用 | dev:verify の 1-5（全員投票済み） | [decision-reselection](../../../tests/browser/decision-reselection.spec.ts)、[decisions](../../../workers/room/decisions.spec.ts) |
| 次のステップへ・予告 | J2 | 「次のステップへ」→ 5秒の予告（「まって！」で止める） | どのステップでも | [progress-button](../../../tests/browser/progress-button.spec.ts)、[advance-notice](../../../workers/room/advance-notice.spec.ts)、[timer-progress](../../../workers/room/timer-progress.spec.ts) |
| ステップガイド | J2 | ステップに入ると開く。「進め方」で開き直す | どのステップでも | [step-guide](../../../tests/browser/step-guide.spec.ts) |
| 問いの書き方の例（HMW） | J3 | 2-1 で問いの例を開く | dev:verify の 2-1 | [hmw-hints](../../../tests/browser/hmw-hints.spec.ts) |
| 発想支援・2軸マップ | J4 | 3-1 で発想支援を開く（スマホ縦は 💡 のシートの「考えるヒント」から）、3-2・3-3 で 2軸マップに置く | dev:verify の 3-1・3-2 | [idea-help](../../../tests/browser/idea-help.spec.ts)、[idea-mapping](../../../tests/browser/idea-mapping.spec.ts) |
| 成果（コピー・保存） | J5 | 3-5 で採用し成果を公開 → 成果の画面でコピー・テキスト保存・PNG 保存 | dev:verify の 3-5、「完了を準備」 | [room-outcome](../../../tests/browser/room-outcome.spec.ts)、[shared-outcomes](../../../workers/shared-outcomes.spec.ts)、[full-sprint](../../../workers/room/full-sprint.spec.ts) |
| 切断・再接続・除外 | J6 | 回線を切って戻る、ルームメニューから参加者を除外 | 2 つの使い捨てのプロファイルで同じルーム | [connection-recovery](../../../tests/browser/connection-recovery.spec.ts)、[member-removal](../../../tests/browser/member-removal.spec.ts)、[member-removal](../../../workers/room/member-removal.spec.ts) |
| 運営の管理画面 | — | `/admin`（運営の権限がある人だけ） | — | [admin-nav](../../../tests/browser/admin-nav.spec.ts)、[admin-api](../../../workers/admin-api.spec.ts) |
| ご意見 | — | `/feedback` | — | [feedback](../../../tests/browser/feedback.spec.ts)、[feedback](../../../workers/feedback.spec.ts) |
| 動画から来た人の入口 | J0 | `/yt` →「今すぐ試す」→ `/home`（「投票だけで決める」が選ばれている）、「1人でデモを見る」→ `/demo?solo` → すぐ 1-1（見本は自動で入り、「次へ」だけで成果まで。終わりに「自分のテーマで試す」）。展示用の `/demo` はテーマ・QR・「見本を入れる」のまま。YouTube から `/` に来た人の 1 画面目にも同じ 2 つを出す | — | [page](../../../app/yt/page.spec.tsx)、[video-welcome](../../../tests/browser/video-welcome.spec.ts)、[create-solo-demo-section](../../../features/room-lifecycle/containers/create-solo-demo-section.spec.tsx)、[demo-room](../../../workers/room/demo-room.spec.ts) |
| LP・ガイド | — | `/`（ログインなし）、`/guides` | — | [landing](../../../tests/browser/landing.spec.ts) |

機能を足す・消す・行き方を変えた PR では、この表の行も同じ PR で直す。テストのファイルを動かしたら、リンク切れを `npm run check:agent-harness` が止める。
