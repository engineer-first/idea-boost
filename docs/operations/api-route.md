# `/api` を API の Worker が直接受ける経路

ブラウザからの `/api`（WebSocket を含む）を、画面を返すアプリの Worker を通さずに API の Worker（`idea-flow-api`）へ直接届けるための、Cloudflare 側の設定。
理由と代償は [ADR 0067](../adr/0067-browser-api-direct-to-api-worker.md)。経路を置く・確かめる・戻すときに読む。

## 結論

- 経路は `ideaboost.dev/api/*` → `idea-flow-api` の 1 本。Cloudflare のゾーンに 1 度だけ置く。本番には 2026-12-15 に置いた。
- `workers/wrangler.jsonc` には書かない。書くと、デプロイのたびにゾーンの経路を変える権限が要る。本番のデプロイ用のトークンはその権限を持たないので、API の Worker の更新だけが済んだ所でデプロイが止まる（2026-12-15 に起きた）。
- 経路が無くても動く。その間は、アプリの Worker がサービスバインディングで `/api` を API の Worker へ渡す。経路は速さのためだけにある。
- 専用環境（IP の許可リストを使う環境）には置かない（[入室・保存期間・接続元の設定](access-controls.md)）。

## 置く

ダッシュボードか API のどちらかで置く。デプロイ用のトークンには権限が無いので使わない。

- API で置くとき：`ideaboost` アカウントのゾーンに `Zone Read` と `Workers Routes Write` だけを持つ 10 分で切れるトークンを作り、`POST /zones/<zone_id>/workers/routes`（`{"pattern": "ideaboost.dev/api/*", "script": "idea-flow-api"}`）を送る。使い終えたらトークンを消す。2026-12-15 は AI がこの形で置いた。戻すときは同じトークンで `DELETE /zones/<zone_id>/workers/routes/<route_id>`。
- 人が置くとき：Cloudflare のダッシュボードで、ゾーンの経路を変えられる人が行う（1 分ほど）。

1. Workers & Pages を開き、`idea-flow-api` を選ぶ。
2. Settings → Domains & Routes → Add → Route を選ぶ。
3. ゾーンに `ideaboost.dev`、経路に `ideaboost.dev/api/*` を入れて、Add route を押す。

デプロイは要らない。置いた時点から、ブラウザからの `/api` は API の Worker に直接届く。`wrangler deploy` は、設定に経路を書いていなければ、置いてある経路を外さない。

## 確かめる

どちらの道でも同じ応答が返るので、応答の中身では見分けられない。WebSocket に切り替える要求の速さで見る。

```sh
# 200 が返ること（経路の有無にかかわらず）
curl -s -o /dev/null -w "%{http_code}\n" https://ideaboost.dev/api/health

# 切り替えの要求を 10 回。2 つの数字の差（接続の後から応答の頭まで）が、経路なしで 0.5〜1.0 秒。
# 経路ありは 0.2〜0.3 秒の見込み（API の Worker へ workers.dev で直接送って測った値）
for i in $(seq 10); do
  curl -s -o /dev/null --http1.1 \
    -H "Connection: Upgrade" -H "Upgrade: websocket" \
    -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: $(openssl rand -base64 16)" \
    -w "%{time_appconnect} %{time_starttransfer}\n" https://ideaboost.dev/api/health
done
```

置いた後は、ログイン・ルームを作る・ルームに入る（接続がつながる）を本番で 1 回ずつ確かめる。画面の移り変わりの数字は `npm run perf:flow`（[性能の測り方](../development/performance.md)）。

## 戻す

`/api` が返らない・ログインできない・ルームにつながらないときは、同じ画面（`idea-flow-api` の Settings → Domains & Routes）で経路を消す。消した時点で、アプリの Worker の転送に戻る。コードの変更もデプロイも要らない。
