# 管理の口（admin.ideaboost.dev）

運営者だけが使う画面と API を、公開の ideaboost.dev と別のオリジン・別の Worker で出す（[ADR 0071](../adr/0071-admin-origin-behind-access.md)）。
権限の付け方は[本番の認証と閲覧権限](access.md)。

## 構成

| 物 | 置き場所 | 役割 |
| - | - | - |
| 管理の Worker `idea-flow-admin` | [wrangler.admin.jsonc](../../wrangler.admin.jsonc)、[入口](../../workers/admin-app-worker.ts) | admin.ideaboost.dev で管理の画面と API だけを返す。公開と同じ Next.js のビルド |
| 管理の口の範囲 | [admin-surface.ts](../../workers/lib/admin-surface.ts) | どの画面・API を管理の口とするかの正本 |
| 入口の確認 | [admin-gate.ts](../../workers/lib/admin-gate.ts) | Access の JWT を確かめ、メールを Google アカウントに引き当て、要求の中だけのセッションを作る。書き込みは同じオリジンから来たものだけ通す |
| api-worker の管理用の入口 `AdminApi` | [api-worker.ts](../../workers/api-worker.ts) | service binding の名前付きの入口。管理の API だけを通す |
| Access アプリ「Idea Boost Admin」 | Cloudflare の Zero Trust（ideaboost アカウント） | admin.ideaboost.dev の手前。ポリシーは「Cloudflare アカウントのメンバー」。ログインは Cloudflare だけ（この条件は Google のログインでは一致しない） |
| 管理の秘密 | `idea-flow-admin` の `SESSION_SECRET` と `idea-flow-api` の `ADMIN_SESSION_SECRET`（同じ値） | 管理のセッションの署名。公開の `SESSION_SECRET` とは別の値 |
| Access の AUD タグ | `idea-flow-admin` の `ACCESS_AUD`（secret） | 管理の Worker が JWT の宛先を確かめる。秘密ではないが、秘密の検査が鍵と見なすため設定に書かない。値は Zero Trust の Access controls > Applications >「Idea Boost Admin」> Additional settings |
| 公開で閉じる設定 | `idea-flow-app` と `idea-flow-api` の `ADMIN_ORIGIN`（secret、値は `https://admin.ideaboost.dev`） | ある Worker は、管理の画面と API（[isClosedOnPublic](../../workers/lib/admin-surface.ts)）を 404 で閉じる。設定に書くと手元の開発でも閉じるので、本番だけ secret で入れる |

運営者が入るには、次の 3 つが要る。

1. Cloudflare の ideaboost アカウントのメンバーで、Cloudflare のアカウントでログインすること（Access のポリシー）。
2. 同じメールで ideaboost.dev に一度 Google ログインし、D1 にアカウントがあること。
3. D1 の権限（[付与の手順](access.md#付与して確認する)）。

## 運営者を足す

Cloudflare アカウントのメンバーに招く。Access のポリシーに個人のメールを書き足さない。

## 管理の口を新しく作るとき

運営者だけが使う画面・API は、[admin-surface.ts](../../workers/lib/admin-surface.ts) に足して管理の Worker から出す。公開の Worker から管理の API を呼ぶ道は作らない。

## 確かめる

```sh
# Access のログインへ送られる（302、Location が *.cloudflareaccess.com）
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://admin.ideaboost.dev/admin
# 公開の側に管理の口は無い（どちらも 404）
curl -s -o /dev/null -w '%{http_code}\n' https://ideaboost.dev/admin
curl -s -o /dev/null -w '%{http_code}\n' https://ideaboost.dev/api/admin/context
# workers.dev の入口は無い（404）
curl -s -o /dev/null -w '%{http_code}\n' https://idea-flow-admin.prompt-tem.workers.dev/
```

ブラウザで <https://admin.ideaboost.dev/admin> を開き、Access のログインの後に管理の概要が出ることを確かめる。

## 秘密を入れ替える

2 つの Worker に同じ値を入れる。値を表示・保存しない。

```sh
S=$(openssl rand -base64 48 | tr -d '\n')
printf '%s' "$S" | npx wrangler secret put SESSION_SECRET --name idea-flow-admin
printf '%s' "$S" | npx wrangler secret put ADMIN_SESSION_SECRET --name idea-flow-api
unset S
```

片方だけ入れ替えると、管理の API が 401 を返す。どちらかが無いと 503 を返す（開かない側に倒れる）。

## 戻す

- 公開の側で再び管理の口を開く（管理の Worker が使えないとき）：`npx wrangler secret delete ADMIN_ORIGIN --name idea-flow-app` と `--name idea-flow-api`。
- 管理の口を止める：Cloudflare の Workers & Pages で `idea-flow-admin` の Domains から admin.ideaboost.dev を外す（Worker を消してもよい）。公開の Worker は変わらない。
- Access を外す：Zero Trust の Access controls > Applications で「Idea Boost Admin」を消す。管理の Worker は JWT を確かめられず 403 を返すので、Access を外しても管理の画面と API は開かない（ビルドした JS などの静的な資源は Worker を通らずに返る）。
- api-worker の `AdminApi` は、`ADMIN_SESSION_SECRET` を消すと 503 を返す（`npx wrangler secret delete ADMIN_SESSION_SECRET --name idea-flow-api`）。
