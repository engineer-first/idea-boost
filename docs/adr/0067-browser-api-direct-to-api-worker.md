---
id: "0067"
date: "2026-12-15"
---

# ADR 0067: ブラウザからの /api は、アプリの Worker を通さず api-worker へ直接届ける

## Context

本番は、画面を返すアプリの Worker（Next.js を含む）と、D1・RoomDO への入口の api-worker の 2 つで動く（[ADR 0001](0001-cloudflare-room-authority.md)）。
ブラウザからの `/api`（WebSocket を含む）は、同じホストのアプリの Worker が受け、IP の許可を確かめてから、サービスバインディングで api-worker へそのまま渡していた。

2026-12-15 に画面の移り変わりを測ると、ルームを開くたびに張る WebSocket の握手に 0.5〜1.0 秒かかっていた（普通の `/api` は 0.03〜0.09 秒）。
WebSocket に切り替える要求（`Upgrade: websocket`）を、同じ中身を返す `/api/health` へ送り、接続の後から応答の頭までを測った。

| 届け先 | 普通の要求（15 回） | 切り替えの要求（25 回） |
| - | - | - |
| api-worker へ直接（workers.dev） | 中央値 53ms | 中央値 228ms・9 割が 311ms 以内 |
| アプリの Worker 経由（workers.dev） | 中央値 55ms | 中央値 601ms・9 割が 924ms 以内 |
| アプリの Worker 経由（本番のドメイン） | 中央値 28ms | 中央値 554ms・9 割が 924ms 以内 |

- 切り替えの要求は、25 回のうち 2〜4 回だけ 30ms 前後で返り、残りは遅い。温まった実行環境に当たらず、Worker を起こす所から始まる回がほとんどだと読める。なぜこの種類の要求だけ当たらないかは、Cloudflare の中の動きで、確かめられていない。
- 起こす重さは Worker の大きさで違う。デプロイの記録では、アプリの Worker は 14,257 KiB（gzip 3,079 KiB）、api-worker は 2,385 KiB（gzip 478 KiB）。
- アプリの Worker が `/api` にしていたのは、IP の許可の確認と転送だけ。api-worker も、インターネットから届いた要求には同じ確認をしている。

## Decision

ブラウザからの `/api` は、ゾーンの経路で api-worker に直接受けさせる。同じホストのカスタムドメイン（アプリの Worker）より先に経路の Worker が動く、という Cloudflare の決まりを使う。

- ホストは変えない。Cookie・同一オリジンの前提・ブラウザが呼ぶ URL はそのまま。
- Next.js のサーバー側から api-worker を呼ぶ道（サービスバインディング）は変えない。
- アプリの Worker の `/api` の転送は残す。経路の無い入口（workers.dev、手元の確認、経路を外して戻すとき）で同じ動きを保つため。
- `/api` に効かせる入口の確認（IP の許可、セッションの秘密の有無など）は、api-worker の中に置く。アプリの Worker にだけ足しても、ブラウザからの要求には効かない。

大きい Worker を起こさずに済ませる、という理由で選んだ。握手のたびに 0.3 秒あまり縮む見込みで、ルームを作る・スタート・読み直し・つなぎ直しの全部に効く。

### 本ADRで決定しないこと

- api-worker そのものを起こす重さ（直接でも中央値 0.2 秒）を縮めること、画面をまたいで同じ接続を使い続けることは決めない。[順位表](../development/performance-ranking.md)の順に、測ってから別の変更で扱う。
- 経路の書き方・専用環境での替え方は、[API の設定](../../workers/wrangler.jsonc)と[専用環境の手順](../operations/dedicated-environment.md)に置く。

## Consequences

- 良い影響：WebSocket の握手と、ブラウザが直接呼ぶ `/api` が、アプリの Worker の起動を待たない。アプリの Worker が落ちても `/api` は返る。
- 悪い影響：同じホストに入口が 2 つになる。`/api` の前で何かをしたいとき、置き場を間違えると片方の道にしか効かない。経路を間違えると `/api` の全部が止まるので、デプロイの後の疎通の確認で見る。専用環境は、経路をその環境のドメインに替え忘れると、アプリの Worker 経由のまま（遅いだけで、動きは同じ）になる。
- 中立の影響：`/.well-known/oauth-*` は今までどおりアプリの Worker が受けて渡す。プレビュー（画面と API を 1 つの Worker にまとめた構成）は変わらない。
- 受け入れるリスク：縮む幅は本番に出してから測る。上の表は、届け先だけを替えた比較で、経路を足した後の本番の数字ではない。
- 見直す条件：切り替えの要求が温まった実行環境に当たるようになり差が消えたとき、`/api` の前にアプリの側でしかできない処理が要るようになったとき。

判断の出どころ：2026-12-07 にオーナーは「操作の重さを AI が自律的に改善し続ける。技術・設計を替えてよい」と決めた。この経路にするという選択は、上の計測にもとづく AI の提案。

## Alternatives Considered

- アプリの Worker の中で Next.js を必要なときだけ読む：デプロイの記録では、アプリの Worker の起動時の処理は 41ms で、api-worker（56ms）と変わらない。遅さは読み込む bundle の大きさの側にあると読め、1 つの bundle のまま読む順番を変えても縮む根拠が無い。
- API を別のホスト名に分ける：Cookie がホスト限定で、ブラウザの呼び出しが別オリジンになる。認証と CORS の作り直しになる。

## Related ADRs

- [ADR 0001](0001-cloudflare-room-authority.md)：2 つの Worker の役割分担。変えない。
- [ADR 0012](0012-pr-preview-full-stack.md)：プレビューの構成。変えない。

## References

- [Cloudflare：カスタムドメインと経路の関係](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#interaction-with-routes)（確認日：2026-12-15）。「カスタムドメインの Worker は origin として扱われ、経路の Worker はその前で動く」。
- [デプロイの記録（Worker の大きさと起動時の処理の時間）](https://github.com/engineer-first/idea-boost/actions/runs/49412793066)（確認日：2026-12-15）。
- [照合した実装](../../workers/app-worker.ts)、[IP の許可の確認](../../workers/lib/ip-allowlist.ts)（確認日：2026-12-15）。
- [計測の手順（`perf:flow` と握手の確かめ方）](../development/performance.md)、[計測の PR #2208](https://github.com/engineer-first/idea-boost/pull/2208)。
