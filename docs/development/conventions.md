# 開発規約

[AGENTS.md](../../AGENTS.md) の表で該当する節を、変更前に読む。複数の境界にまたがる作業では各節を併用する。

## コード配置と命名

| 場所 | 責務 |
| - | - |
| `app/` | Next.js の予約ファイルと 1 ルート専用の組み立て view。`page.tsx` は認証・params 解決・データ取得の配線に徹する。2 ルート以上で使う資産は `features/` へ昇格する |
| `features/` | ユーザーに見える機能単位のドメイン UI。公開境界は `index.ts` |
| `components/ui/` | ドメインを知らない汎用部品。`components/schema-diagrams/`・`components/design-tokens/` は Storybook 専用 |
| `contracts/` | クライアント・サーバー共通の zod 境界スキーマ。`*.fixture.ts` はテスト・stories 専用で、本番から import しない |
| `workers/` | `api-worker.ts` が D1 / RoomDO への唯一の入口で、全員に効く確かめと振り分けだけを持つ。処理は `rooms-api.ts`（ルーム）・`account-api.ts`（本人）・`operator-api.ts`（運営）へ分ける。`room/room-do.ts` は 1 ルーム = 1 DO、`account/account-do.ts` は 1 人 = 1 DO の façade で、ドメインロジックは同じディレクトリのモジュールに分ける |
| `lib/` | ドメイン非依存のインフラ。React コンポーネントとドメイン文言を置かない（文言は feature の notify） |

依存方向は `app → features → components/ui・lib → contracts`。細則と許可エッジの正本は [ast-grep ルール](../../rules/ast-grep)（`npm run lint:boundaries`）。エッジを増やすときは循環がないことを確かめ、[feature-dependencies-one-way.yml](../../rules/ast-grep/feature-dependencies-one-way.yml) を更新する。

- feature の配置は「フラット or 5 箱」（`containers / templates / organisms / molecules / logic`、`npm run check:feature-layout` が検査）。新規 UI の既定は `molecules/`、hook・reducer・Server Action・純関数・定数は `logic/`。背景は [ADR 0002](../adr/0002-feature-boundaries.md)・[0003](../adr/0003-feature-bands.md)。
- spec / stories / fixture は実装と同居させる。container と view はステムを揃える（`room-board.tsx` / `room-board-view.tsx`）。
- 読込時に登録・初期化などの副作用を起こすモジュールを足したら、`package.json` の `sideEffects` に列挙する。漏れると未使用 export の削除に巻き込まれる。静的検査で見つかるのは bare import だけ。

## UI

- container / view を分離する。view は props と callback だけで動き、Storybook に単体で載せられるようにする。
- 状態は純関数 reducer と RoomDO のサーバー権威で持つ。クライアント状態はサーバー真実の畳み込み・URL・部品ローカルの 3 種だけで、グローバルストア（Zustand / Redux 等）は入れない。
- すべての UI コンポーネントに stories を作る。タイトルは「機能名/部品名」（`Notes/NoteCard`）で、配置ディレクトリを含めない。
- 外部 API は MSW（`app/mocks/`）、WS は `webSocketFactory` へのフェイク注入でモックする。生のテストデータや固定コンテンツはコンポーネントの外（fixture 等）に置く。
- スマホ幅の画面は AI が判断して作り・直し、人に案や確認を求めない。新機能は PC を主に設計し、スマホ幅でも崩れ・はみ出し・押せない所が無い状態を必ず一緒に出す（2026-12-07 のオーナーの方針）。
- スマホ縦の盤面で決めた形（2026-12-07・22・23 のオーナーの指摘）：
  - 上端はタイマーのゲージ（残り秒数つき）。浮いた丸い時計は出さない。現在地は既存の札だけで示す。上の帯の下は、ヒント・決定事項の札・「…」の 1 段だけで、個人ステップの書く欄はその直下から始める
  - 次へ進む操作の文言は「次へ」。次のステップの名前を出さない
  - 投票は下の置き場でシールを選んでから付箋をタップして貼り、1 枚に何票も貼れる。スワイプ投票はしない
  - 2 軸マップは全体が見える所から始める。付箋を引いて動かした後は下のシートを出さない（タップで出す）。除外・戻すは長押しのシートだけに置き、指で触った付箋の横に札を出さない
  - ヒントのボタンは「…」と同じ枠・大きさ。「AI でグループ分け」は左下のコメントと同じ段に置く。決めた付箋へ寄るときは、はんことグループの名前まで見せる
- スマホで下に固定した部品をキーボードの上へ出すときは `features/room/logic/use-keyboard-inset.ts` を使う。viewport の `interactive-widget=resizes-content` は入れない。iOS Safari は対応した 27.3 でも入力欄が隠れる報告があり（WebKit bug 259770）、Chrome Android だけ盤面が揺れる。
- 一度 AI が作った結果は、タブや選択肢を移って戻っても消さず、黙って作り直さない（[ADR 0063](../adr/0063-keep-ai-results-and-regenerate-only-on-request.md)）。次のステップへ進む前の予告と「まって！」は [ADR 0037](../adr/0037-advance-notice-instead-of-ready.md)・[0039](../adr/0039-advance-notice-even-when-alone.md)。
- 決定のステップ（オーナーの指摘）：
  - 入った時点で「決定する」モードにする（途中参加・再読み込みも同じ）。キャンセル・Escape で抜けたら同じステップのうちは戻さず、「決定する…を選ぶ」で入り直す（2026-12-08）
  - モードは人ごとに各自の画面だけで持ち、RoomDO にも共同編集の文書にも載せない。ほかの人の切り替え・決定・取り消しで自分のモードを変えず、自分で確定を取り消した人だけモードに入って選び直す。全員へ届くのは決定とはんこの動きだけ（2026-12-15）
  - 押し方のヒント（「クリックで決定」など）は出さず、はんこのカーソルで示す（2026-12-15）

