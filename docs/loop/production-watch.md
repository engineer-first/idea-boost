# 本番の見張り

本番（ideaboost.dev）の失敗・遅さ・使われ方の異常を、人が見なくても見つけ、直し、直ったことを数字で確かめる。判断は [ADR 0077](../adr/0077-production-watch-without-new-service.md)、起きた Claude の手順は [prompts/watch.md](prompts/watch.md)。

1. **集める・比べる**（AI なし）：[prod-watch.mts](../../scripts/loop/prod-watch.mts) が本番を読み、同じ原因を 1 件に束ね、普段と違うものだけを残す
2. **直す**：残ったときだけ Claude が起き、Issue → 再現するテスト → 直し → マージまで進める
3. **確かめる**（AI なし）：本番に出て 24 時間以上たったら、同じコマンドが前後の数を比べ、減っていなければ Issue を開き直す

## 今の状態を見る

```sh
node --no-warnings scripts/loop/prod-watch.mts status              # 直近 24 時間
node --no-warnings scripts/loop/prod-watch.mts status --hours 168  # 直近 7 日（最大）
node --no-warnings scripts/loop/prod-watch.mts show <id>           # 問題の中身と、Issue に入れる印
node --no-warnings scripts/loop/prod-watch.mts check               # 起こすかの判定だけ。書き込まない
```

20〜40 秒で出る（記録を読む量の上限に当たらないよう、1 本ずつ読む）。`--json` を付けると JSON になる。本番には問い合わせず、Cloudflare と PostHog の記録だけを読む。

| 見る先 | 分かること |
| - | - |
| Workers Logs（保持 7 日） | 例外、警告、途中で止まった実行、5xx、構造化した記録（`event` のある行）、道ごとの p95 |
| 同（`event = client_error`） | ブラウザで起きた例外（下の節） |
| Workers AI の使用量 | 今日の量と、本番のモデルの失敗 |
| PostHog | 操作の失敗（`result = failed`）、閲覧の急な減り |

見ていないもの：4xx（ほとんどが脆弱性を探す機械の要求）、`/api/mcp` と WebSocket の長さ（待つ作り）、ルームの中の体感の遅さ、誰も使っていない画面の不具合（巡回が見る）。道に ID を含むものの p95 は、ID ごとの値を回数で重み付けした近似。

## 起こす条件

- **普段と違う**：直近 24 時間を、その前の 6 日と比べる。新しく出た失敗が 2 回以上（警告・構造化した記録・ブラウザの例外は 5 回以上）、10 回以上かつ普段の 3 倍以上、p95 が 1.5 倍かつ 500ms 以上悪化（要求 20 回以上）のどれか。影響の大きい順に 3 件まで渡す
- **ブラウザの例外**：知らせは誰でも送れるので、ほかに普段と違うものが無いときに 1 件だけ、24 時間に 1 回まで渡す。改善の候補にはしない
- **無い日**：直近 7 日の上位を 1 つだけ渡して良くする。成果の無い回が続くと、間隔を 1・2・4・7 日と空ける
- **起こさない**：`loop:stop` がある。24 時間に 3 回起こした。その問題の Issue が開いている・直した結果を待っている・`not planned` で閉じて 30 日以内。同じ問題で 2 回起こした（14 日間）
- **読めない**：本番を読めないときは「何もない」と言わず exit 3（PostHog など一部だけ読めないときも同じ。読めた先に普段と違うものがあれば、それは渡す）。20 時間以上続いたら、見張りを直すために起こす

## 記録

| 場所 | 形 |
| - | - |
| 問題の Issue（`loop:watch`） | 本文の印 `<!-- watch: <id> <種類> before=<直す前の値> -->`。同じ問題かどうかと、前後の比較に使う |
| 同じ Issue のコメント | `watch-verify: fixed / not-fixed / unmeasured` と前後の数 |
| [loop: watch log](https://github.com/engineer-first/idea-boost/issues/2635) | `watch-wake:`（起こした理由と、問題の id・種類・回数。ログから来た文は公開の場所に書かない）、`watch-error:` / `watch-ok`（読めなくなった・戻った）、`watch-result: improved / none`（Claude が最後に書く） |

確かめは、回数なら半分以下、遅さなら 2 割減で `fixed`。減っていなければ `loop:ready` で開き直し、2 回目は `blocked` も付けて replan に回す。記録に欠けがある間は判定しない。まれな問題は、直していなければ 3 回は出るはずの時間まで待つ。

## ブラウザの例外

画面で捕まえられなかった例外とエラー画面への切り替わりを、自分たちの API（`/api/client-errors`）へ送り、Workers Logs に 1 行残す。

- 送るのは、例外の種類（決めた一覧から選ぶ）、画面の道の先頭（決めた一覧から選ぶ）、自分たちの JS の中の位置（3 つまで）だけ。**例外の文は送らない**（付箋の本文や名前が入りうる）。利用者・ルームの値も残さない
- 位置は縮めた後の JS を指す。`https://ideaboost.dev/_next/static/chunks/<ファイル>` を読み、その行:列の前後の文字列で元のコードを探す
- 量：1 つの画面から 5 件まで、接続元ごとに 1 分 20 件まで。1 件で増えるログは要求の行と合わせて 2 行。今の全体は 7 日で約 2 万行で、Workers Logs に含まれる月 2,000 万行に対して 0.5% ほど

ログを足すときは、`console.warn({ event: "<名前>", operation, status, kind, reason, code })` の形にする。これらの項目の、英数字の短い値だけが集計に出る。本文・名前・ID は入れない。

## 予約（Orca automation）

`ib watch`・毎時 :20・Opus。ほかの設定は[automation の登録](reference.md#orca-automation-の登録)と同じ。確認コマンドは次のとおり（exit 0 のときだけ起こす）。**確認の制限時間（`--precheck-timeout`）は 180 秒にする。** 既定の 60 秒では、時間切れが「起こさない」と扱われる。

```sh
d=$(mktemp -d) && git fetch -q origin develop && for f in prod-watch.mts loop-secret.sh; do git show "origin/develop:scripts/loop/$f" > "$d/$f" || exit 3; done && node --no-warnings "$d/prod-watch.mts" check --write; rc=$?; rm -rf "$d"; exit $rc
```
