# データの置き場所（配置ヒント）

ルームと利用者のデータを、日本に近い Cloudflare のデータセンターへ置くための設定と、その限界をまとめる。
企業から「データはどこにあるか」と聞かれたときと、専用環境を作るときに読む。

## 結論

- **日本国内に限る保証はない。** Cloudflare の配置ヒントは「希望」で、ヒントの場所から遅延が小さいデータセンターが選ばれる。
  Durable Objects の jurisdiction（保証つきの地域指定）は `eu`・`us`・`fedramp` だけで、日本はない（2026-11 時点）。
- 新しく作る RoomDO・AccountDO には `apac-ne`（アジア太平洋の北東）のヒントを渡している。
- D1 は作成時にしか場所を選べない。今の本番 D1（`idea-flow-lobby`）はヒントなしで作ったので、場所は作成時のアクセス元の近く（推測）。
  新しい環境では作るときに `--location apac` を付ける。

## Durable Objects（RoomDO・AccountDO）

- 取得は [workers/lib/durable-object-location.ts](../../workers/lib/durable-object-location.ts) の `namedDurableObject()` だけで行い、
  `get(id, { locationHint: "apac-ne" })` を渡す。直接 `ROOM_DO.get()`・`ACCOUNT_DO.get()` を書くと
  ast-grep（[durable-object-location-hint.yml](../../rules/ast-grep/durable-object-location-hint.yml)）が止める。
- ヒントが効くのは、その DO への最初の `get()` だけ。作られた DO は場所を変えない。
  ヒントを入れる前に作られたルーム・アカウントの DO は、元の場所のまま。
- `apac-ne` は `apac` の中の狭い地域で、利用者が日本・韓国などに集まるときに選ぶ値（Cloudflare のドキュメント）。
  広く `apac` にしないのは、東南アジアの拠点に作られて日本からの遅延が増えるのを避けるため。

## D1

D1 のヒントは作成時だけ指定でき、後から変えられない。`apac-ne` は D1 では使えず、`apac` を使う。

```sh
npx wrangler d1 create <データベース名> --location apac
```

[専用環境の手順](dedicated-environment.md)の D1 を作る行に `--location apac` を付けている。
付け忘れた場合は、データを入れる前に作り直す。

## 参照

- Cloudflare: [Durable Objects — Data location](https://developers.cloudflare.com/durable-objects/reference/data-location/)
- Cloudflare: [D1 — Data location](https://developers.cloudflare.com/d1/configuration/data-location/)
