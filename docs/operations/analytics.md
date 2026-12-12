# 利用分析（PostHog）

流入元ごとの LP 訪問と、アプリの利用へ進んだ数を見るための計測（[#1043](https://github.com/engineer-first/idea-boost/issues/1043)、検討は [#636](https://github.com/engineer-first/idea-boost/issues/636)）。
本番では 2026-11-27 から有効（下の「今の設定」）。**PostHog のプロジェクトキーが無いビルドでは何も読み込まず、何も送らない。**

## 有効にする手順

1. PostHog Cloud でプロジェクトを作り、プロジェクトキー（`phc_...`）を控える。プロジェクト設定で IP アドレスを保存しない設定（Discard client IP data）を有効にする。
2. [保存とプライバシー](../../app/privacy/privacy-view.tsx)に、送る情報・送り先・目的を書く（下の「送る情報」をもとにする。記載済み。下の表や送信先の地域を変えたときはページも合わせる）。
3. GitHub の Actions variables に `NEXT_PUBLIC_POSTHOG_KEY` と `NEXT_PUBLIC_POSTHOG_HOST` を入れる。
4. 次の本番公開（Deploy の `build:cf`）から有効になる。ブラウザの開発者ツールで `i.posthog.com` への送信と、送られた URL に招待コード・ルーム ID が無いことを確かめる。

止めるときは `NEXT_PUBLIC_POSTHOG_KEY` を消して公開し直す。開発環境・PR プレビューでは、キーがあっても送らない（本番ビルドだけ）。

## 今の設定（2026-11-27 に有効化）

- PostHog Cloud **US**（`https://us.i.posthog.com`）のプロジェクト「Idea Boost」（ID 771180）。オーナーが作った組織に1つだけあったプロジェクトを使う。US にしたのは、オーナーが作った時点の組織が US で、EU へは組織ごと作り直しになるため。送る情報は匿名の画面閲覧だけで、地域による差が小さい。プライバシーのページにも米国のサーバーと書いている。
- プロジェクト側でも、IP の破棄・タイムゾーン Asia/Tokyo を設定し、自動収集・録画・ヒートマップ・アンケート・コンソールログ・性能計測・例外・Web Vitals を切っている（コード側でも止めている）。
- Actions variables：`NEXT_PUBLIC_POSTHOG_KEY`（公開のプロジェクトキー）と `NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com`。秘密の値は使わない。
- PostHog のダッシュボード「流入元から完了まで」で、流入元別の LP 訪問と、LP → ルーム作成・参加 → 完了の進み具合を見る（画面閲覧のパスで数える）。

## 送る情報と送らない情報

| 送る                                                                                                                                                     | 送らない                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 画面の閲覧・離脱（`$pageview` / `$pageleave`）                                                                                                           | クリックの自動収集・画面録画・ヒートマップ・アンケート・Web Vitals・例外（すべて無効）          |
| 成果画面の「ほかの AI で形にする」と制作依頼文で押した目的と行き先（`ai_handoff_opened`）                                                                | 外部 AI に渡した依頼文・決定内容・付箋の本文                                                    |
| 押したボタン・操作の種類と成功・失敗（下の表のイベント）、ルームが進んだステップの種類と番号、参加人数の帯、成果画面の「次の一歩」で保存した欄の種類など | 付箋・テーマ・相談の場面・AI に渡した文と返った文、次の一歩などに書いた文、担当の名前、日付、声 |
| 閲覧した画面のパス（ID は `/rooms/:id`・`/invite/:code` に置換）                                                                                         | 招待コード・ルーム ID・成果 ID、`next` などのクエリ、URL のハッシュ                             |
| 流入元のクエリ `utm_source`・`utm_medium`・`utm_campaign` など                                                                                           | 外部の参照元の検索語（`ph_keyword` は落とし、参照元は origin だけにする）                       |
| ブラウザ・OS・画面サイズ・おおよその地域（PostHog の標準の項目）                                                                                         | 名前・メール・アカウント ID（`identify` を呼ばないので匿名のまま）、付箋の本文                  |

画面閲覧だけではボタンが押されたかが分からないため、改善を決める数に使う操作はカスタムイベントで数える（2026-12-09、オーナーの依頼で、押された回数・進み具合・成功失敗を足す方針にした）。足すのは定時まとめで使う数に絞り、クリックの自動収集は今後も使わない。

カスタムイベントは `lib/analytics/capture-event.ts` の `captureAnalyticsEvent` だけから送る。値は英小文字・数字・ハイフンの短い種類名（`pickEventProperties`）に限り、本文・名前・ID は通さない（例外は `video` の公開している YouTube の動画 ID だけ）。今あるのは `ai_handoff_opened`（`purpose`：`competition`・`interview`・`experiment`・`business-plan`・`pitch`・`mockup`・`artifact-brief`、`service`：`chatgpt`・`claude`・`gemini`・`perplexity`・`v0`・`bolt`・`stitch`、`delivery`：`send`・`fill`・`paste`）。

ルームの作り方と音声入力が使われているかを見るイベント：

| イベント                 | いつ                                                       | 値                                                                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `room_create_submitted`  | ホームか「自分でカスタマイズ」でルームを作るボタンを押した | `start`：プリセットの種類（例：`thorough`）・`custom`。LP の 1 画面目の付箋に書いた困りごとを書き換えずに作ったときだけ `from`：`landing`（同じタブの控えから 1 回だけ。ホームで書き換えたテーマでは付けない）        |
| `voice_input_pressed`    | マイクのボタンを押した                                     | `action`：`start`（聞き始める）・`stop`（止める）・`cancel`（認識データの取得中に取り消す）                                                                                                                           |
| `voice_input_started`    | マイクの許可が済み、聞き始めた                             | なし                                                                                                                                                                                                                  |
| `voice_input_note_added` | 声で入力欄に足した文が残ったまま、付箋として出した         | なし                                                                                                                                                                                                                  |
| `voice_input_failed`     | 聞けなかった（話さずに終わった・自分で止めたは数えない）   | `reason`：`denied`（マイクの権限なし・マイクが使えない）・`recognition`（認識の途中で失敗）・`install`（認識データを取れない）・`start`（始められない）。`code`：ブラウザが返した種類（例：`not-allowed`・`network`） |

```sql
-- 直近 7 日の音声入力：押した → 聞けた → 付箋になった、失敗の種類（運営チームの端末を除く）
SELECT
  countIf(event = 'voice_input_pressed' AND properties.action = 'start') AS pressed,
  countIf(event = 'voice_input_started') AS started,
  countIf(event = 'voice_input_note_added') AS notes,
  countIf(event = 'voice_input_failed' AND properties.reason = 'denied') AS denied,
  countIf(event = 'voice_input_failed' AND properties.reason != 'denied') AS failed
FROM events
WHERE event LIKE 'voice_input_%'
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
```

ホームの入口（テーマの例・自分でカスタマイズ・残した流れ）が使われているかを見るイベント：

| イベント                | いつ                                                           | 値                                                        |
| ----------------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
| `theme_example_used`    | ホームのテーマの例を押した                                     | `example`：`festival`・`hackathon`・`team`                |
| `room_customize_opened` | ホームの「自分でカスタマイズ」を開いた                         | なし                                                      |
| `room_preset_selected`  | 開いた中でプリセットを選んだ                                   | `preset`：`thorough`・`ideas-only`・`quick`・`free-board` |
| `room_flow_opened`      | 「自分でカスタム」か残した流れを押して、組み立ての画面へ進んだ | `source`：`custom`・`saved`                               |
| `room_flow_saved`       | 組み立てた流れに名前をつけて残せた                             | なし（名前と設定は送らない）                              |

```sql
-- 直近 7 日の入口：例を押した・カスタマイズを開いた・プリセットを選んだ・作った（運営チームの端末を除く）
SELECT event, properties.example AS example, properties.preset AS preset,
  properties.source AS source, properties.start AS start, count() AS n
FROM events
WHERE event IN ('theme_example_used', 'room_customize_opened', 'room_preset_selected',
    'room_flow_opened', 'room_flow_saved', 'room_create_submitted')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
GROUP BY event, example, preset, source, start
ORDER BY event, n DESC
```

ルームがどこまで進んだか、どこで離れたかを見るイベント。ルーム ID は送らないため、**参加者の画面ごと**に 1 件になる（3 人のルームなら 3 件）。人数の帯で割るか、`members` で分けて見る。

| イベント                  | いつ                                                                                                                               | 値                                                                                                                                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `room_step_entered`       | ルームのステップ（またはフリーボード）が切り替わった。前のステップへ戻したときも数える。入り直し・同じステップの知らせでは数えない | `phase`：`1`・`2`・`3`・`free`、`step`：ステップの番号（フリーボードは `0`）、`kind`：`write`・`share`・`group`・`vote`・`map`・`decide`・`free`、`members`：`0`（名簿が届く前）・`1`・`2`・`3-4`・`5-8`・`9-plus` |
| `room_completed`          | 成果が公開された（完了）                                                                                                           | `members`                                                                                                                                                                                                          |
| `advance_notice_held`     | 進む予告の帯で「まって！」を押した                                                                                                 | `kind`：今のステップの種類                                                                                                                                                                                         |
| `notes_undeleted`         | フリーボードで自分が消した付箋を戻した                                                                                             | `via`：`notice`（消した直後の通知の「元に戻す」）・`history`（Ctrl/⌘+Z・道具欄の元に戻す）、`count`：`1`・`2-plus`（まとめて戻した枚数）                                                                           |
| `room_operation_rejected` | ボードの操作をルームが断ったが、どの操作にも結び付かない（画面にも理由を通知する。状態の行き違いか不具合の手がかり）               | `code`：`forbidden`・`not-found`・`invalid-message`・`phase-not-ready` など断りの種類、`board`：`free`（フリーボード）・`step`（流れに沿う）                                                                       |

途中で離れた場所は、同じ人（`distinct_id`）の最後の `room_step_entered` で見る。その後に `room_completed` が無ければ、そのステップで離れた。フリーボードは成果を公開しない（`room_completed` が出ない）ので、下の例では除く。

```sql
-- 直近 7 日：完了しなかった参加者が最後にいたステップ（運営チームの端末を除く）
SELECT last_step, count() AS people
FROM (
  SELECT distinct_id,
    argMax(concat(toString(properties.phase), '-', toString(properties.step), ' ', toString(properties.kind)), timestamp) AS last_step,
    countIf(event = 'room_completed') AS completed
  FROM events
  WHERE event IN ('room_step_entered', 'room_completed')
    AND coalesce(toString(properties.kind), '') != 'free'
    AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
    AND distinct_id NOT IN (
      SELECT distinct_id FROM person_distinct_ids
      WHERE toString(person.properties.is_team) = 'true'
    )
  GROUP BY distinct_id
)
WHERE completed = 0
GROUP BY last_step
ORDER BY people DESC
```

AI のボタンが押されたか、うまくいったかを見るイベント。AI に渡した文と返った文は送らない。

| イベント       | いつ                   | 値                                                                                                                                                                                                                                                                                                                                                                               |
| -------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ai_requested` | AI のボタンを押した    | `feature`：`grouping-preview`（整理の「AI でグループ分け」で案を開く）・`grouping-apply`（「これにする」）・`recipe-consult`（開始待ちの「どんな場面？」の相談）・`outcome-research`（成果画面の調査の手順）・`outcome-artifact`（成果画面の制作依頼文）。グループ分けでは、フリーボードなら `board`：`free`、既定（似た内容）でない分け方なら `style`：`broad`・`fine` を添える |
| `ai_finished`  | 結果が届いた・失敗した | `feature`、`result`：`success`・`failed`、`reason`（分かるときだけ）：グループ分けの案は `not-now`・`disabled`・`too-few`・`limit`・`failed`（「これにする」が断られたときは理由なし）、相談は `rejected`・`timeout`。どの機能も、送れなかったときは `not-sent`、返事を待つ間につなぎ直したときは `disconnected`                                                                 |

```sql
-- 直近 7 日の AI：機能ごとの押した数と成功・失敗（運営チームの端末を除く）
SELECT properties.feature AS feature,
  countIf(event = 'ai_requested') AS requested,
  countIf(event = 'ai_finished' AND properties.result = 'success') AS succeeded,
  countIf(event = 'ai_finished' AND properties.result = 'failed') AS failed
FROM events
WHERE event IN ('ai_requested', 'ai_finished')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
GROUP BY feature
ORDER BY requested DESC
```

「自分の AI をつなぐ」（MCP）が、どの画面から開かれ、つながりまで進んだかを見るイベント：

| イベント                   | いつ                                                                                             | 値                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ai_connect_opened`        | 「自分の AI をつなぐ」のダイアログを開いた                                                       | `from`：`home`・`board`（本流の盤面）・`free-board`・`outcome`（成果画面）・`page`（そのほかの共通ヘッダーの画面）・`return`（ログインから戻って開き直した）                      |
| `ai_connect_tool_selected` | 道具のカードを押した                                                                             | `tool`：`claude`・`claude-code`・`chatgpt`・`cursor`・`vscode`・`codex`・`other`、`action`：`install`（追加リンク）・`open`（コピーして追加の画面を開く）・`copy`（1 行のコピー） |
| `ai_connect_copied`        | コピーできた                                                                                     | `tool`（頼む文のときは無し）、`kind`：`url`・`command`・`json`・`prompt`、`place`：`card`・`manual`・`prompt`                                                                     |
| `ai_connect_connected`     | ダイアログを開いている間に、つないだ AI が増えた（ほかのアプリから戻ったときに読み直して数える） | `count`：つないだ AI の数（9 で頭打ち。名前は送らない）                                                                                                                           |
| `ai_connect_sign_in`       | ゲストが「Google でログインしてつなぐ」を押した                                                  | なし                                                                                                                                                                              |

成果が持ち出されたか、招待が送られたかを見るイベント：

| イベント           | いつ                                                                                       | 値                                                             |
| ------------------ | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `outcome_exported` | 成果画面で「成果をコピー」「テキストを保存」「PNGで保存」ができた                          | `format`：`copy`・`text`・`png`                                |
| `outcome_shared`   | 共有カードで画像を保存した・共有シートで送った・投稿文をコピーした                         | `via`：`image`・`share`・`copy`                                |
| `invite_shared`    | 招待リンク・招待コードをコピーできた、共有シートで招待リンクを送った（取り消しは数えない） | `via`：`link`・`code`・`share`（リンクやコードの値は送らない） |

解説ページ・トップからアプリへ進むボタンが押されたかを見るイベント（リンクに `data-analytics-cta` を付けたものだけ。`lib/analytics/cta-clicks.ts` がまとめて拾う）。
トップの 1 画面目の付箋の「この困りごとで始める」はリンクではないので、押したときに同じ `cta_clicked` を自分で送る（書いて押したら `hero-issue`、空のまま押したら `hero`。困りごとの文は送らない）：

| イベント      | いつ                     | 値                                                                                                                                                                                                        |
| ------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cta_clicked` | 印の付いたリンクを押した | `cta`：`hero`・`hero-issue`・`start`・`closing`・`header`・`header-login`・`header-home`（トップ）、`guide-start`（解説ページ）。`page`：`top`・`about`・`guides`・`guide`・`other`、`guide`：解説の slug |

```sql
-- 直近 7 日：どのページのどのボタンからアプリへ進んだか（運営チームの端末を除く）
SELECT properties.page AS page, properties.guide AS guide, properties.cta AS cta, count() AS clicks
FROM events
WHERE event = 'cta_clicked'
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
GROUP BY page, guide, cta
ORDER BY clicks DESC
```

```sql
-- 直近 7 日：トップの付箋に書いて押した人のうち、ルームを作った人（運営チームの端末を除く）。
-- 2026-12-10 の LP 刷新の前後で「訪問 → ルーム作成」の率を比べるときは、トップの $pageview の人数を分母にする。
SELECT
  uniqIf(distinct_id, event = 'cta_clicked' AND properties.cta = 'hero-issue') AS wrote,
  uniqIf(distinct_id, event = 'room_create_submitted' AND properties.from = 'landing') AS created
FROM events
WHERE event IN ('cta_clicked', 'room_create_submitted')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
```

解説ページの動画（`features/landing/logic/team-videos.ts`）が押されたかを見るイベント。動画は押すまで YouTube のプレーヤーを読み込まないので、見ようとした数はこの押した数で見る（端末によっては自動再生が止められ、もう一度押すことがある）：

| イベント        | いつ                                                                 | 値                                                                                                                                                                                 |
| --------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `video_clicked` | 解説の一覧・解説ページの動画のサムネイルか「YouTube で開く」を押した | `video`：YouTube の動画 ID（公開している 11 文字の ID。題は送らない）、`action`：`play`（その場で再生）・`open`（YouTube で開く）、`page`：`guides`・`guide`、`guide`：解説の slug |

```sql
-- 直近 7 日：どの解説のどの動画が押されたか（運営チームの端末を除く）
SELECT properties.page AS page, properties.guide AS guide, properties.video AS video,
  properties.action AS action, count() AS clicks
FROM events
WHERE event = 'video_clicked'
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
GROUP BY page, guide, video, action
ORDER BY clicks DESC
```

フリーボードを開いたかは `room_step_entered` の `kind = 'free'` で、枝の道具は下の `branch_tool_used` で見る。

成果画面の「次の一歩」で、出して終わりにならずに続いたかを見るイベント：

| イベント                | いつ                                                                           | 値                                                                         |
| ----------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `next_step_saved`       | 次の一歩カードを保存した（足す・進み具合・消す）                               | `section`：`steps`                                                         |
| `hypothesis_saved`      | 仮説の一文を保存した                                                           | `section`：`hypothesis`                                                    |
| `test_card_saved`       | テストカードを保存した                                                         | `section`：`test-card`                                                     |
| `learning_card_saved`   | 学びカードを保存した                                                           | `section`：`learning`                                                      |
| `check_in_saved`        | チェックインの日付・広げたい相手を保存した                                     | `section`：`check-in`                                                      |
| `assumption_map_saved`  | 前提マップを保存した（足す・置く・最初に試す印・消す・プレモーテムから入れる） | `section`：`assumptions`                                                   |
| `premortem_saved`       | プレモーテムの理由を保存した（足す・消す）                                     | `section`：`premortem`                                                     |
| `mini_experiment_saved` | ミニ実験の試し方と下書きを保存した                                             | `section`：`experiment`                                                    |
| `experiment_drafted`    | ミニ実験の雛形を下書きに入れた                                                 | `method`：`interview-five`・`landing-page`・`concierge`・`paper-prototype` |
| `storyboard_saved`      | ストーリーボードを保存した                                                     | `section`：`storyboard`                                                    |
| `storyboard_exported`   | ストーリーボードを画像で書き出した                                             | なし                                                                       |
| `check_in_scheduled`    | カレンダー（.ics）を保存した・戻るリンクをコピーした                           | `via`：`ics`・`link`                                                       |
| `check_in_returned`     | .ics やコピーしたリンク（`?checkin=1`）から戻った                              | なし                                                                       |

成果画面のまとめマップが見られ、持ち出されたかを見るイベント：

| イベント                    | いつ                                          | 値                              |
| --------------------------- | --------------------------------------------- | ------------------------------- |
| `outcome_map_viewed`        | まとめマップが画面に入った（表示ごとに 1 度） | なし                            |
| `outcome_map_branch_opened` | 「ほかに出た…」の枝を開いた                   | `level`：`issue`・`hmw`・`idea` |
| `outcome_map_copied`        | 「Markdown でコピー」でコピーできた           | `format`：`markdown`            |

フリーボードの枝の道具・投票モード・決定するモード・グループ・ペンが使われているかを見るイベント：

| イベント                 | いつ                                                                                                     | 値                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `branch_tool_used`       | 枝を伸ばした・つないだ・外した・並べ直した・兄弟の順を動かした・たたんだ・広げた                         | `action`：`grow`・`connect`・`disconnect`・`arrange`・`reorder`・`collapse`・`expand`                                                                                |
| `free_board_vote_mode`   | 右上の「タイマー・投票・決定」で投票モードに入った・抜けた                                               | `action`：`enter`・`leave`                                                                                                                                           |
| `free_board_decide_mode` | 右上の「タイマー・投票・決定」で決定するモードに入った・抜けた                                           | `action`：`enter`・`leave`                                                                                                                                           |
| `free_board_timer`       | フリーボードの右上の「タイマー・投票・決定」でタイマーを始めた・1 分足した・一時停止・再開・リセットした | `action`：`start`・`extend`・`pause`・`resume`・`reset`。`minutes`（`start` のとき）：始めた長さ（分）                                                               |
| `free_board_group`       | フリーボードで選んだ付箋をグループにした・グループを解いた                                               | `action`：`group`・`ungroup`                                                                                                                                         |
| `free_board_pen`         | フリーボードのペンの種類・色・太さを変えた、消しゴムを選んだ、ペンの操作を取り消した                     | `action`：`kind`・`color`・`width`・`eraser`・`undo`。`kind`（`action` が `kind` のとき）：`pen`・`highlighter`。`via`：`click`・`key`（色や線の形・位置は送らない） |

成果画面の PRD の入力欄で「/」の呼び出しが使われているか、どの項目が選ばれたか、表を広げているかを見るイベント（本文・入れた文は送らない）：

| イベント             | いつ                                                   | 値                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prd_slash_opened`   | 「/」を打って一覧が開いた                              | なし                                                                                                                                                                                                                                  |
| `prd_slash_selected` | 一覧の項目を選んだ（Enter・押す）                      | `item`：`heading-1`・`heading-2`・`heading-3`・`bullet`・`numbered`・`todo`・`quote`・`code`・`divider`・`table`（書式）、`issue`・`question`・`idea`（決めた課題・問い・アイデアを入れる）、`ask-ai`（自分の AI をつなぐ案内を開く） |
| `prd_table_extended` | 表の辺の「+」か、表の最後の行の Enter で行・列を足した | `direction`：`row`・`column`                                                                                                                                                                                                          |

戻ってきた印の `checkin=1` は、成果のアドレス（`/completed-rooms/<id>`）で読み、盤面へ入るときのアドレスには持ち込まない（画面閲覧のパスにはもともとクエリを送らない）。盤面では次の一歩と検証の道具を開き、`check_in_returned` を送る。

Do Not Track を有効にしているブラウザからは送らない。匿名の識別子は cookie ではなく localStorage に置く。実装は `lib/analytics/`、送る直前の整形は `sanitizeAnalyticsProperties`。

## 運営チームのアクセスを除く

流入の数字（1 日 5〜10 人ほど）に運営チームのメンバー自身のアクセスが混ざらないよう、メンバーの端末に印を付ける。

- メンバーは、使うブラウザごとに 1 回だけ <https://ideaboost.dev/team-device> を開く。外すときは <https://ideaboost.dev/team-device?off=1> を開く。どこからもリンクせず、検索にも出さない（noindex）。合言葉は無い。印は数字を分けるためだけのもので、権限は何も変わらない。
- 開くと、その端末の PostHog に `is_team` を付ける（`lib/analytics/team-device.ts`）。以後のすべてのイベントに super property（`posthog.register`、localStorage に保存）で `is_team: true` が付き、person にも `$set` で `is_team: true` を付ける。外すと super property を消し、person を `is_team: false` にする（印を付けていた間のイベントは除いたまま、印を付ける前のイベントは数字に戻る）。
- 新しいイベントは足さない。person を作るのは印を付けた端末だけで、ほかの訪問者は今までどおり person の無い匿名のまま（`person_profiles: "identified_only"`）。計測しないビルドや Do Not Track の端末では何もしない。
- ブラウザのデータを消すと印も消えるので、もう一度開く。印を付ける前のアクセスも、同じ端末（同じ匿名の識別子）のものなら下の形で除ける。
- 管理画面の「内部ユーザーを除く」フィルター（test account filters）は別に bot が設定する。

除外の確かめ方（HogQL）。このプロジェクトは person on events が有効で、`person.properties` は**イベントを受け取った時点**の値になる。印を付ける前のイベントには付いていないため、今の person の値を引く `person_distinct_ids` で、その人の匿名の識別子ごと除く。

```sql
-- 直近 7 日の画面閲覧と訪問者数（運営チームの端末を除く）
SELECT count() AS pageviews, count(DISTINCT distinct_id) AS visitors
FROM events
WHERE event = '$pageview'
  AND timestamp >= now() - INTERVAL 7 DAY
  -- 印を付けた後のイベント（super property）
  AND coalesce(toString(properties.is_team), '') != 'true'
  -- 印を付ける前も含め、今 is_team が true の人のイベント
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
```

2026-12-07 に本番のプロジェクトで実行し、文法が通ることと、印がまだ無い状態では件数が条件なしと同じ（273 件・83 人）になることを確かめた。

## UTM の付け方

施策ごとに `utm_source`（例：`youtube`・`x`・`note`・`hackathon`）と `utm_campaign`（例：`kobe-student-hack-2027`）を LP の URL に付ける。決まりは #1043 で決める。
