# 退会とゲストの自動削除

本人がアカウントを削除したとき、と使われなくなったゲストを消すときに、何をどこから消すかをまとめる。
利用者向けの説明は `/privacy` と `/account/delete`（文言の正本は `features/auth/logic/account-deletion-copy.ts`）。

## 本人による退会

ログイン中の本人がヘッダーの名前のメニュー（どの画面でも「ログアウト」の下）の「アカウントを削除」を押し、確認のダイアログで削除する。
`/privacy` の説明の下のリンクからは、消えるもの・残るものを並べた `/account/delete` を開いて削除できる（説明を読んでから消したい人の入口として残す）。
どちらも同じ Server Action（`deleteAccount`）を呼び、削除できたらこの端末の Cookie を消して LP（`/`）へ戻す。
API は `DELETE /api/me/account`（本文 `{ expectedPrincipal }`）。処理は [workers/account-deletion.ts](../../workers/account-deletion.ts)。

| 順 | 対象 | すること |
| - | - | - |
| 1 | D1 `room_creation_control` | 本人のルーム作成が途中（`pending`）なら 409 で止める |
| 2 | RoomDO（参加状況の索引にあるルームと、`completed_room_viewers` のルーム） | 在籍を外す・見返しの権利と途中退出の保持を消す・本人の未共有メモと表示名を消す。共有付箋・票・決定は残す |
| 3 | AccountDO | 索引・操作の記録・予約をすべて消す |
| 4 | D1 | `users` を墓標にする（メール・名前・Google の識別子・表示名を NULL、`deleted_at` を入れる）。`user_permissions`・`completed_room_viewers` を消す |

- 途中で失敗したら 503 を返す。どの段も何度呼んでも同じ結果になり、4 の前ならセッションが使えるので本人が再試行できる。
- `users` の行は `rooms.host_id`・`room_creation_*` の外部キーが参照するため消さない。残るのは内部の ID と作成日時と `deleted_at` だけ。
- Cookie は署名だけで検証するため、api-worker はセッションの検証直後に `deleted_at` を確かめ、退会したユーザーのリクエストを 401 にする。ほかの端末に残った Cookie もここで止まる。
- 同じ Google アカウントで入り直すと、新しい ID の別のアカウントになる。退会したゲストの ID には戻れない。

## ゲストの自動削除

ゲストの Cookie は最後の発行から 7 日で切れ、ほかに戻る手段がない。`users.session_issued_at`（ゲストの登録・入室前の更新で進める）から 8 日を過ぎたゲストを、毎時の cron が 50 人ずつ退会と同じ形に消す（D1 と AccountDO）。
RoomDO は 24 時間の無接続で作業データを消すため触らない。完了ルームの見返しの権利に残る ID は、誰も使えない ID として成果の期限（環境の設定。既定は 180 日）で消える。

## 残るもの

- 共有付箋の本文・決定・票・ルーム名：作者の ID・名前を付けずに成果へ残り、成果の期限で消える。
- 意見：もともと投稿者を記録しないため、本人のものとして探せない。30 日で消える。
- 運営の閲覧記録（`operator_audit_log`）：運営者だった場合、操作時点のメールの写しが 365 日残る（[認証と閲覧権限](access.md)）。
- Workers Logs：リクエストのメタデータに内部 ID が残ることがある。7 日で消える。
