# 現在の構成とデータ責務

本番はNext.js / OpenNextのapp-workerと、D1 / RoomDOへの入口であるapi-workerの2 Worker構成。採用理由は[ADR 0001](../adr/0001-cloudflare-room-authority.md)、実装規約は[開発規約](../development/conventions.md)、提供する振る舞いは[PRD](../prd.md)と[進行仕様](../product/sprint-flow.md)。

## 境界

```mermaid
flowchart LR
  Browser[ブラウザ] --> App[app-worker / Next.js]
  App -->|service binding| API[api-worker]
  Browser -->|同一オリジンの /api と WS（ゾーンの経路で直接）| API
  API --> D1[D1 / 横断検索・権限・投影・意見]
  API --> Account[AccountDO / 本人の参加切り替え]
  Account --> Room[RoomDO / 1ルームの共有状態]
  API --> Room
  Room -->|保全後に非同期反映| D1
```

ブラウザからの`/api`（WebSocketを含む）は、同じホストのまま、ゾーンの経路でapi-workerが直接受ける（[ADR 0067](../adr/0067-browser-api-direct-to-api-worker.md)）。経路はCloudflareの側に置き、設定ファイルには書かない（[経路の手順](../operations/api-route.md)）。app-workerの`/api`転送は、経路の無い間と、経路の無い入口（専用環境・workers.dev・手元の確認）のために残す。`/api`の入口の確認はapi-workerの中に置く。

公開ページ（トップ・解説・動画の入口）は、公開の前に描いておいたHTMLを、入口の小さいWorker（[site-worker](../../workers/site-worker.ts)）が返す（[ADR 0073](../adr/0073-prerendered-public-pages-from-small-worker.md)）。ほかの要求はapp-workerへそのまま渡す。経路はCloudflareの側に置く（[経路の手順](../operations/site-route.md)）。

UI / Server Actions / api-worker / RoomDOの境界を保つ。ブラウザにセッション秘密や特権アクセスを置かず、境界のデータ形は`contracts/`に定義する。Next側のデータ取得は`lib/api-client.ts`、Workerの入口は`workers/api-worker.ts`。Google OIDCでログインし、HS256 JWT Cookieのセッションを各保護境界で検証する。

## どこが真実を持つか

| 場所 | 持つもの | 持たせないもの |
| - | - | - |
| RoomDO | メンバー・ホスト・付箋・進行・票・グループ・操作権・成果保全・進行記録・完了成果の閲覧対象と固定期限・再試行情報 | 他ルームの横断検索 |
| AccountDO | 本人の参加切り替え確認・同意済み操作と進捗・同じ操作の再試行 | ルーム内の在籍・ホスト・共有状態の第二の権威 |
| D1 | ユーザー・招待コードからルームの解決・ユーザー権限・共有成果と進行記録の投影・完了ルームの索引・意見 | ルーム内の操作を受理する第二の権威 |
| contracts | WS / REST / セッションの形・入力検証・共通定数 | 認可そのもの、永続化、実行時の真実 |
| クライアント | サーバー状態の畳み込み・URL・ローカルUI状態 | 他者の未共有付箋や投票中の個別票 |

未完了ルームへの同時参加は本人単位で1つに制限する。AccountDOが参加・作成・再訪を制御し、各RoomDOの参加事実を照合する。ホスト交代と退出は元RoomDO内でまとめて確定し、移動先の受入れ準備だけでは操作権を与えない。既存WebSocketと古い入室確認にも制限を適用する。方式と導入時照合は[ADR 0015](../adr/0015-account-room-participation.md)、手順は[作成と参加先切り替え](../operations/room-creation.md)を参照。

## 保全と読み取り

操作の可否と可視性はRoomDOで判定し、`workers/visibility.ts`を通して受信者別に配信する。D1の投影はルーム横断の閲覧用で、失敗時はRoomDOで保全した内容から再試行する。完了時の成果と本人向け再訪権は同じ更新単位で保全する。途中退出の閲覧希望は在籍と別にRoomDOで保持し、完了時の在籍者とともに閲覧対象にする。成果を残さない本人退出は閲覧権を撤回し、D1索引が追いつく前もRoomDOで取得を拒否する。

未完了の成果は最後の利用から180日、本人向け再訪対象の完了ルームは初回完了から180日。意見は初回受信から30日で、別権限と別期限を持つ。取得時にも期限を拒否し、削除の成功を待って閲覧許可することはない。閲覧や再試行で保持期限を延長しない。

実行手順と失敗時の確認は[共有成果](../operations/shared-outcomes.md)、[意見](../operations/feedback.md)、[権限付与](../operations/access.md)へ分ける。

## コード・設定から確認する

- 配信とバインディング：[app設定](../../wrangler.jsonc)、[API設定](../../workers/wrangler.jsonc)、[API転送](../../workers/app-worker.ts)
- ルームの入口：[RoomDO](../../workers/room/room-do.ts)、[操作を受けるかの決まり](../../workers/room/message-rules.ts)、[進行](../../workers/room/phase.ts)（[進めてよいか](../../workers/room/advance-conditions.ts)・[移行の確定](../../workers/room/advance-commit.ts)）、[付箋を動かす](../../workers/room/move-operations.ts)、[1 人へ届ける今の状態](../../workers/room/room-snapshot.ts)、[可視性](../../workers/visibility.ts)
- API の入口：[確かめと振り分け](../../workers/api-worker.ts)、[ルーム](../../workers/rooms-api.ts)、[本人](../../workers/account-api.ts)、[運営](../../workers/operator-api.ts)
- 参加：[AccountDO](../../workers/account/account-do.ts)、[入る・移る手順](../../workers/account/participation-move.ts)、[参加の索引](../../workers/account/participation-index.ts)
- 保存と投影：[成果保全](../../workers/room/shared-outcome-storage.ts)、[進行記録](../../workers/room/progress-history.ts)、[完了ルーム](../../workers/room/completed-rooms.ts)
- スキーマ：[D1 migrations](../../workers/migrations/)、[RoomDO migrations](../../workers/room-do-migrations/)。現在の図はStorybookの`Schema/*`を生成して確認する
- 依存：Storybookの`Dependencies/*`。手書きの変動するfeature一覧を正本にしない
- 公開：[リリース運用](../operations/release.md)、[Deploy workflow](../../.github/workflows/deploy.yml)

図による解説は[構成](../site/architecture/index.html)・[データ責務](../site/data-ownership/index.html)・[Cloudflare](../site/cloudflare-map/index.html)。`site/deploy-map/system.puml`は採用時の図の編集資料として保持し、現行構成図を別々に手動更新する正本にはしない。