## API

- D1 / RoomDO へのアクセスは必ず `workers/api-worker.ts` を経由し、Next から直接触らない。
- API 境界で `contracts/` の zod スキーマによる入力検証と認可を行う。認証が必要な箇所は毎回 `getCurrentUser()` / `getSessionFromRequest()` を通し、Proxy に頼らない。レスポンスは最小限にする。
- Server Action の ID は、ファイルの場所・関数名・使う引数の位置から決まり、公開をまたいで変わらない（`npm run build` の最後に [stable-action-ids.mts](../../scripts/stable-action-ids.mts) がそろえる。[ADR 0080](../adr/0080-keep-server-action-ids-across-releases.md)）。公開の前から開いていた画面が、前の版の引数のまま呼んでくる。
  - `"use server"` で始まるファイルから、名前を付けて書き出す。部品や関数の中に書くとビルドが落ちる（名前が無く、順番の番号で呼ばれるため）。
  - 引数は型を信じず、入口で zod（新しく作るなら `z.strictObject`）か本人の照合で確かめる。
  - 同じ形のまま意味を変えるときは、関数名を変える。古い画面の操作は 409 で断られ、読み直すまで通らない。
  - ファイルの移動・改名でも、その 1 回の公開だけ同じことが起きる。
- 運営者だけが使う画面・API は [admin-surface.ts](../../workers/lib/admin-surface.ts) に足し、管理の Worker（admin.ideaboost.dev）から出す。公開の Worker から管理の API を呼ばない（[ADR 0071](../adr/0071-admin-origin-behind-access.md)、[管理の口](../operations/admin-origin.md)）。

## 共有状態と認可

- メンバー・付箋・フェーズ・投票・グルーピング等の共有状態は RoomDO だけが持つ。D1 の `rooms` 行は招待コードからルームを解決するディレクトリにすぎない。
- ノートのスナップショットと配信は必ず [workers/visibility.ts](../../workers/visibility.ts) の `visibleTo()` を経由する。新しい情報は既定で受信者ごとの可視性判定を通し、全員配信は、全員共有と明示的に設計された情報（メンバー・フェーズ進行など）だけにする。
- 可視性・認可の変更では、非メンバー・非 author・未認証が「できない」否定系を先に書く。[workers/visibility.spec.ts](../../workers/visibility.spec.ts) のテーブルと、関連する `workers/` の spec を必ず更新する。
- 参加者の操作を足したら、受ける条件を [message-rules.ts](../../workers/room/message-rules.ts) の `MESSAGE_RULES` に書く（無いと型で落ちる）。処理へ渡す前に断るのは [message-gate.ts](../../workers/room/message-gate.ts) の 1 か所、「誰ができるか」の一覧は [message-authorization.spec.ts](../../workers/room/message-authorization.spec.ts)。付箋の作者と公開範囲は、付箋を読む処理で確かめる。
- `authorId` / `roomId` 等、クライアントに書き換えさせたくないフィールドを、クライアントが送るメッセージに含めない。認可チェックだけに頼らず形で塞ぐ。

## Migration

- D1 migration は `workers/migrations/NNNN_snake_case_name.sql`（最大の番号 + 1）に 1 ファイル 1 意図で作り、`npm run db:migrate` でローカルに適用する。意図として戻せる形にし、スコープを最小限にする。
- D1 は列・テーブルの追加を優先し、`IF NOT EXISTS` で冪等に見せかけない。`DROP`・データの変換は別の migration に分け、適用前にユーザーへ確認する（ループは [expand のみ](../loop/README.md#リスク段階)）。公開は migration を API より先に適用し、適用したスキーマは版を戻しても戻らない。
- RoomDO の migration は `npm run new:room-do-migration -- 短い説明` で作り、`.sql` だけコミットする（`workers/room-do-migrations/index.ts` は gitignore 済みの生成物）。
- まだ何も無い新しいルームだけは、全部の `.sql` を流した結果（生成物の `ROOM_DO_BASELINE`）から 1 回で作る。源泉は `.sql` のままで、手で直すものは無い。順に流したルームと同じ形になることは `workers/room-do-migrations/baseline.spec.ts` が止める。初期の行に時刻・乱数を入れる migration は、作ったビルドの値が全部の新しいルームに入るので書かない。
- develop にマージ済みの RoomDO の `.sql` は変更・削除せず、新規 migration で直す。適用履歴は ID しか記録しないので、書き換えると DO の間でスキーマが分かれる（CI も止める）。
- 未マージの自分の RoomDO `.sql` は編集してよい。内容を変えたらファイル名の秒（ID）もずらすと、適用済みのローカル DO が停止して気づける。
- 構造のルール（FK インデックス等）は [.tbls/](../../.tbls) の `lint` に足す（`npm run db:schema:lint`）。ER 図は `npm run storybook` の `Schema/*` に自動で出るので、PR では手元で目視する。
