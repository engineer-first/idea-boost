---
id: "0071"
date: "2026-12-17"
---

# ADR 0071: 管理の画面と API は、公開とは別のオリジン・別の Worker に置き、手前に Cloudflare Access を置く

## Context

運営者だけが使う画面と API が、利用者と同じ ideaboost.dev に載っている。

| 種類 | 道 | できること |
| - | - | - |
| 画面 | `/admin`・`/admin/access`・`/admin/audit`・`/admin/deletions`・`/shared-outcomes`・`/feedback` | 管理の概要、閲覧者の付与と取消、閲覧記録、削除の記録 |
| API | `/api/admin/*`・`/api/shared-outcomes/*`・`GET /api/feedback` | 全ルームの成果と進行記録の閲覧と書き出し、意見の閲覧、閲覧権限の付与と取消、ルームのデータの即時削除 |

- 画面はアプリの Worker、API は api-worker が受ける。ブラウザからの `/api` は api-worker が直接受ける（[ADR 0067](0067-browser-api-direct-to-api-worker.md)）。
- 守りはアプリ自前の 2 段だけ。利用者と同じ Google ログインのセッション（Cookie を `SESSION_SECRET` で署名）と、D1 の `user_permissions`。
- 同じオリジンなので、公開の画面のどこかでスクリプトを動かされると、運営者のブラウザの Cookie で管理の API を呼べる。利用者の書いた文章や貼った画面（[ADR 0066](0066-render-pasted-screen-html-in-sandbox.md)）を表示する画面が同じオリジンにある。
- `SESSION_SECRET` が漏れると、運営者のセッションも作れる。
- Cloudflare のアカウントには Zero Trust の組織（無料）と Google のログインが設定済みで、ほかのアプリで Access を使っている。

## Decision

管理の画面と API を、別のオリジン（admin.ideaboost.dev）の別の Worker に移し、手前に Cloudflare Access を置く。

- 管理の Worker は、公開と同じ Next.js のビルドを別の設定で出す。管理の画面と、その画面が呼ぶ API だけを返し、ほかの画面は公開の側へ送り返す。画面を 2 つのアプリに分けて作り直すことはしない。
- 管理の Worker は、Access の JWT を自分でも確かめる。Access の設定を外しても、確かめられない要求は通さない。workers.dev とプレビューの入口は開けない。
- 本人は Access の認証したメールで、D1 の Google アカウントに引き当てる。管理の Worker だけの秘密でその要求の中だけのセッションを作り、ブラウザへは渡さない。権限は今までどおり D1 で確かめる。
- 管理の API は、api-worker の名前付きの入口（service binding の entrypoint）から呼ぶ。インターネットからは届かず、管理の秘密で署名したセッションだけを認める。公開のセッションは管理の入口で通らず、管理のセッションは公開の入口で通らない。
- 公開の Worker から管理の API を呼ぶ道は作らない。データは管理の Worker も D1 を直接 binding して読む。ルームの中身（RoomDO）は api-worker の入口を通す。
- 公開の Worker（ideaboost.dev）は、管理の画面と API を存在しない道（404）として閉じる。運営者の Cookie でも開かない。管理のオリジンを持たない環境（専用環境）は、今までどおり公開の Worker が管理の口も受ける。
- Access のログインは Cloudflare のアカウントだけにする。「アカウントのメンバー」という条件は Cloudflare のログインでしか一致せず、同じメールでも Google のログインは拒否されたため。

公開の画面から運営者の権限に届く道を無くし、管理の口の手前にアプリの外の認証を 1 段足すため。Access の利用は無料の範囲に収まる。

### 本ADRで決定しないこと

- Access のポリシー（誰を通すか）と、設定・確かめ方・戻し方は[管理の口の運用](../operations/admin-origin.md)に置く。
- 専用環境（[企業ごとの専用環境](../operations/dedicated-environment.md)）で管理の口を分けるかは決めない。専用環境は今の同じオリジンの管理画面のまま。
- 管理の画面の見た目を公開から切り離す（CSS を分ける）ことは決めない。

## Consequences

