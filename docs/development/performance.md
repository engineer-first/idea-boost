# 操作の重さを測る

ボードのパン・ズーム・付箋のドラッグが手の動きに遅れないかを、同じ手順で何度でも測るための手順。
2026-12-08、オーナーの「ボードを動かすと反映が少し遅れて重たく感じる」を受けて作った。
推測で直さず、直す前後の数字を PR に書く。CI の必須チェックにはしない（開発の速さを落とさないため）。

## 盤面の計測（`npm run perf:board`）

計測ストーリー（`features/room/containers/room-board-perf.stories.tsx`）だけを Storybook で本番ビルドし、
実ブラウザ（Playwright の Chromium）で開く。架空の付箋 N 枚を並べた本物の `RoomBoard` に、偽の接続から
スナップショットとほかの参加者の操作を流し、次の操作の間を測る。

| 場面                    | 操作                                                                        |
| ----------------------- | --------------------------------------------------------------------------- |
| `pan-wheel`             | トラックパッドの 2 本指スクロールと同じホイールでパン                       |
| `pan-drag`              | 手のひらツールで背景をドラッグしてパン（1 本指のパンと同じ経路）            |
| `zoom`                  | Ctrl + ホイール（トラックパッドのピンチと同じ）でズーム                     |
| `note-drag`             | 本人の付箋を 1 枚掴んで動かす                                               |
| `peer-move-while-pan`   | ほかの参加者が付箋を動かし続けている（約 30 回/秒）間に、本人がパンする     |
| `peer-cursor-while-pan` | ほかの参加者がカーソルだけを動かしている（約 30 回/秒）間に、本人がパンする |

```sh
npm run perf:board                                   # 20・100・300 枚 × CPU 等倍・4 倍（約 15 分）
PERF_BOARD_COUNTS=300 PERF_BOARD_CPU=4 npm run perf:board   # 条件を絞る
PERF_BOARD_SKIP_BUILD=1 npm run perf:board           # ビルド済みの tmp/perf-storybook を使う
PERF_BOARD_OUT=tmp/perf/after.json npm run perf:board  # JSON を保存する
```

CPU 4 倍は Chrome DevTools の CPU 低速化と同じ（`Emulation.setCPUThrottlingRate`）。手元の Mac より遅い端末の目安にする。
数字は同じマシンで、変更前と変更後を続けて測って比べる。前後を比べるときは、変更前のコミットを
別の worktree に取り出し、計測ストーリーとスクリプトだけを写して同じコマンドで測る。

### 数字の読み方

| 項目                | 意味                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| `frame p50/p95/max` | フレームの間隔。16.7ms なら 60fps。p95 が 33ms を超えると、操作中にカクつきが見える                      |
| `slow`              | 33.4ms を超えたフレームの数 / 全フレーム数                                                               |
| `longtask`          | 50ms を超えて画面を止めた処理の回数（合計時間）                                                          |
| `input→frame`       | 入力イベントから、画面の要素（位置・変形）が変わった後の最初のフレームまで。体感の遅れの目安             |
| `commits`           | React が画面へ反映した回数                                                                               |
| `renders`           | React が描き直した部品の数（操作 1 回の合計）。描き直しを省いた枝は数えない（React DevTools と同じ見方） |

- 描き直しの数は、本番ビルドでも呼ばれる React の DevTools フックで数える。木をたどる分だけ重くなるので、
  時間を測る回とは別に、同じ操作をもう一度して数える。
- `input→frame` は、ブラウザがホイール・ポインターの移動を 1 フレームに 1 回へまとめて届けるため、
  手を加えなくても 1〜2 フレーム分（17〜33ms）は残る。
- ヘッドレスの Chromium で測るので、GPU の合成の重さ（影・ぼかし）は実機より軽く出る。合成を疑うときは、
  Chrome DevTools の Performance パネルで実機の記録も取る。

## 部屋のデータの持ち方の計測（`npm run perf:room`）

`workers/room/room-load.perf.spec.ts` を workers のテストと同じ実行環境（workerd）で動かし、架空の付箋 20・100・300 枚の
RoomDO で、1 回の操作で流れる SQL の回数・読み書きした行数と、送るデータの大きさを表で出す。
通常の `npm run test:workers` と CI からは外している（`IDEA_BOOST_PERF=1` のときだけ動く）。

| 場面            | 操作                                                   |
| --------------- | ------------------------------------------------------ |
| `snapshot`      | WebSocket をつないで最初に届く部屋の状態（部屋を開く） |
| `move-preview`  | 付箋 1 枚・20 枚を動かしている間の 1 回（約 30 回/秒） |
| `move-commit`   | 付箋 1 枚・20 枚を置いたとき                           |
| `cursor-update` | カーソルの移動 1 回                                    |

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

ルームの画面はログインが要るので、ここでは測らない。ルームの重さは上の `perf:board` と `perf:room` で見る。
