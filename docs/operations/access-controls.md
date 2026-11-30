# 専用環境の入室・保存期間・接続元の設定

企業ごとの専用環境で、招待コードの期限・共有成果の保存期間・接続できるネットワークを絞る設定。
環境の立て方そのものは、[企業ごとの専用環境](dedicated-environment.md)の手順に従う。
設定は wrangler の `vars` に置く。**設定しない環境は ideaboost.dev と同じ動き**になる。
読み方の正本は [contracts/access-controls.ts](../../contracts/access-controls.ts)。

| 設定（vars）                                | 既定（未設定） | 置く Worker  | 効き方                                                                                                                                                                                                                                                |
| ------------------------------------------- | -------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INVITE_CODE_MAX_AGE_HOURS=24`              | 期限なし       | API          | ルームを作ってからこの時間を過ぎた招待コード・招待 URL では、新しく入れない。照会と参加は 410（`invite_expired`）を返し、招待ページは「有効期限が切れています」と出す。すでに参加している人はルームの URL やホームから入り直せる                      |
| `OUTCOME_RETENTION_DAYS=30`                 | `180`          | API とアプリ | 共有成果・進行記録・完了ルーム（本人向けの見返しと AI の結果を含む）を残す日数。`0`・`30`・`90`・`180` から選ぶ。期限の数え方は今と同じ（未完了は最後の利用から、完了は初回完了から固定）。アプリにも置くと `/privacy` の日数が変わる                 |
| `IP_ALLOWLIST=203.0.113.0/24,2001:db8::/32` | 制限なし       | API とアプリ | CIDR（単独の IP も可）をカンマ区切りで書く。Cloudflare が付ける `CF-Connecting-IP` が一覧の外なら、画面・`/api`・WebSocket をすべて 403 で止める。画面には理由と相談先（社内ネットワーク・VPN・管理者）を日本語で出し、API は `ip_not_allowed` を返す |

- 書き間違いは絞る側に倒す。`INVITE_CODE_MAX_AGE_HOURS` が正の整数でなければすぐ期限切れ（誰も新しく入れない）、`OUTCOME_RETENTION_DAYS` が 4 つ以外なら `0`、`IP_ALLOWLIST` に読める範囲が 1 つも無ければ誰も通さない。
- `OUTCOME_RETENTION_DAYS=0` は「会が終わったら消す」。完了直後の成果画面と進行中のルームが動くよう、**最後の利用・完了から 24 時間**だけ残して消す（作業中のルームも 24 時間の無接続で閉じるため、これより短くしない）。
- 保存期間を変えると、その後に計算する期限から効く。すでに完了したルームの期限は変えない。早く消したいルームは下の即時削除を使う。
- `IP_ALLOWLIST` はアプリとAPIの両方に置く。アプリの Worker が入口ですべてを確かめ、API の Worker は `workers.dev` から直接届く分を止める。
  API の Worker は、`CF-Connecting-IP` の無いリクエストをアプリの Worker からのサービスバインディングとして通す（インターネットから届くリクエストには Cloudflare が必ず付け、利用者は消すことも偽ることもできない）。
- `IP_ALLOWLIST` を使う環境では、API の Worker の設定に **`"workers_dev": false` を必ず書く**。直接の入口そのものを無くし、上の判定だけに頼らない。
- 静的ファイル（`/_next/static` の JS・CSS・画像）は Workers の前に Cloudflare が配るため、`IP_ALLOWLIST` では止まらない。利用者のデータは含まない。止めたいときはアプリの `assets.run_worker_first` を `true` にする。
- 社内からの接続元 IP は企業の情報システム部門に確かめる。リモートワークで VPN を使わない人がいるなら、その人は入れなくなる。

## ルームの中での入室の締め切り

設定ではなく、ルームの参加者が使う。招待（メニュー → 招待する）の中の「入室を締め切る」を入れると、招待コードやリンクを知っていても新しい人は入れなくなる（照会と参加は `entry_locked` / `destination_locked`）。
ホストのいないルーム（[ADR 0025](../adr/0025-room-without-host.md)）なので、参加者なら誰でも締め切り・解除ができる。いま参加している人は締め切り後も入り直せる。退出した人は新しい人と同じ扱いで入れない。ルームの進行には触れない。

## 削除の記録と即時削除

共有成果・進行記録・完了ルームを消すと、D1 の `data_deletion_records` に「どのルームの・何を（`shared_outcome` / `progress_history` / `completed_room`）・いつ・なぜ（`expired` 保存期間 / `requested` 即時削除）」を残す。即時削除では実行した運営のユーザー ID（`requested_by`）も残す。本文・参加者は残さない。

```sh
npx wrangler d1 execute <DB 名> --remote --config workers/<設定ファイル> \
  --command "SELECT room_id, target, cause, requested_by, datetime(deleted_at/1000,'unixepoch') FROM data_deletion_records ORDER BY id DESC LIMIT 50"
```

運営の即時削除は `DELETE /api/admin/rooms/:roomId/data`。運営の管理者資格（`shared_outcomes:manage_access`、[認証と権限付与](access.md)）を持つ人だけが使える。
この資格は画面から付け外しできず CLI で付与する（閲覧者の管理と同じ資格に、ルームの削除も含めた）。進行中のルームも消せるため、付与する人を絞る。
進行中のルームは参加者を切断して作業中の付箋ごと消し、共有成果・進行記録・完了ルーム・招待コードを消す。同じルームに何度呼んでもよい。
画面からは `/shared-outcomes` のルームの詳細の「このルームのデータを削除」から消す（資格のある人にだけ出る。取り消せないことを確認してから消す）。
消した記録は管理画面の「削除の記録」（`/admin/deletions`）で、日時・ルーム ID・消したもの・理由・実行した人を新しい順に見られる。

`OPERATOR_OUTCOME_ACCESS=disabled` の環境では共有成果の一覧・詳細が無いため、画面からは消せない。権限のあるアカウントでログインしたブラウザの開発者ツールから呼ぶ。

```js
await fetch("/api/admin/rooms/<ルームID>/data", { method: "DELETE" });
```

ルーム ID は `data_deletion_records`・`rooms` から確かめる。
