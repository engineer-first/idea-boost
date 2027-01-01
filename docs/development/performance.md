# 操作の重さを測る

ボードのパン・ズーム・付箋のドラッグが手の動きに遅れないかを、同じ手順で何度でも測るための手順。
2026-12-08、オーナーの「ボードを動かすと反映が少し遅れて重たく感じる」を受けて作った。
推測で直さず、直す前後の数字を PR に書く。CI の必須チェックにはしない（開発の速さを落とさないため）。
計測のスクリプトと使い方はこの文書にまとめる。足したり変えたりしたら、ここも直す。

| 知りたいこと | 使うもの |
| - | - |
| 画面から画面へ移る遅さとちらつき（ログイン・ルームを作る・スタート・ステップの切り替え） | [`npm run perf:flow`](#主な流れの計測npm-run-perfflow) |
| いま遅い所の順位と、直す案 | [遅い所とちらつきの順位表](performance-ranking.md) |
| 盤面の操作・部屋を開く速さ・ステップの切り替え・ペン | [`npm run perf:board`](#盤面の計測npm-run-perfboard) |
| どの部品・関数が重いか | [`perf:board` の内訳](#重い所を探す) |
| 部屋のデータの持ち方（SQL の回数） | [`npm run perf:room`](#部屋のデータの持ち方の計測npm-run-perfroom) |
| 公開ページの初回表示（LCP・JS の量） | [`npm run perf:load`](#初回表示の計測npm-run-perfload) |
| 検索の順位に効くスマホの点（Lighthouse） | [`npm run perf:lighthouse`](#スマホの点の計測npm-run-perflighthouse) |
| 付箋の移動が速い操作や同時の操作で崩れないか（壊れの確認） | `npm run probe:note-move`（[付箋の移動の信頼性](../loop/note-move-reliability.md)） |

## 主な流れの計測（`npm run perf:flow`）

LP → ログイン → ホーム → ルームを作る → 開始待ち → スタート → ステップの切り替え → 読み直しを、実ブラウザ（Playwright の Chromium）で
通し、場面ごとに次を記録する。2026-12-15、オーナーの「ルームを作る時が遅い。遅い所とちらつきを AI が自分で探せるのか」を受けて作った。
新しい依存は足していない（Playwright と Chrome DevTools Protocol だけで足りた）。

| 見るもの | 取り方 |
| - | - |
| 押してから使えるまで | ページが受け取った押下の時刻から、次の画面の操作できる要素が出る（WebSocket の最初の状態が届く）まで |
| 通信の内訳 | Server Action・RSC・`/api`・WebSocket ごとの、始まり・応答の頭・終わり。WebSocket は握手と最初の受信を分ける |
| 長いタスク・レイアウトのずれ | ページの中の `PerformanceObserver`（`longtask`・`layout-shift`）。ずれは動いた要素の名前つき |
| ちらつき | 画面の録画（`Page.startScreencast`）をコマに分け、前後のコマの差分から拾う（下の表） |

```sh
npm run dev:api & npm run dev                # 手元で測るときは先に起動しておく
npm run perf:flow                            # 手元（開発用ユーザーでログイン）
PERF_FLOW_BASE=https://ideaboost.dev PERF_FLOW_RUNS=6 PERF_FLOW_STATE=tmp/perf/flow/state-prod.json npm run perf:flow   # 本番
PERF_FLOW_BASE=https://<プレビューの URL> npm run perf:flow   # PR のプレビュー
PERF_FLOW_CPU=4 npm run perf:flow            # CPU を 4 倍遅くする
PERF_FLOW_VIEWPORT=390x844 npm run perf:flow # スマホ縦の幅
```

| 変数 | 既定 | 意味 |
| - | - | - |
| `PERF_FLOW_BASE` | `http://localhost:3000` | 測る先。`localhost` 以外では `utm_source=agent-check` を付け、ゲスト（名前は `agent-check`）で入る |
| `PERF_FLOW_RUNS` | `3` | ルームを作る回数。1 回目は前のルームが無い作成、2 回目以降は前の試し用ルームから移る作成 |
| `PERF_FLOW_STEPS` | `2` | 切り替えるステップの数 |
| `PERF_FLOW_CPU` | `1` | CPU を何倍遅くするか |
| `PERF_FLOW_VIEWPORT` | `1440x900` | 画面の大きさ |
| `PERF_FLOW_STATE` | なし | ログイン状態を置くファイル。本番ではこれを渡し、回すたびにゲストを増やさない（`tmp/perf/` は Git の対象外） |
| `PERF_FLOW_OUT` | `tmp/perf/flow` | 結果（`flow.json`）と、ちらつきの候補のコマ（JPEG）の置き場 |
| `PERF_FLOW_FRAMES` | なし | `all` で録ったコマを全部残す（Gemini の動画読みなどで目で確かめるとき） |

本番で測るときに作るのは、ゲスト 1 人と `agent-check perf` という名前の試し用ルームだけ（前の試し用ルームからは自動で抜ける）。
付箋は「試し書き 1」のような架空の文だけを書く。ほかの人のルームには入らない。

### ちらつきの拾い方

録画の 1 コマを 96×60 の明るさの格子に直し、前のコマと比べる。拾うのは候補で、残したコマ（`場面-回-時刻ms.jpg`）を見て確かめる。

| 表の列 | 意味 | 疑うこと |
| - | - | - |
| `最初の変化` | 押してから画面が最初に変わるまで | 100ms を超えると、押した手応えが無い |
| `落ち着く` | 押してから画面が最後に変わるまで | 「使えるまで」より大きく遅いと、使える状態の後に中身が入れ替わっている |
| `CLS/押下後` | レイアウトのずれの合計。左は押下から 500ms より後（CLS に数える分）、右は押下の直後 | 0.1 を超えると、文字やボタンの位置が飛んで見える |
| `白い画面` | 中身のある画面の間に、中身がほぼ消えた画面がはさまった時間 | 途中に別の配置の画面や空の画面がはさまっている |
| `入れ替わり 2回/3回以上` | 同じ場所が 250ms より間を空けて 2 回（3 回）以上変わった面積 | 骨組み → 中身（2 回）、骨組み → 中身 → 別の中身（3 回） |

- 続けて動くアニメーション（フェード・スピナー）は 1 回の変化に数える。タイマーの数字やカーソルの点滅のような小さい変化は、面積が 2% 未満なら知らせない。
- ステップの切り替えは、押してから 5 秒の予告の帯を除き、進んだ知らせ（WebSocket）が届いてからの時間を `step-switch` に出す。押してから帯が出るまでは `step-notice`。
- ヘッドレスの Chromium は端末内の音声認識に対応しておらず、盤面を開くとタブが落ちる。計測では `SpeechRecognition` を消して、対応していないブラウザと同じ見え方にしている。
- Server Action は名前が送られないので、関数の ID の頭 6 文字で出る。ルームを作るときは、押した順に「作成の受付（`issueRoomCreation`）→ 作成（`createRoom`）→ 入室の控えの結び付け（`bindRoomEntryContinuation`）→ 画面の移動（RSC）→ 入室の控えの確認（`consumeRoomEntry`）→ WebSocket」と並ぶ。手元では `npm run dev` のログに関数名が出る。

### サーバーの中の内訳を見る

ブラウザから見えるのは Server Action 1 回の時間まで。その中（Worker → AccountDO → RoomDO → D1）は、本番の実行記録を流しながら `perf:flow` を回して見る。

```sh
npx wrangler tail idea-flow-api --format json > tmp/perf/tail-api.jsonl &
npx wrangler tail idea-flow-app --format json > tmp/perf/tail-app.jsonl &
PERF_FLOW_BASE=https://ideaboost.dev PERF_FLOW_STATE=tmp/perf/flow/state-prod.json npm run perf:flow
```

1 行が 1 回の呼び出しで、`eventTimestamp`（始まった時刻）・`wallTime`（かかった時間）・`entrypoint`（`RoomDO`・`AccountDO`）・`event.rpcMethod`（呼んだメソッド）を持つ。
始まった時刻で並べると、呼び出しと呼び出しの間の空き（D1 の問い合わせや、新しい Durable Object ができるまでの待ち）が分かる。
記録にはほかの利用者の呼び出しも流れるので、ファイルは `tmp/perf/` に置いたままにし、自分の試し用ルームの時刻の範囲だけを読む。URL の ID は `REDACTED` に置き換わっている。
WebSocket の呼び出しは接続が切れたときに記録されるので、始まった時刻は当てにしない。握手の遅さは次の curl で見る。

```sh
# WebSocket の握手だけを測る（ログインしていないので 401 が返る。その速さを見る）
curl -s -o /dev/null --http1.1 -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" \
  -H "Sec-WebSocket-Key: $(openssl rand -base64 16)" -w "%{http_code} %{time_starttransfer}\n" \
  "https://ideaboost.dev/api/rooms/00000000-0000-4000-8000-000000000000/ws"
```

## 盤面の計測（`npm run perf:board`）

計測ストーリー（`features/room/containers/room-board-perf.stories.tsx`）だけを Storybook で本番ビルドし、
実ブラウザ（Playwright の Chromium）で開く。架空の付箋 N 枚を並べた本物の `RoomBoard` に、偽の接続から
スナップショットとほかの参加者の操作を流し、次の操作の間を測る。

| 場面 | 操作 |
| - | - |
| `pan-wheel` | トラックパッドの 2 本指スクロールと同じホイールでパン |
| `pan-drag` | 手のひらツールで背景をドラッグしてパン（1 本指のパンと同じ経路） |
| `zoom` | Ctrl + ホイール（トラックパッドのピンチと同じ）でズーム |
| `note-drag` | 本人の付箋を 1 枚掴んで動かす |
| `marquee` | 背景から囲んで、付箋をまとめて選ぶ |
| `group-drag` | 選んだ複数の付箋をまとめて動かす |
| `note-type` | 付箋に文を書く |
| `crowd-note-drag` | ほかの数人が同時に付箋を動かしている間に、本人も付箋を動かす |
| `crowd-note-type` | ほかの数人が同時に付箋を動かしている間に、本人が文を書く |
| `follow` | ほかの人の付箋とカーソルが、本当の位置からどれだけ遅れ、速さがどれだけ揺れるか（枚数によらない） |
| `fast-peer` | ほかの人がとても速く動かす（端から端まで・折り返し・急停止・離す）ときの遅れ・ずれ・飛び・行き過ぎ・カーソルとの距離。回線が揺れる・詰まる・相手の端末が重い場合も流す。数字の意味は `features/notes/logic/peer-motion.fixture.ts` |
| `peer-move-while-pan` | ほかの参加者が付箋を動かし続けている（約 30 回/秒）間に、本人がパンする |
| `peer-cursor-while-pan` | ほかの参加者がカーソルだけを動かしている（約 30 回/秒）間に、本人がパンする |
| `pen-draw` | フリーボードのペンで 1 本線を描く（`PERF_BOARD_PHASE=free` のときだけ） |
| `step-switch` | 次のステップへ進んだ通知を受け、画面が切り替わるまで（最後に測る） |
| `open`（自動） | ページを開き始めてから付箋が全部出るまでの時間と、その間の長いタスク |

使えない場面（手のひらツールの無い画面の `pan-drag` など）は飛ばす。

```sh
npm run perf:board                                   # 20・100・300 枚 × CPU 等倍・4 倍（約 15 分）
PERF_BOARD_COUNTS=300 PERF_BOARD_CPU=4 npm run perf:board   # 条件を絞る
PERF_BOARD_SCENARIOS=note-drag,zoom npm run perf:board      # 場面を絞る
PERF_BOARD_PHASE=1-4 npm run perf:board              # 投票のステップで測る（free はフリーボード）
PERF_BOARD_VIEWPORT=390x844 npm run perf:board       # スマホ縦の幅（タッチ・高密度の画面）で測る
PERF_BOARD_SKIP_BUILD=1 npm run perf:board           # ビルド済みの tmp/perf-storybook を使う
PERF_BOARD_OUT=tmp/perf/after.json npm run perf:board  # JSON を保存する
```

| 変数 | 既定 | 意味 |
| - | - | - |
| `PERF_BOARD_COUNTS` | `20,100,300` | 付箋の枚数 |
| `PERF_BOARD_CPU` | `1,4` | CPU を何倍遅くするか |
| `PERF_BOARD_SCENARIOS` | すべて | 測る場面（カンマ区切り） |
| `PERF_BOARD_PHASE` | `1-3` | ステップ（`フェーズ-ステップ`）か `free`。整理は `1-3`、投票は `1-4`、2軸評価は `3-3` |
| `PERF_BOARD_VIEWPORT` | `1440x900` | 画面の大きさ。幅 768 未満はタッチの端末として開き、`pan-drag` は背景を 1 本指でなぞる |
| `PERF_BOARD_DIR` | `tmp/perf-storybook` | 測るビルドの場所。直す前のビルドを取っておき、`PERF_BOARD_SKIP_BUILD=1` と一緒に使って交互に測る |
| `PERF_BOARD_SAMPLES` | なし | `1` で `fast-peer` のコマごとの位置も出す |
| `PERF_BOARD_SKIP_BUILD` | なし | `1` でビルドを省く。計測ストーリーやアプリのコードを変えたら省かない |
| `PERF_BOARD_OUT` | なし | 結果の JSON を書くファイル |
| `PERF_BOARD_NAMES` | なし | `1` で描き直した部品の内訳を名前で出す（コードを縮めずにビルドするので、ビルドし直す） |
| `PERF_BOARD_PROFILE` | なし | `1` で CPU を使った関数の上位と、`getBoundingClientRect` を呼んだ関数を出す（開く間も） |
| `PERF_BOARD_RENDERS` | `1` | `0` で描き直しの数を数える 2 回目を省く（時間だけを何度も比べるとき） |
| `PERF_BOARD_COMMITS` | なし | `1` で場面ごとに、React の反映 1 回ずつの `[時刻, 描き直した部品の数, 付箋カード]` を出す |

CPU 4 倍は Chrome DevTools の CPU 低速化と同じ（`Emulation.setCPUThrottlingRate`）。手元の Mac より遅い端末の目安にする。
数字は同じマシンで、変更前と変更後を続けて測って比べる。前後を比べるときは、変更前のコミットを
別の worktree に取り出し、計測ストーリーとスクリプトだけを写して同じコマンドで測る。

### 数字の読み方

| 項目 | 意味 |
| - | - |
| `frame p50/p95/max` | フレームの間隔。16.7ms なら 60fps。p95 が 33ms を超えると、操作中にカクつきが見える |
| `slow` | 33.4ms を超えたフレームの数 / 全フレーム数 |
| `longtask` | 50ms を超えて画面を止めた処理の回数（合計時間） |
| `input→frame` | 入力イベントから、画面の要素（位置・変形）が変わった後の最初のフレームまで。体感の遅れの目安 |
| `commits` | React が画面へ反映した回数 |
| `lagMs`・`lagP95` | `follow` の、本当の位置からの遅れ（中央値・95%） |
| `unevenness` | `follow` の、コマごとの速さのばらつき（標準偏差 ÷ 平均）。0 なら一定の速さに見え、1 に近いと止まっては進む |
| `renders` | React が描き直した部品の数（操作 1 回の合計）。描き直しを省いた枝は数えない（React DevTools と同じ見方） |

- 描き直しの数は、本番ビルドでも呼ばれる React の DevTools フックで数える。木をたどる分だけ重くなるので、
  時間を測る回とは別に、同じ操作をもう一度して数える。
- `input→frame` は、ブラウザがホイール・ポインターの移動を 1 フレームに 1 回へまとめて届けるため、
  手を加えなくても 1〜2 フレーム分（17〜33ms）は残る。
- ヘッドレスの Chromium で測るので、GPU の合成の重さ（影・ぼかし）は実機より軽く出る。合成を疑うときは、
  Chrome DevTools の Performance パネルで実機の記録も取る。
- 最初の操作で効果音の準備（`AudioContext` の作成）が 1 回だけ走る。ヘッドレスでは音の出力が擬似のため
  約 60〜90ms かかる（実際の Chrome では 2〜7ms）。計測の前に背景を 1 回触ってから測る。
- Storybook の印付け・寸法・枠の表示（highlight・measure・outline）は、ポインターが動くたびに要素の位置を
  測る。アプリの外の重さなので、計測用の Storybook（`scripts/perf/storybook/main.ts`）では切っている。
- 付箋の上を触ると付箋を掴むので、指でのパンは背景が見えている点から始める。

## 重い所を探す

1. 同じ条件で `perf:board` を測り、`renders`・`script`・`longtask` が大きい場面を選ぶ。
2. `PERF_BOARD_NAMES=1` で、描き直した部品の内訳を見る。`memo` で包んだ部品は、包みと中身で 2 回数える
   （付箋カード 300 枚が 1 回ずつ描き直すと `NoteCard 600`）。
3. 付箋カードの数が枚数の 2 倍を超えるときは、`PERF_BOARD_COMMITS=1 PERF_BOARD_NAMES=1` で、どの反映で
   付箋を描き直したかを見る。同じ操作の 2 回目の反映で付箋をもう一度描き直していたら、付箋の中で
   位置を測って状態を書き直していないかを疑う（2026-12-08、決定のステップへの切り替えがこれだった）。
4. `PERF_BOARD_PROFILE=1` で、CPU を使った関数（自分の時間）の上位を見る。`getBoundingClientRect` が上位なら、
   続けて出る「← 呼んだ関数」で、どこがレイアウトをやり直させているかが分かる。
5. 直したら、同じコマンドで前後を測って PR に書く。付箋の移動に関わる変更は `npm run probe:note-move` も回す。

盤面の根元（`room-board-view-root`）の CSS 変数を新しい値に書くと、付箋を含む中身全部のスタイルを
計算し直す。300 枚・CPU 4 倍で、書いた後に寸法を 1 回読むたびに約 33ms かかる（同じ値なら 0ms）。
部屋を開くとき、HUD の寸法を測る処理がこれを 4 回くり返す（約 136ms）。寸法を読む処理を足すときは、
根元の変数を書いた後に読まないようにする。

ルームの画面のうち、盤面の外（成果画面・PRD の同時編集など）はこの計測の対象外。
それらを調べるときは、その画面の Storybook のストーリーを本番ビルドで開き、Chrome DevTools の
Performance パネルか同じ要領の Playwright のスクリプトで測る。

## 部屋のデータの持ち方の計測（`npm run perf:room`）

`workers/room/room-load.perf.spec.ts` を workers のテストと同じ実行環境（workerd）で動かし、架空の付箋 20・100・300 枚の
RoomDO で、1 回の操作で流れる SQL の回数・読み書きした行数と、送るデータの大きさを表で出す。
通常の `npm run test:workers` と CI からは外している（`IDEA_BOOST_PERF=1` のときだけ動く）。

| 場面 | 操作 |
| - | - |
| `snapshot` | WebSocket をつないで最初に届く部屋の状態（部屋を開く） |
| `move-preview` | 付箋 1 枚・20 枚を動かしている間の 1 回（約 30 回/秒） |
| `move-commit` | 付箋 1 枚・20 枚を置いたとき |
| `cursor-update` | カーソルの移動 1 回 |

workerd の中では処理の途中に時計が進まないので、時間は測れない。代わりに SQL の回数で比べる。
付箋の枚数に比例して回数が増える場面は、付箋ごとに問い合わせている（N+1）しるし。

## 初回表示の計測（`npm run perf:load`）

公開ページ（ログイン不要のページ）を Playwright の Chromium で開き、LCP・FCP・読み込んだ JS の量（圧縮後）・
最初のクリックの反応（INP の目安）を、CPU 等倍と 4 倍遅くして取る。本番を測るときは `utm_source=agent-check` を付ける。
1 回目はキャッシュが温まっていないので、同じ条件を 2 回以上測って 2 回目以降を見る。

```sh
PERF_LOAD_URLS="https://ideaboost.dev/?utm_source=agent-check" npm run perf:load
PERF_LOAD_CPU=1,4,1,4 npm run perf:load   # 同じ条件を 2 回ずつ
```

ルームの画面はログインが要るので、ここでは測らない。ログイン後の画面の移り変わりは `perf:flow`、盤面の操作は `perf:board`、データの持ち方は `perf:room` で見る。

## スマホの点の計測（`npm run perf:lighthouse`）

検索の順位に効く Core Web Vitals の目安として、公開ページ 6 枚（LP の日英・解説の一覧・解説 3 枚）を
Lighthouse 12 のスマホ条件（`--form-factor=mobile`、通信と CPU を遅くした見積もり）で測り、
点・FCP・LCP・LCP の要素・全体の量・フォントの本数と量を表で出す。目標は LCP 2.5 s 以下・点 90 以上。
Lighthouse は回ごとに揺れる（同じページで LCP が 0.5 s ほど動く）ので、既定で 3 回測って中央値を出す。
PageSpeed Insights の API は鍵なしだと 429 になるため、手元の Chrome で測る。

```sh
npm run perf:lighthouse                                    # 本番（utm_source=agent-check 付き）を 3 回ずつ
PERF_LH_PATHS=/,/en PERF_LH_RUNS=5 npm run perf:lighthouse # ページと回数を絞る・増やす
PERF_LH_BASE=https://<プレビューの URL> npm run perf:lighthouse # PR のプレビューを測る
```

手元の `wrangler dev` はサーバーの応答が遅く、見積もりに足されて本番より大きく悪く出る。
直す前後の比較は本番か PR のプレビューで取る。

### 公開ページのフォント

本文の書体は、画面の文言に使う文字だけを入れた Noto Sans JP（`app/fonts/noto-sans-jp-site.woff2`、約 300 KB の 1 本）を先に、
そこに無い文字（付箋の本文など）は Google Fonts の Noto Sans JP（文字ごとに分かれたファイル）で描く。どちらも同じ版なので見た目は変わらない。
Google Fonts 側の `@font-face`（約 100 KB）は `app/full-noto-font.tsx` が別の chunk として読む。ログインしていない人（公開ページ・ログイン・招待）には load の後（公開ページで一度読み終えた人には JS が動きしだい）に読み、最初の表示を止める CSS に入れない。ログインした人には最初の CSS として読む。
公開ページを初めて開いた人には、読み込み（load）が終わってから Noto を使い始める（それまでは同じ大きさに合わせた代わりの書体）。
最初の表示の前にフォントを取りに行くと、Lighthouse のスマホ条件ではその分だけ LCP が延びるため。

文言を足して新しい漢字が増えても描き方は崩れないが、公開ページのフォントの本数（`perf:lighthouse` の表）が 2 本以上になったら作り直す。

```sh
npm run gen:site-font   # 要 uv（uvx で fonttools を動かす）。文言の文字を集めて作り直す
```
