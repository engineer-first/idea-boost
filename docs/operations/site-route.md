# ideaboost.dev の入口の経路

公開ページを、画面を描くアプリの Worker（`idea-flow-app`）を起こさずに返すための入口の Worker（`idea-flow-site`）と、Cloudflare 側の経路。
理由と代償は [ADR 0073](../adr/0073-prerendered-public-pages-from-small-worker.md)。経路を置く・確かめる・戻すときに読む。

## 結論

- 経路は `ideaboost.dev/*` → `idea-flow-site` の 1 本。`/api` は、より細かい経路（[`/api` の経路](api-route.md)）が先に受ける。
- `wrangler.site.jsonc` には書かない（デプロイ用のトークンはゾーンの経路を変えられない）。
- Worker と描いた HTML は、公開の便（`npm run deploy:app`）でアプリの Worker の後に入れ替わる。
- 経路が無くても動く。その間はアプリの Worker がカスタムドメインで直接受ける。
- 専用環境（IP の許可リストを使う環境）には置かない（[入室・保存期間・接続元の設定](access-controls.md)）。

## 置く

1. 公開の便で `idea-flow-site` とアプリの Worker が同じ版になっていることを確かめる。
2. ダッシュボードの `idea-flow-site` → Settings → Domains & Routes → Add → Route に、ゾーン `ideaboost.dev`・経路 `ideaboost.dev/*` を入れる。API なら `POST /zones/<zone_id>/workers/routes` に `{"pattern": "ideaboost.dev/*", "script": "idea-flow-site"}` を送る（要る権限は `/api` の経路と同じ）。

## 確かめる

```sh
# PRERENDERED が返ること（経路が無いと HIT・MISS・何も無し）
curl -sI "https://ideaboost.dev/guides" | grep -i x-ideaboost-cache
# アプリの Worker・API に届くこと（どちらも 200）
curl -s -o /dev/null -w "%{http_code}\n" https://ideaboost.dev/login
curl -s -o /dev/null -w "%{http_code}\n" https://ideaboost.dev/api/health
```

置いた後は、トップ → ログイン → ホーム → ルームを作るを 1 回通す。

## 戻す

公開ページや画面が開けないときは、同じ画面で `ideaboost.dev/*` の経路を消す。消した時点で、アプリの Worker が直接受ける形に戻る。コードの変更もデプロイも要らない。

Worker の版を戻すとき（[緊急の戻し方](release.md#緊急cloudflareのworkerの版を戻す)）と、入口の Worker を無くす変更を出すときは、先に経路を消す。経路が残ると、入口の Worker が前に描いた公開ページを返し続ける。