- 良い影響：公開の画面の不具合や、公開の Cookie の盗難では、管理の操作に届かない。ideaboost.dev には管理の口が無い。管理の口に入るには、Access（Cloudflare アカウントのメンバー）と D1 の権限の両方が要る。
- 良い影響：管理の Worker だけを出し直したり止めたりしても、公開は止まらない。
- 悪い影響：Worker が 1 つ増える。デプロイは同じビルドを 2 回出す（`deploy:app` の後に `deploy:admin`）。管理の Worker の公開が失敗すると、公開の Worker はもう出た後でもデプロイの job は失敗になる。
- 悪い影響：運営者は、Access の Cloudflare のログインと、ideaboost.dev での Google ログイン（D1 にアカウントを作るため）の両方を一度は済ませる必要がある。Cloudflare アカウントのメールと Google アカウントのメールが違うと入れない。
- 悪い影響：公開の Worker で管理の口を閉じるかは、本番だけに置く設定（管理のオリジン）で決まる。設定が消えると、公開の Worker が管理の口を再び受ける（守りはアプリ自前の 2 段に戻る）。
- 悪い影響：Access の組織・アプリ・ポリシーと、管理の秘密（2 つの Worker に同じ値）は、リポジトリの外にある。
- 中立の影響：管理の画面は公開と同じビルドなので、公開の Worker の中にも管理の画面のコードは残る。公開で閉じるのは道（ルーティング）で、コードではない。
- 受け入れるリスク：Access のポリシーを広げすぎると、管理の口の守りは D1 の権限だけに戻る。
- 見直す条件：運営者が Cloudflare アカウントのメンバーでなくなる運用になったとき。Cloudflare 以外のログインで入る必要が出たとき。管理の画面を公開と別のアプリとして作り直すとき。専用環境でも管理の口を分けるとき。

判断の出どころ：2026-12-17 にオーナーは、公開と管理を別オリジン・別 Worker にして Access を置く構成を Idea Boost に当てはめるかの判断と実施を AI に任せた（「判断してやっといて」）。分けるという判断と、この構成は AI の提案。

## Alternatives Considered

- 管理の Worker の中で api-worker の管理の処理を直接動かし、RoomDO を別の Worker から binding する：Cloudflare の文書で、別の Worker のクラスへ binding できることは確かめたが、その stub で RPC を呼べるかは確かめられなかった。api-worker の名前付きの入口なら、今の処理をそのまま使える。
- 管理の画面を公開と別のアプリとして作る：画面と部品（約 4,700 行）を作り直すことになり、移す段で本番を動かし続ける小さな段に分けられない。

## Related ADRs

- [ADR 0001](0001-cloudflare-room-authority.md)：2 つの Worker の役割分担。管理の Worker を足すが、D1・RoomDO の入口が api-worker であることは変えない。
- [ADR 0067](0067-browser-api-direct-to-api-worker.md)：ブラウザからの `/api` を api-worker が直接受ける経路。管理の API はこの経路から外す。

## References

- [Cloudflare：Workers の前に Access を置く（`ctx.access` と制限）](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)（確認日：2026-12-17）。静的資源を持つ Worker には `ctx.access` が渡らないため、JWT を自分で確かめる。
- [Cloudflare：Access の JWT を確かめる](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)（確認日：2026-12-17）。`Cf-Access-Jwt-Assertion` を、組織の公開鍵・発行元・AUD で確かめる。
- [Cloudflare：Wrangler の設定（Durable Objects の `script_name`、service binding の `entrypoint`）](https://developers.cloudflare.com/workers/wrangler/configuration/)（確認日：2026-12-17）。
- 照合した実装（確認日：2026-12-17）：[api-worker の管理の道](../../workers/api-worker.ts)、[管理の口の範囲](../../workers/lib/admin-surface.ts)、[管理の Worker の入口](../../workers/lib/admin-gate.ts)、[管理の Worker の設定](../../wrangler.admin.jsonc)。
- [Cloudflare：Cloudflare をログイン方法に使う（「アカウントのメンバー」の条件）](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/cloudflare/)（確認日：2026-12-18）。この条件は Cloudflare のログインを前提に説明されている。Access のログイン記録（2026-12-18）で、同じメールが Google のログインでは拒否、Cloudflare のログインでは許可されたことを確かめた。
- 実装の PR：[#2288](https://github.com/engineer-first/idea-boost/pull/2288)（管理の Worker）、#2289 を閉じる PR（公開で閉じる）。
