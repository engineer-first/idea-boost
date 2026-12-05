# 本番の認証と閲覧権限

本番の権限操作はリポジトリルートから実行する。CLIは[workers/wrangler.jsonc](../../workers/wrangler.jsonc)の本番D1を`--remote`で操作する。ローカル権限の変更には使わない。

## 前提を確認する

1. 対応するアプリ・API WorkerとD1 migrationを公開済みであることを確認する。
2. 権限を付ける人が[本番アプリ](https://ideaboost.dev)へ一度Googleログインする。CLIは未登録ユーザーを作らない。
3. `npm ci`を済ませ、D1を操作できるCloudflareアカウントでWranglerへ認証する。

運用CLIは `npm ci` で導入したリポジトリ内のWranglerを使う。設定にJSONCを使うため、JSONC非対応のWrangler v3.91.0未満（v1を含む）は対象外。[Cloudflare公式の設定形式の説明](https://developers.cloudflare.com/workers/wrangler/configuration/)を参照する。

ローカル端末では次を実行し、ブラウザでログインを完了する。

```sh
npx wrangler login
npx wrangler whoami
```

本番D1の所有アカウントはWrangler設定の `account_id` で明示しているため、複数アカウントに所属していても非対話CLIで選択できる。[Cloudflare公式の設定説明](https://developers.cloudflare.com/workers/wrangler/configuration/#inheritable-keys)も参照する。

ブラウザログインを使わないCI等では、対象アカウントのD1操作権限を持つAPI tokenを`CLOUDFLARE_API_TOKEN`に設定する。値は秘密として管理し、文書やGitへ保存しない。設定方法は[Cloudflare公式のAPI token作成手順](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)を参照する。

ループが使うtokenは、1PasswordのAutomation保管庫に置き、`scripts/loop/loop-secret.sh`で読む（[秘密の置き場](../loop/reference.md#秘密の置き場)）。

## 必要な権限を選ぶ

| 権限                            | できること                                                                                                                      | 確認する画面       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `shared_outcomes:read`          | 全ルームの共有成果・進行記録を閲覧                                                                                              | `/shared-outcomes` |
| `shared_outcomes:manage_access` | 登録済みユーザーの成果・意見の閲覧権限を付与・剥奪。ルームのデータの即時削除（[設定](access-controls.md#削除の記録と即時削除)） | `/admin/access`    |
| `feedback:read`                 | 参加者が任意に投稿した意見を閲覧                                                                                                | `/feedback`        |

`/admin`（管理の概要）は権限に応じて見える数字が変わる。権限がない項目は値を返さない。

3権限は独立している。成果の閲覧者に意見の閲覧権限を自動付与しない。
`/admin/access` では従来の `shared_outcomes:manage_access` を管理者資格として使い、成果・意見の閲覧権限をそれぞれ付与・取消できる。管理権限自体はGUIでは変更できない。

## GUIで閲覧者を管理する

1. 管理者がGoogleログインして `/admin/access` を開く。
2. 「成果閲覧権限」または「意見閲覧権限」の欄で現在の閲覧者を確認する。
3. 対象欄のメールアドレスへ、Googleログイン済みユーザーのメールを入力して「追加」を押す。付与後は対象の一覧に表示される。
4. 取消する場合は、対象欄のユーザーの「権限を取り消す」を押す。もう一方の閲覧権限は変わらない。

未登録メールには先にGoogleログインする案内を表示する。通信失敗時は入力を保持し、同じ対象へ再試行できる。権限変更後の一覧取得だけが失敗した場合は、変更完了と一覧未確認を区別して案内する。

## 付与して確認する

初期の運営者が3つの役割を兼ねる場合の例。担当が異なる場合は必要な権限だけを対象メールへ付与する。

```sh
npm run access:grant -- shared_outcomes:read junhat6@gmail.com
npm run access:grant -- shared_outcomes:manage_access junhat6@gmail.com
npm run access:grant -- feedback:read junhat6@gmail.com
npm run access:list
```

一覧に対象メールと付与した権限があることを確認し、本人が上表の画面を開く。データがない場合は空状態になる。Workerは取得・操作のたびにセッションとD1の現在の権限を確認する。

## 取り消す

```sh
npm run access:revoke -- feedback:read reader@example.com
npm run access:revoke -- shared_outcomes:manage_access reader@example.com
npm run access:list
```

権限一覧と次の取得が拒否されることを確認する。すでに端末へ渡った内容を回収する機能はない。

## 閲覧と権限変更の記録（監査ログ）

権限を使った次の操作を、D1 の `operator_audit_log` に 1 行ずつ残す。誰が（ユーザー ID と操作時点のメール）・いつ・何に対して（ルーム ID、または対象者と権限）を記録し、成果や意見の本文・検索語は記録しない。

| 記録する操作                   | 記録する対象              |
| ------------------------------ | ------------------------- |
| 共有成果の一覧・詳細を開く     | 詳細はルーム ID           |
| 進行記録を開く                 | ルーム ID                 |
| 意見の一覧を開く               | なし                      |
| 画面から閲覧権限を付与・取消す | 対象者の ID・メールと権限 |

- 記録に失敗したときは閲覧を返さない（503）。権限の変更は記録と同じ batch で行い、どちらかだけが残ることはない。
- 記録は 365 日後に毎時の cron が削除する。運営者や対象者が退会しても、メールの写しは保持期間のあいだ残る。
- `shared_outcomes:manage_access` を持つ人が `/admin/audit` で新しい順に見られる（API は `GET /api/admin/audit`）。
- `npm run access:grant`・`access:revoke`（CLI で D1 を直接書く）は記録されない。CLI の操作は Cloudflare の監査ログで追う。

## 失敗時

| 表示・状況                                                  | 確認すること                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `In a non-interactive environment ... CLOUDFLARE_API_TOKEN` | CLIがWranglerを非対話で呼ぶため未認証のままログインできない。先に端末で`wrangler login`を完了するか、実行環境にtokenを設定する                                                                                                                                          |
| `More than one account available ... non-interactive mode`  | Wrangler設定に `account_id` があるか確認する。この設定変更を含まないリポジトリで実行する場合は、上記のWranglerの前提を満たしたうえで `CLOUDFLARE_ACCOUNT_ID=b50fc9e60dea7830912d07e616822266 npm run access:grant -- feedback:read reader@example.com` のように指定する |
| Idea Boostに未登録という案内                                | 対象ユーザーが本番Googleログインを済ませたか                                                                                                                                                                                                                            |
| D1へのアクセス拒否                                          | `wrangler whoami`のアカウント、対象D1とtokenの権限                                                                                                                                                                                                                      |
| 付与済みでも画面が開けない                                  | 操作したメールと実際のログインアカウント、`access:list`の結果                                                                                                                                                                                                           |

## 機能ごとの運用とローカル検証

保存失敗・期限は[共有成果](shared-outcomes.md)、意見の期限・緊急削除は[意見の運用](feedback.md)を参照する。通常開発・検証ではOwnerの成果read / manage_accessが開発ログイン時に自動登録される。意見の権限は自動付与しない。検証環境の準備と確認は[ローカル検証](../development/local-verification.md)。

実装の正本は[権限定義](../../contracts/access.ts)と[運用CLI](../../scripts/access.mts)。
