---
name: verify
description: このリポジトリの変更をローカルで起動して実際に動かして検証する手順。dev サーバー起動、ログイン、ルーム作成、付箋操作の検証レシピ。
---

# 検証手順

変えた機能の行き方と、先に回す近いテストは[機能の地図](features.md)で引く。

## 前提

- `.env.local` が必要。`.env.example` をコピーすればそのまま動く
  （`SESSION_SECRET` は workers/wrangler.jsonc の vars と一致していること、
  `NEXT_PUBLIC_ENABLE_DEV_AUTH=true` を忘れない）。
- 初回のみ `npm run db:migrate`（ローカル D1 に migration を適用）。
- 開発用ユーザーはログイン時に自動作成される（`owner@example.test` / password）。

## 起動と導線

1. `npm run dev:api`（バックグラウンド、ログをファイルへ）— api-worker (localhost:8787)。
2. `npm run dev`（バックグラウンド、ログをファイルへ）。**ポート注意**: 別 worktree の dev サーバーが 3000 を掴んでいると起動を拒否する（Next 16 の dev ロック）。ログの `Local:` を必ず確認。
3. `/login` → 「開発用ユーザーでログイン」→ `/` → 「ルームを作成」→ `/rooms/{id}`。
4. マイ付箋の「付箋を書く」に本文を入力し、Enterで付箋を作成。

ブラウザ操作は agent-browser CLI で行う（使い方は `agent-browser skills get core`）。
agent-browser の `click` / `keyboard type` は付箋の追加・入力にそのまま届くので、下記の合成イベントは不要。

## ブラウザのプロファイル（必ず守る）

Orca 内蔵ブラウザの Default プロファイルは、オーナーがほかのサイトにログインしているブラウザそのもの。`--profile` なしで開いたタブは、Browser 設定や `orca repo set --browser-profile` しだいで Default になる。
Default で `cookies clear` を流すと全サイトのログインが消え、`storage local clear`・`storage session clear` を流すと開いているサイトのログインが消える（2026-11-29・30 にループがこれで connpass などのログインを消した）。

- Orca 内蔵ブラウザで IdeaBoost を試すときは、周回ごとに使い捨てのプロファイルを `--scope isolated` で作り、そのタブだけを操作する。3人で歩く旅は3人それぞれに1つ作る。`--scope imported` は既存のログインを持ち込むので使わない。

  ```sh
  orca tab profile list --json                                                       # 自分のループ名の ib-verify-<ループ名>-* で前の周回が残したものだけを消す（ほかのループが使用中のものは消さない）
  orca tab profile create --label ib-verify-<ループ名>-<日時>-<人> --scope isolated --json   # result.profile.id を控える
  orca tab create --profile <id> --url http://localhost:<port>/login --json          # result.browserPageId を控え、以後は --page で操作
  orca tab close --page <page id> --json                                             # 終わったらタブを閉じ
  orca tab profile delete --profile <id> --json                                      # プロファイルも消す
  ```

- Cookie・ストレージを触るコマンド（`orca exec --command "cookies clear"`・`orca storage ... clear`・`orca cookie delete`・`orca eval` での `localStorage.clear()` や `document.cookie` の書き換え）は、必ず `--page <page id>` を付け、先に `orca tab profile show --page <page id> --json` で使い捨てのプロファイルだと確かめてから使う。`--page` なしだとオーナーの Default のタブに向くことがある。

- Default プロファイルのタブでは、どの方法でも Cookie・ストレージを消さない。

- 状態を消したいときは、まず新しい使い捨てのプロファイルに作り直す。消すなら自分のサイト（`localhost`・`ideaboost.dev`）の Cookie だけを名前で消す（例：`orca cookie delete --name idea_boost_session --url http://localhost:<port> --page <page id>`）。

- タブのプロファイルを切り替える `orca tab profile set`・`use-default`・`clone` と、オーナーの設定を変える `orca repo set --browser-profile` は使わない。

- agent-browser CLI は、自分で立てた専用のブラウザ（Chrome for Testing）でだけ使う。`--auto-connect` や CDP で普段使いの Chrome や既存のブラウザにつながない。

## 検証の観測点

- api-worker への到達は `dev:api` のログに出る（`POST /api/rooms 200` など）。
- リアルタイム同期の対向クライアントは、ページ内から2本目の WebSocket を張って観測できる:
  `new WebSocket("ws://localhost:8787/api/rooms/<id>/ws")`（Cookie は自動で流れる）。
  受信メッセージは `contracts/room-protocol.ts` の ServerMessage。
- 付箋の状態は data 属性で観測できる: `[data-testid="note-card"]` の `data-selected` / `data-editing`。
- 選択・ドラッグ・キー操作のサーフェスはカード内の `button[aria-label="付箋"]`（編集中はアンマウントされる）。
- 認可の否定系（非メンバー 404 等）は curl で直接確認できる:
  `curl -H "Cookie: idea_boost_session=<token>" http://localhost:8787/api/rooms/<id>`。

## 落とし穴

- Orca 埋め込みブラウザ経由で操作する場合、ネイティブ入力注入（`.click()` / `page.mouse`）がページに届かないことがある。その場合は合成イベントで代替:
  - `PointerEvent` を `dispatchEvent`（`bubbles: true, pointerId: 1` で clientX/clientY 指定）
  - 事前に `HTMLElement.prototype.setPointerCapture = function(){}` で no-op 化（実ポインターが無いと NotFoundError になるため）
  - React 制御の textarea への入力は native setter + `input` イベント dispatch
- Server Action の form 送信も同様に `.click()` が効かないことがある → `form.requestSubmit()` を evaluate で呼ぶ。
- D1 をリセットしたのにブラウザの Cookie が残っている場合でも、ルーム作成時に
  ユーザー行が自己修復される（ensureUser）。挙動が不審なら、使い捨てのプロファイルを作り直して再ログインする（[ブラウザのプロファイル](#ブラウザのプロファイル必ず守る)）。
