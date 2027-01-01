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

| 送る | 送らない |
| - | - |
| 画面の閲覧・離脱（`$pageview` / `$pageleave`） | クリックの自動収集・画面録画・ヒートマップ・アンケート・Web Vitals・例外（すべて無効。ブラウザの例外は PostHog ではなく[自分たちの API](../loop/production-watch.md#ブラウザの例外)で、種類と位置だけを受ける） |
| 成果画面の「ほかの AI で形にする」と制作依頼文で押した目的と行き先（`ai_handoff_opened`） | 外部 AI に渡した依頼文・決定内容・付箋の本文 |
| 押したボタン・操作の種類と成功・失敗（下の表のイベント）、ルームが進んだステップの種類と番号、参加人数の帯、成果画面の「次の一歩」で保存した欄の種類など | 付箋・テーマ・相談の場面・AI に渡した文と返った文、次の一歩などに書いた文、担当の名前、日付、声 |
| 閲覧した画面のパス（ID は `/rooms/:id`・`/invite/:code` に置換） | 招待コード・ルーム ID・成果 ID、`next` などのクエリ、URL のハッシュ |
| 流入元のクエリ `utm_source`・`utm_medium`・`utm_campaign` など | 外部の参照元の検索語（`ph_keyword` は落とし、参照元は origin だけにする） |
| LP の A/B で見せた変種（`lp_test`・`lp_variant`。下の「LP の A/B」） | 変種を覚える Cookie `ib_lp` には変種の名前のほか何も入れない |
| ブラウザ・OS・画面サイズ・おおよその地域（PostHog の標準の項目） | 名前・メール・アカウント ID（`identify` を呼ばないので匿名のまま）、付箋の本文 |

画面閲覧だけではボタンが押されたかが分からないため、改善を決める数に使う操作はカスタムイベントで数える（2026-12-09、オーナーの依頼で、押された回数・進み具合・成功失敗を足す方針にした）。足すのは定時まとめで使う数に絞り、クリックの自動収集は今後も使わない。

展示のデモ（`/demo`・デモのルーム・その QR から来た端末）で見て回った分には、どのイベントにも `demo: true` が付く（`lib/analytics/demo-session.ts`）。印は同じタブの続きに残り、ホームへ戻るかふつうのルームを開くと外れる。流入・作成・完了を数えるときは `coalesce(toString(properties.demo), '') != 'true'` で除く。下の SQL にはこの条件を入れてある。PostHog の画面で作ったグラフには、同じ条件のフィルター（`demo` が `true` でない）を足す。管理の概要の利用の数は、D1 の成果の `snapshot_json.demo` でデモを除く（2026-12-19 より前に終えたデモには印が無く、テーマが「デモ：」で始まるルームがデモ）。

カスタムイベントは `lib/analytics/capture-event.ts` の `captureAnalyticsEvent` だけから送る。計測の読み込み（ページの load か 3 秒後）より前に起きた操作は、読み込みを待ってから送る（2026-12-21 まではその間の操作を捨てていたので、LP の 1 画面目やすぐ押されたログインのボタンは数えられていなかった）。管理の画面（admin.ideaboost.dev）では計測を読み込まず、何も送らない（2026-12-21 から。それまでは `/admin` の閲覧が訪問に混ざっていた）。`cta_clicked` だけは、読み込みを待つ間にページごと離れても消えないよう、種類と時刻をタブ（sessionStorage）に控え、次に開いたページが押した時刻のまま送る（`lib/analytics/held-events.ts`。下の「押したボタンの数の読み方」）。値は英小文字・数字・ハイフンの短い種類名（`pickEventProperties`）に限り、本文・名前・ID は通さない（例外は `video` の公開している YouTube の動画 ID だけ）。今あるのは `ai_handoff_opened`（`purpose`：`competition`・`interview`・`experiment`・`business-plan`・`pitch`・`mockup`・`artifact-brief`、`service`：`chatgpt`・`claude`・`gemini`・`perplexity`・`v0`・`bolt`・`stitch`、`delivery`：`send`・`fill`・`paste`）。

ルームの作り方と音声入力が使われているかを見るイベント：

| イベント | いつ | 値 |
| - | - | - |
| `room_create_submitted` | ホームか「自分でカスタマイズ」でルームを作るボタンを押した | `start`：プリセットの種類（例：`thorough`）・`custom`・`demo`（展示のデモ）。LP の 1 画面目の付箋に書いた困りごとを書き換えずに作ったときだけ `from`：`landing`（同じタブの控えから 1 回だけ。ホームで書き換えたテーマでは付けない） |
| `voice_input_pressed` | 聞き始めるためにマイクのボタンを押した | `action`：いつも `start`（2027-01-01 の変更より前は、止める `stop`・取り消す `cancel` もこのイベントだった。端末の中で聞くときは、許可を待つ間の取り消しも `stop` に入っていた） |
| `voice_input_stopped` | 聞き始めた後か、その前に、もう一度押して終えた | `action`：`stop`（聞き始めた後）・`cancel`（許可や認識データの取得を待つ間） |
| `voice_input_started` | マイクの許可が済み、聞き始めた | `engine`：`device`（端末の中で文字にする）・`server`（Workers AI へ送る） |
| `voice_input_finished` | 1 回の聞き取りが終わった（`voice_input_started` 1 件につき 1 件。`server` は送った声の返事がすべて済んでから。タブを閉じたときは届かない） | `engine`：`device`・`server`、`result`：`text`（文が入力欄に入った）・`empty`（何も入らなかった。話さなかった・言いよどみだけ・途中で失敗した） |
| `voice_input_note_added` | 声で入力欄に足した文が残ったまま、付箋として出した | なし |
| `voice_input_failed` | 聞けなかった（話さずに終わった・自分で止めたは数えない） | `reason`：`denied`（マイクの権限なし・マイクが使えない）・`recognition`（認識の途中で失敗）・`install`（認識データを取れない）・`start`（始められない）・`limit`（その日の上限に達した）。`code`：ブラウザが返した種類（例：`not-allowed`・`network`） |

声・文・文字数は送らない。`voice_input_finished` は 2026-12-28 の変更から。それより前の 0 件は「起きなかった」ではない。声を送る前の確認の吹き出しは 2026-12-30 の変更で無くし、`voice_input_notice` も送らなくなった。

押した回数は、必ず `action = 'start'` で絞り、運営チームと確認用の端末を分けて読む。イベント名だけで数えると、2027-01-01 より前は 1 回使うたびに 2 回と数えられる（2026-12-25〜31 は「押した 58・聞き始めた 28・文字 3」と見えたが、始めたのも 28 回で、27 回が確認用、1 回が運営チームの端末だった。文字が 3 なのは、`voice_input_finished` がまだ無い版で 25 回使ったため）。

```sql
-- 直近 7 日の音声入力：端末の種類とブラウザごとの 押した → 聞けた → 文が入った → 付箋になった と、聞けなかった理由
SELECT
  multiIf(
    coalesce(toString(properties.is_team), '') = 'true' OR distinct_id IN (
      SELECT distinct_id FROM person_distinct_ids
      WHERE toString(person.properties.is_team) = 'true'
    ), 'team',
    -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）
    distinct_id IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
        AND timestamp >= now() - INTERVAL 90 DAY
    ), 'check',
    coalesce(toString(properties.demo), '') = 'true', 'demo',
    'user'
  ) AS who,
  properties.$browser AS browser,
  properties.$os AS os,
  uniq(distinct_id) AS devices,
  countIf(event = 'voice_input_pressed' AND properties.action = 'start') AS pressed,
  countIf(event = 'voice_input_started') AS started,
  countIf(event = 'voice_input_finished' AND properties.result = 'text') AS text,
  countIf(event = 'voice_input_finished' AND properties.result = 'empty') AS empty,
  countIf(event = 'voice_input_note_added') AS notes,
  countIf(event IN ('voice_input_pressed', 'voice_input_stopped') AND properties.action = 'cancel') AS cancelled,
  countIf(event = 'voice_input_failed' AND properties.reason = 'denied') AS denied,
  countIf(event = 'voice_input_failed' AND properties.reason = 'recognition') AS recognition,
  countIf(event = 'voice_input_failed' AND properties.reason = 'install') AS install,
  countIf(event = 'voice_input_failed' AND properties.reason = 'start') AS start_failed,
  countIf(event = 'voice_input_failed' AND properties.reason = 'limit') AS limited
FROM events
WHERE event LIKE 'voice_input_%'
  AND timestamp >= now() - INTERVAL 7 DAY
GROUP BY who, browser, os
ORDER BY who, pressed DESC
```

ホームの入口（テーマの例・自分でカスタマイズ・残した流れ）が使われているかを見るイベント：

| イベント | いつ | 値 |
| - | - | - |
| `theme_example_used` | ホームのテーマの例を押した | `example`：例の種類（`festival`・`trip` など 8 種。`features/room-lifecycle/logic/theme-examples.ts`） |
| `room_customize_opened` | ホームの「自分でカスタマイズ」を開いた | なし |
| `room_preset_selected` | 開いた中でプリセットを選んだ | `preset`：`thorough`・`ideas-only`・`quick`・`free-board` |
| `room_flow_opened` | 「自分でカスタム」か残した流れを押して、組み立ての画面へ進んだ | `source`：`custom`・`saved` |
| `room_flow_saved` | 組み立てた流れに名前をつけて残せた | なし（名前と設定は送らない） |

```sql
-- 直近 7 日の入口：例を押した・カスタマイズを開いた・プリセットを選んだ・作った（運営チームの端末を除く）
SELECT event, properties.example AS example, properties.preset AS preset,
  properties.source AS source, properties.start AS start, count() AS n
FROM events
WHERE event IN ('theme_example_used', 'room_customize_opened', 'room_preset_selected',
    'room_flow_opened', 'room_flow_saved', 'room_create_submitted')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
GROUP BY event, example, preset, source, start
ORDER BY event, n DESC
```

ルームがどこまで進んだか、どこで離れたかを見るイベント。ルーム ID は送らないため、**参加者の画面ごと**に 1 件になる（3 人のルームなら 3 件）。人数の帯で割るか、`members` で分けて見る。

| イベント | いつ | 値 |
| - | - | - |
| `room_step_entered` | ルームのステップ（またはフリーボード）が切り替わった。前のステップへ戻したときも数える。入り直し・同じステップの知らせでは数えない | `phase`：`1`・`2`・`3`・`free`、`step`：ステップの番号（フリーボードは `0`。ルームの並びの中での位置なので、問いのフェーズにグループ化を持つルームでは `2`-`3` が `group`、`2`-`4` が `vote`、`2`-`5` が `decide`。種類ごとに数えるときは `kind` を使う）、`kind`：`write`・`share`・`group`・`vote`・`map`・`decide`・`free`、`members`：`0`（名簿が届く前）・`1`・`2`・`3-4`・`5-8`・`9-plus` |
| `room_completed` | 成果が公開された（完了） | `members` |
| `advance_notice_held` | 進む予告の帯で「まって！」を押した | `kind`：今のステップの種類 |
| `notes_undeleted` | フリーボードで自分が消した付箋を戻した | `via`：`notice`（消した直後の通知の「元に戻す」）・`history`（Ctrl/⌘+Z・道具欄の元に戻す）、`count`：`1`・`2-plus`（まとめて戻した枚数） |
| `room_operation_rejected` | ボードの操作をルームが断ったが、どの操作にも結び付かない（画面にも理由を通知する。状態の行き違いか不具合の手がかり） | `code`：`forbidden`・`not-found`・`invalid-message`・`phase-not-ready` など断りの種類、`board`：`free`（フリーボード）・`step`（流れに沿う） |

| イベント | いつ | 値 |
| - | - | - |
| `note_first_added` | 参加者がそのルームで初めて自分の付箋を出した（作れたと届いた）。端末ごと・ルームごとに 1 回（印は端末の localStorage に置き、ルーム ID は送らない） | `board`：`step`（流れに沿う）・`free`、`kind`：`write`・`share`・`group` などステップの種類（フリーボードは `free`）、流れに沿う盤面では `phase`・`step`：ステップの番号 |

**2026-12-21 より前の `room_step_entered` は、開始待ちから最初のステップに入ったとき（とフリーボード）しか届いていない。** サーバーはステップを進めるとき、新しいステップの snapshot を送り直してから `phase:updated` を配る。画面が snapshot で「今のステップ」を先に合わせていたため、2 つ目以降のステップがすべて「同じステップの知らせ」に見えて数えられなかった。12/21 の直し（snapshot では合わせない）より前の日付を含む集計では、どこで離れたかを読まない。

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
  AND coalesce(toString(properties.demo), '') != 'true'
    AND distinct_id NOT IN (
      SELECT distinct_id FROM person_distinct_ids
      WHERE toString(person.properties.is_team) = 'true'
    )
    AND distinct_id NOT IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
        AND timestamp >= now() - INTERVAL 90 DAY
    )
  GROUP BY distinct_id
)
WHERE completed = 0
GROUP BY last_step
ORDER BY people DESC
```

最後のステップで、付箋を書いてから離れたか、書かずに離れたかは `note_first_added` で分ける。

```sql
-- 直近 7 日：完了しなかった参加者が最後にいたステップと、付箋を 1 枚でも出したか（運営チーム・確認用の端末を除く）
SELECT last_step, wrote > 0 AS wrote_note, count() AS people
FROM (
  SELECT distinct_id,
    argMaxIf(concat(toString(properties.phase), '-', toString(properties.step), ' ', toString(properties.kind)), timestamp, event = 'room_step_entered') AS last_step,
    countIf(event = 'note_first_added') AS wrote,
    countIf(event = 'room_completed') AS completed
  FROM events
  WHERE event IN ('room_step_entered', 'room_completed', 'note_first_added')
    AND coalesce(toString(properties.kind), '') != 'free'
    AND timestamp >= now() - INTERVAL 7 DAY
    AND coalesce(toString(properties.is_team), '') != 'true'
    AND coalesce(toString(properties.demo), '') != 'true'
    AND distinct_id NOT IN (
      SELECT distinct_id FROM person_distinct_ids
      WHERE toString(person.properties.is_team) = 'true'
    )
    AND distinct_id NOT IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
        AND timestamp >= now() - INTERVAL 90 DAY
    )
  GROUP BY distinct_id
)
WHERE completed = 0
GROUP BY last_step, wrote_note
ORDER BY people DESC
```

AI のボタンが押されたか、うまくいったかを見るイベント。AI に渡した文と返った文は送らない。

| イベント | いつ | 値 |
| - | - | - |
| `ai_requested` | AI のボタンを押した | `feature`：`grouping-preview`（整理の「AI でグループ分け」で案を開く）・`grouping-apply`（「これにする」）・`recipe-consult`（開始待ちの「どんな場面？」の相談）・`outcome-research`（成果画面の調査の手順）・`outcome-artifact`（成果画面の制作依頼文）。グループ分けでは、フリーボードなら `board`：`free`、既定（似た内容）でない分け方なら `style`：`broad`・`fine` を添える |
| `ai_finished` | 結果が届いた・失敗した | `feature`、`result`：`success`・`failed`、`reason`（分かるときだけ）：グループ分けの案は `not-now`・`disabled`・`too-few`・`limit`・`failed`（「これにする」が断られたときは理由なし）、相談は `rejected`・`timeout`。どの機能も、送れなかったときは `not-sent`、返事を待つ間につなぎ直したときは `disconnected`。グループ分けでは、返事を待つ間に画面を閉じた・ほかのページへ移った・ルームを離れたときは `closed`、ステップが進んだときは `left`、分け方を変えて頼み直したとき（前の頼み）は `replaced`（後から結果が届いても数え直さない） |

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
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
GROUP BY feature
ORDER BY requested DESC
```

「自分の AI をつなぐ」（MCP）が、どの画面から開かれ、つながりまで進んだかを見るイベント：

| イベント | いつ | 値 |
| - | - | - |
| `ai_connect_opened` | 「自分の AI をつなぐ」のダイアログを開いた | `from`：`home`・`lobby`（開始待ちの「自分の AI を入れる」空き席）・`board`（本流の盤面）・`free-board`・`outcome`（成果画面）・`page`（そのほかの共通ヘッダーの画面）・`return`（ログインから戻って開き直した） |
| `ai_connect_tool_selected` | 道具のカードを押した | `tool`：`claude`・`claude-code`・`chatgpt`・`cursor`・`vscode`・`codex`・`other`、`action`：`install`（追加リンク）・`open`（コピーして追加の画面を開く）・`copy`（1 行のコピー） |
| `ai_connect_copied` | コピーできた | `tool`（頼む文のときは無し）、`kind`：`url`・`command`・`json`・`prompt`、`place`：`card`・`manual`・`prompt` |
| `ai_connect_connected` | ダイアログを開いている間に、つないだ AI が増えた（ほかのアプリから戻ったときに読み直して数える） | `count`：つないだ AI の数（9 で頭打ち。名前は送らない） |
| `ai_connect_sign_in` | ゲストが「Google でログインしてつなぐ」を押した | なし |
| `ai_connect_disconnected` | ダイアログの「外す」で、つないだ AI をすべて外せた | なし |

成果が持ち出されたか、招待が送られたかを見るイベント：

| イベント | いつ | 値 |
| - | - | - |
| `outcome_exported` | 成果画面で「成果をコピー」「テキストを保存」「PNGで保存」ができた | `format`：`copy`・`text`・`png` |
| `outcome_shared` | 共有カードで画像を保存した・共有シートで送った・投稿文をコピーした | `via`：`image`・`share`・`copy` |
| `invite_shared` | 招待リンク・招待コードをコピーできた、共有シートで招待リンクを送った（取り消しは数えない） | `via`：`link`・`code`・`share`（リンクやコードの値は送らない） |

解説ページ・トップからアプリへ進むボタンが押されたかを見るイベント（リンクに `data-analytics-cta` を付けたものだけ。`lib/analytics/cta-clicks.ts` がまとめて拾う）。
トップの 1 画面目の付箋の「無料で始める」はリンクではないので、押したときに同じ `cta_clicked` を自分で送る（書いて押したら `hero-issue`、空のまま押したら `hero`。困りごとの文は送らない）：

| イベント | いつ | 値 |
| - | - | - |
| `cta_clicked` | 印の付いたリンクを押した | `cta`：`hero`・`hero-issue`・`start`・`closing`・`header`・`header-login`・`header-home`・`video-start`・`video-demo`（トップ。最後の 2 つは YouTube から来た人だけに出す）、`guide-header`・`guide-start`（解説の上の帯・本文の終わり）、`guide-index-start`（解説の一覧の終わり）、`start`・`demo`・`x`（`/yt`）。`page`：`top`・`about`・`guides`・`guide`・`video`（`/yt`）・`other`、`guide`：解説の slug |

押したボタンの数の読み方（2026-12-28 に確かめた）：

- LP の 1 画面目の付箋（`hero`・`hero-issue`）は、作った 2026-12-10 からページの読み込み直しで `/login` へ進む。ほかのボタンは画面内の移動（`pushState`）で進む。どちらも、計測の読み込みが済んだ後に押せば届く。
- 2026-12-28 の直しより前は、計測の読み込み（ページの load か 3 秒後）より前に押してページごと離れると、`cta_clicked` が消えた。`hero`・`hero-issue` と、画面が操作できるようになる前に押したほかのボタンが当たる。このときは `/` の `$pageview` も届かず、流入元も付かないので、`/` の人数を分母にした率では分母と分子の両方から抜けている。消えた数は後から分からない。
- 直した後も、ページの JavaScript が届く前（回線が遅いときの最初の数秒）に押した分は数えられない。
- 直した後も、読み込み前に離れた人の `/` の `$pageview` は届かない。その人の `cta_clicked` は次のページから届き、`$pathname` は次のページ（`/login` など）になる。押したページは `$pathname` でなく `page` で見る。
- `/` の次に `/login` を見ていても、押したとは限らない。URL を直接開いた移動も同じ形になる。エージェントの確認は UA に `Electron`（Orca 内蔵ブラウザ）が入ることが多い。

```sql
-- 直近 7 日：どのページのどのボタンからアプリへ進んだか（運営チームの端末を除く）
SELECT properties.page AS page, properties.guide AS guide, properties.cta AS cta, count() AS clicks
FROM events
WHERE event = 'cta_clicked'
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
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
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
```

解説ページの動画（`features/landing/logic/team-videos.ts`）が押されたかを見るイベント。動画は押すまで YouTube のプレーヤーを読み込まないので、見ようとした数はこの押した数で見る（端末によっては自動再生が止められ、もう一度押すことがある）：

| イベント | いつ | 値 |
| - | - | - |
| `video_clicked` | 解説の一覧・解説ページの動画のサムネイルか「YouTube で開く」を押した | `video`：YouTube の動画 ID（公開している 11 文字の ID。題は送らない）、`action`：`play`（その場で再生）・`open`（YouTube で開く）、`page`：`guides`・`guide`、`guide`：解説の slug |

```sql
-- 直近 7 日：どの解説のどの動画が押されたか（運営チームの端末を除く）
SELECT properties.page AS page, properties.guide AS guide, properties.video AS video,
  properties.action AS action, count() AS clicks
FROM events
WHERE event = 'video_clicked'
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
GROUP BY page, guide, video, action
ORDER BY clicks DESC
```

フリーボードを開いたかは `room_step_entered` の `kind = 'free'` で、枝の道具は下の `branch_tool_used` で見る。

成果の「次の一歩」で、出して終わりにならずに続いたかを見るイベント（保存は 2026-12-21 から `follow_through_saved` の 1 つにまとめた。それまでの欄ごとのイベント `next_step_saved`・`hypothesis_saved`・`test_card_saved`・`learning_card_saved`・`check_in_saved`・`assumption_map_saved`・`premortem_saved`・`mini_experiment_saved`・`storyboard_saved` は 12/9 から 0 件だった）。2026-12-12（#2128・#2142）から、成果の盤面の台紙の左上「成果」のつまみの小さな入口で開く「次の一歩と検証の道具」の窓から使う（カレンダーから戻ったときは自動で開く）：

| イベント | いつ | 値 |
| - | - | - |
| `follow_through_saved` | 次の一歩と検証の道具のどれかの欄を保存した（次の一歩カードの足す・進み具合・消す、仮説、テストカード、学びカード、チェックインの日付・相手、前提マップ、プレモーテム、ミニ実験、ストーリーボード） | `section`：`steps`・`hypothesis`・`test-card`・`learning`・`check-in`・`assumptions`・`premortem`・`experiment`・`storyboard` |
| `experiment_drafted` | ミニ実験の雛形を下書きに入れた | `method`：`interview-five`・`landing-page`・`concierge`・`paper-prototype` |
| `storyboard_exported` | ストーリーボードを画像で書き出した | なし |
| `check_in_scheduled` | カレンダー（.ics）を保存した・戻るリンクをコピーした | `via`：`ics`・`link` |
| `check_in_returned` | .ics やコピーしたリンク（`?checkin=1`）から戻った | なし |

成果画面のまとめマップが見られ、持ち出されたかを見るイベント：

| イベント | いつ | 値 |
| - | - | - |
| `outcome_map_viewed` | まとめマップが画面に入った（表示ごとに 1 度） | なし |
| `outcome_map_branch_opened` | 「ほかに出た…」の枝を開いた | `level`：`issue`・`hmw`・`idea` |
| `outcome_map_copied` | 「Markdown でコピー」でコピーできた（成果の盤面のつまみのコピーも同じ） | `format`：`markdown` |

フリーボードの枝の道具・投票モード・決定するモード・グループ・ペンが使われているかを見るイベント：

| イベント | いつ | 値 |
| - | - | - |
| `branch_tool_used` | 枝を伸ばした・つないだ・外した・並べ直した・兄弟の順を動かした・たたんだ・広げた | `action`：`grow`・`connect`・`disconnect`・`arrange`・`reorder`・`collapse`・`expand` |
| `free_board_vote_mode` | 右上の「タイマー・投票・決定」で投票モードに入った・抜けた | `action`：`enter`・`leave` |
| `free_board_decide_mode` | 右上の「タイマー・投票・決定」で決定するモードに入った・抜けた | `action`：`enter`・`leave` |
| `free_board_timer` | フリーボードの右上の「タイマー・投票・決定」でタイマーを始めた・1 分足した・一時停止・再開・リセットした | `action`：`start`・`extend`・`pause`・`resume`・`reset`。`minutes`（`start` のとき）：始めた長さ（分） |
| `free_board_group` | フリーボードで選んだ付箋をグループにした・グループを解いた | `action`：`group`・`ungroup` |
| `free_board_pen` | フリーボードのペンの種類・色・太さを変えた、消しゴムを選んだ、ペンの操作を取り消した | `action`：`kind`・`color`・`width`・`eraser`・`undo`。`kind`（`action` が `kind` のとき）：`pen`・`highlighter`。`via`：`click`・`key`（色や線の形・位置は送らない） |

フリーボードの文字・図形・線・矢印（#2148）と、盤面の画像・画面（#2164・#2182）が使われているかを見るイベント（色・位置・文字・ファイル名・中身は送らない）：

| イベント | いつ | 値 |
| - | - | - |
| `free_board_shape_added` | フリーボードに文字・図形・線・矢印を置いた（板がいっぱいで置けないときは数えない） | `kind`：`text`・`rect`・`ellipse`・`triangle`・`line`・`arrow` |
| `board_image_added` | 盤面に画像・画面を置けた（一度に持ち込んだ分をまとめて 1 件） | `entry`：`drop`（落とした）・`paste`（貼った）・`pick`（道具でファイルを選んだ）・`stitch`（Stitch の Code to Clipboard の貼り付けか zip。画面のコードを含むとき）、`count`：置いた枚数の帯 `1`・`2-4`・`5-plus` |
| `board_image_failed` | 置けなかった（その場に知らせを出したとき） | `entry`（同上）、`reason`：`format`（受けられない形式・読めない画像）・`limit`（板の上限）・`too-large`・`unavailable`・`failed`（送れなかった）・`figma`（Figma 用のコピーを貼った） |

完了後の盤面（成果から続けるキャンバス）で、次の道と AI への頼みが使われているかを見るイベント（渡した文・選んだ物の中身は送らない）：

| イベント | いつ | 値 |
| - | - | - |
| `decided_card_opened` | 完了した瞬間に出るカード（証明書）を開いた（画面ごとに 1 度） | `via`：`tear`（封を切った）・`skip`（飛ばした）・`reduced`（動きを減らす設定で最初から出た） |
| `decided_card_shared` | そのカードのシェアを押した | `to`：`sheet`（端末の共有シート）・`x`・`copy`・`save`、`cards`：`certificate`（証明書だけ）・`with-idea`（アイデアも一緒に） |
| `outcome_break_shown` | 完了後に「一区切り！」の札が出た（画面ごとに 1 度） | なし |
| `outcome_break_chosen` | 札で次の道を押した・閉じた | `path`：`take`（持って帰る）・`mockup`（モックアップを考える）・`prd`（PRD を作る・開く）・`close`（盤面を見る・×・Escape） |
| `board_ask_placed` | 頼む欄で「置く」を押した | `from`：`card`（AI のカードだけを選んで）・`picks`（付箋・画面・PRD などほかの物も選んで）・`root`（空いた AI の区画から、決めた内容の先に）、`count`（`root` 以外）：選んだ数の帯 `1`・`2-4`・`5-plus`、`kind`：`prompt`（AI に頼む）・`note`（文脈を足す） |
| `board_ask_run` | 「自分の Claude で実行」を押した | `from`：`placed`（ほかの物と一緒に置いた直後の入口）・`card`（選んだ回答待ちのカード） |
| `touch_screen_asked` | アイデアを選んで AI に頼むカードを置いた（触れる画面案の始まり） | `via`：`listening`（待ち受けている自分の AI へ、その場で）・`link`（Claude を開く入口を出した）・`sign-in`（ログインの入口を出した） |
| `touch_screen_answered` | アイデアから頼んだ自分のカードに、盤面を開いている間に返事が届いた | `shape`：`screen`（部品の画面）・`text`（文章のカードに落ちた） |
| `touch_screen_used` | 「使ってみる」で画面を触った（盤面を開くごと・カードごとに 1 度） | なし |
| `touch_screen_edited` | 画面案を直した（盤面を開くごと・カードごと・種類ごとに 1 度） | `what`：`text`（文）・`part`（足す・消す・並べ替え）・`ask-ai`（選んだ所を AI に頼んだ） |
| `touch_screen_to_prd` | 「企画書に入れる」を押して結果が返った | `result`：`added`・`updated`（前に入れた文を今の形にした）・`kept`（もう入っている）・`full`（入りきらない）・`denied`（成果を見られない・ログインが切れた）・`error`（送れなかった） |

```sql
-- 直近 7 日：完了後の盤面の次の道・頼む欄・図形・画像（運営チーム・確認用の端末を除く）
SELECT event,
  coalesce(toString(properties.path), toString(properties.from), toString(properties.kind), toString(properties.entry), '') AS kind,
  coalesce(toString(properties.count), toString(properties.reason), '') AS detail,
  count() AS n, count(DISTINCT distinct_id) AS people
FROM events
WHERE event IN ('outcome_break_shown', 'outcome_break_chosen', 'board_ask_placed', 'board_ask_run',
    'free_board_shape_added', 'board_image_added', 'board_image_failed')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
GROUP BY event, kind, detail
ORDER BY event, n DESC
```

触れる画面案が、頼む → 返る → 触る → 直す → 企画書に入れる、のどこまで進んだか：

```sql
-- 直近 7 日：触れる画面案（運営チーム・デモ・確認用の端末を除く）
SELECT event,
  coalesce(toString(properties.via), toString(properties.shape), toString(properties.what), toString(properties.result), '') AS kind,
  count() AS n, count(DISTINCT distinct_id) AS people
FROM events
WHERE event IN ('touch_screen_asked', 'touch_screen_answered', 'touch_screen_used', 'touch_screen_edited', 'touch_screen_to_prd')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
GROUP BY event, kind
ORDER BY event, n DESC
```

達成カード（完了した瞬間に出るアイデアのカード）が開かれ、シェアされているか：

```sql
-- 直近 7 日：達成カード。完了 → 開いた（開き方）→ シェア（行き先）
-- （端末ごとに数える。運営チーム・デモ・確認用の端末を除く）
SELECT event,
  coalesce(toString(properties.via), toString(properties.to), '') AS kind,
  count() AS n, count(DISTINCT distinct_id) AS people
FROM events
WHERE event IN ('room_completed', 'decided_card_opened', 'decided_card_shared')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
GROUP BY event, kind
ORDER BY event, n DESC
```

成果の PRD（盤面の PRD の札・横の欄・全画面）の入力欄で「/」の呼び出しが使われているか、どの項目が選ばれたか、表を広げているかを見るイベント（本文・入れた文は送らない）：

| イベント | いつ | 値 |
| - | - | - |
| `prd_slash_opened` | 「/」を打って一覧が開いた | なし |
| `prd_slash_selected` | 一覧の項目を選んだ（Enter・押す） | `item`：`heading-1`・`heading-2`・`heading-3`・`bullet`・`numbered`・`todo`・`quote`・`code`・`divider`・`table`（書式）、`issue`・`question`・`idea`（決めた課題・問い・アイデアを入れる）、`ask-ai`（自分の AI をつなぐ案内を開く） |
| `prd_table_extended` | 表の辺の「+」か、表の最後の行の Enter で行・列を足した | `direction`：`row`・`column` |

LP のどの場面まで見られたかを見るイベント（2026-12-21 から）。LP は画面全体ではなく中の枠でスクロールするので、`$pageleave` の `$prev_pageview_max_scroll_percentage` は使えない（`/` では全員 1.0 になる）。節に `data-analytics-section` の印を付け、`lib/analytics/landing-sections.ts` が IntersectionObserver で見る。場面の上の端が画面の上半分まで来たら「見た」とし、表示ごとに場面ごと 1 回だけ送る：

| イベント | いつ | 値 |
| - | - | - |
| `landing_section_viewed` | LP の場面が画面に入った | `section`：トップ（`/`・`/en`）は上から `hero`（1 画面目）・`flow`（1 画面目の続きの盤面。課題から決定まで）・`motto`・`grouping`・`why`（なぜ、いいアイデアが出るのか）・`outcomes`・`background`・`faq`・`closing`（締め）、`/yt` は `hero`・`footer`。`page`：`top`・`video` |

2027-01-01 の PR「LP の最初を 1 枚の盤面にする」で、トップの骨組みを替えた（`/en` も同じ）。本番に出た時刻は、この PR が入った [Release](https://github.com/engineer-first/idea-boost/releases) で確かめる。前後を比べるときは、その時刻で `timestamp` を分ける。A/B の `hero-copy-1` も止めずに続けているので、変種どうしは前後をまたいで比べてよいが、ボタンの率そのものは前後で分けて読む。

- `flow`：前は下の「使い方」の 5 場面、後は 1 画面目の続きの盤面の最初の場面に着いたとき。位置が違うので、前後の数を比べない。
- `start`：前は「使い方」の終わり、後は盤面の最後（決定の場面）のボタン。
- ほかの節とボタンは、印も数え方も同じ。

```sql
-- 直近 7 日：LP の場面ごとに、見た端末の数（運営チーム・デモ・確認用の端末を除く）
SELECT properties.page AS page, properties.section AS section,
  count(DISTINCT distinct_id) AS people
FROM events
WHERE event = 'landing_section_viewed'
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
  -- YouTube の保存時に来る Google の安全確認を除く（下の「Google の安全確認を除く」）
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE timestamp >= now() - INTERVAL 90 DAY
      AND (
        toString(properties.$raw_user_agent) LIKE '%Google-Safety%'
        OR (
          properties.utm_source = 'youtube'
          AND properties.$referring_domain = 'www.google.com'
          AND toFloat(properties.$screen_width) = 1920 AND toFloat(properties.$screen_height) = 1080
          AND toFloat(properties.$viewport_width) = 1366 AND toFloat(properties.$viewport_height) = 768
        )
      )
  )
GROUP BY page, section
ORDER BY page, people DESC
```

共有のリアクション・付箋のコメント・書き出しとヒントが使われているかを見るイベント（2026-12-21 から）。リアクションは匿名のままで、誰が押したか・誰の発表に向けたかは送らない。コメントとヒントは本文・入れた文を送らない：

| イベント | いつ | 値 |
| - | - | - |
| `sharing_reaction_sent` | 共有のステップでリアクションを押した。連打で大量に送らないよう、ステップごと・端末ごとに、最初の 1 回と、押した数の帯が変わったとき（2 回目・5 回目）だけ送る | `presses`：`1`・`2-4`・`5-plus`（そのステップでこの端末が押した数の帯）、`kind`：その時に押した種類（`like`・`clap`・`surprised`・`insight`・`question`）、`phase`：`1`・`2`・`3` |
| `note_comment_opened` | 付箋のコメントの欄を開いた（同じ付箋を開き直しても数えない） | `mode`：`read`（件数の印から読むために開いた）・`write`（コメントの道具で付箋を押すか、スマホ縦で付箋を長押しして「コメント」を押し、書くために開いた） |
| `note_comment_added` | 付箋にコメントを書いて送った | なし |
| `writing_hint_used` | 書くステップの書き出し・考えるヒントを押した | `hint`：`idea-starter`（アイデアの「書き出しを選ぶ」）・`hmw-starter`（問いの書き出しのテンプレート）・`hmw-character`（問いのヒントのキャラクター）。`action`：`pick`（書き出しを押した）・`open`（ヒントを開いた）・`word`（考え方のワードを選んだ）・`use`（この問いにした）。`starter`：書き出しの番号（`hint-1`〜`hint-5`・`template-1`〜`template-5`）か、ワードの種類（`enjoy`・`prevent` など。`features/hmw/logic/hmw-hints.ts` の `id`） |

```sql
-- 直近 7 日：リアクションを押した端末×ステップの数と、押した数の帯の分かれ方
-- （帯は端末×ステップごとに最後に届いた値。運営チーム・デモ・確認用の端末を除く）
SELECT max_band, count() AS device_steps
FROM (
  SELECT distinct_id, properties.$session_id AS session, properties.phase AS phase,
    argMax(properties.presses, timestamp) AS max_band
  FROM events
  WHERE event = 'sharing_reaction_sent'
    AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
  GROUP BY distinct_id, session, phase
)
GROUP BY max_band
ORDER BY device_steps DESC
```

```sql
-- 直近 7 日：コメント・書き出し・ヒントの使われ方（運営チーム・デモ・確認用の端末を除く）
SELECT event, coalesce(toString(properties.mode), toString(properties.hint), '') AS kind,
  coalesce(toString(properties.action), '') AS action,
  coalesce(toString(properties.starter), '') AS starter,
  count() AS n, count(DISTINCT distinct_id) AS people
FROM events
WHERE event IN ('note_comment_opened', 'note_comment_added', 'writing_hint_used')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
GROUP BY event, kind, action, starter
ORDER BY event, n DESC
```

ログインの画面で、どの入り方を押したか・入れたかを見るイベント（2026-12-21 から。名前・メールアドレスは送らない）：

| イベント | いつ | 値 |
| - | - | - |
| `login_method_chosen` | ログインの画面で入り方を押した | `method`：`google`・`guest` |
| `login_completed` | ゲストの名前を入れて入れた | `method`：`guest` |
| `login_failed` | ログインに失敗してログインの画面に戻った（エラーを出した） | なし |

Google で入れたかは、Google の画面を通って戻るのでブラウザ側で確かめられない。`login_method_chosen`（`google`）を送った端末が、後で `/login` 以外の画面（`/home` など）を見たかで数える：

```sql
-- 直近 7 日：ログインの画面を見た → 押した入り方 → 入れた（端末ごと。運営チーム・デモ・確認用の端末を除く）
SELECT
  uniqIf(distinct_id, event = '$pageview' AND properties.$pathname = '/login') AS saw_login,
  uniqIf(distinct_id, event = 'login_method_chosen' AND properties.method = 'google') AS chose_google,
  uniqIf(distinct_id, event = 'login_method_chosen' AND properties.method = 'guest') AS chose_guest,
  uniqIf(distinct_id, event = 'login_completed') AS guest_in,
  uniqIf(distinct_id, event = 'login_failed') AS failed,
  uniqIf(distinct_id, event = '$pageview' AND properties.$pathname = '/home') AS reached_home
FROM events
WHERE event IN ('$pageview', 'login_method_chosen', 'login_completed', 'login_failed')
  AND timestamp >= now() - INTERVAL 7 DAY
  AND coalesce(toString(properties.is_team), '') != 'true'
  AND coalesce(toString(properties.demo), '') != 'true'
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
```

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
  AND coalesce(toString(properties.demo), '') != 'true'
  -- 印を付ける前も含め、今 is_team が true の人のイベント
  AND distinct_id NOT IN (
    SELECT distinct_id FROM person_distinct_ids
    WHERE toString(person.properties.is_team) = 'true'
  )
  -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
  -- YouTube の保存時に来る Google の安全確認を除く（下の「Google の安全確認を除く」）
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE timestamp >= now() - INTERVAL 90 DAY
      AND (
        toString(properties.$raw_user_agent) LIKE '%Google-Safety%'
        OR (
          properties.utm_source = 'youtube'
          AND properties.$referring_domain = 'www.google.com'
          AND toFloat(properties.$screen_width) = 1920 AND toFloat(properties.$screen_height) = 1080
          AND toFloat(properties.$viewport_width) = 1366 AND toFloat(properties.$viewport_height) = 768
        )
      )
  )
```

2026-12-07 に本番のプロジェクトで実行し、文法が通ることと、印がまだ無い状態では件数が条件なしと同じ（273 件・83 人）になることを確かめた。

確認用のアクセス（エージェントや人が本番の画面を確かめるときに `?utm_source=agent-check` を付けて開く）も、端末（`distinct_id`）ごと除く。
`utm_source` は流入したページのイベントにしか付かず、同じ端末の後の操作（2026-12-14 の診断では `branch_tool_used` の 41 件中 11 件）には付かないため、イベント単位で `utm_source` を見るだけでは混ざる。人の数を数える SQL には、どれも次の条件を足している。
UA に `Electron` を含む端末も除く。Orca 内蔵ブラウザ（AI の確認）で、`utm_source=agent-check` を付け忘れた分が人の数字に混ざるため（2026-12-21 からの `/login` の閲覧 14 件のうち 9 件がこれだった）。

```sql
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
      AND timestamp >= now() - INTERVAL 90 DAY
  )
```

### Google の安全確認を除く

YouTube の概要欄を保存すると、貼ったリンクを Google の安全確認が開き、`/yt` の訪問に混ざる（2026-12-24 10:07〜10:09 の 44 件・44 端末。押した記録は 0 件）。`/yt`・YouTube・画面閲覧・LP の場面の SQL には、次の条件を足している。

```sql
  AND distinct_id NOT IN (
    SELECT DISTINCT distinct_id FROM events
    WHERE timestamp >= now() - INTERVAL 90 DAY
      AND (
        toString(properties.$raw_user_agent) LIKE '%Google-Safety%'
        OR (
          properties.utm_source = 'youtube'
          AND properties.$referring_domain = 'www.google.com'
          AND toFloat(properties.$screen_width) = 1920 AND toFloat(properties.$screen_height) = 1080
          AND toFloat(properties.$viewport_width) = 1366 AND toFloat(properties.$viewport_height) = 768
        )
      )
  )
```

UA に `Google-Safety` と名乗るのは 10 件だけで、残りの 34 件はふつうの Chrome の UA で来る。34 件は「`utm_source=youtube` なのに参照元が [www.google.com」「画面](http://www.google.com」「画面) 1920×1080 に表示域 1366×768」がすべてそろっていた。どちらか片方だけでは、Google のアプリからリンクを開いた人や、窓を小さくした人を巻き込むので、全部そろったときだけ除く。2026-12-28 に過去 90 日で当たったのは、この 44 端末だけだった。

計測が届くかを確かめるときは、Orca 内蔵ブラウザか普段のブラウザで操作する。Playwright などの自動操作のブラウザ（`navigator.webdriver` が `true`、または UA に `HeadlessChrome`）のイベントは、posthog-js が bot とみなして送る前に捨てるため、作りが正しくても 0 件になる（コンソールに `Events are being dropped because the user agent looks like a bot` と出る）。送ったイベントは数秒〜数分で読める。

## リンクカードの A/B

X などに貼るリンク（トップ・`/guides` の一覧と各記事、`/en/guides` も）で、カードの画像を比べる。カードは URL ごとに 1 回取られて覚えられるので、訪問者ごとではなく貼るリンクで分ける。

- 貼るリンク：`https://ideaboost.dev/?utm_source=x&utm_content=og-b`（`og-<id>` の `<id>` がカード）。パラメータなし・一覧にない値は既定のカード。正規 URL はパラメータなしのまま。記事は `https://ideaboost.dev/guides/crazy-8s?utm_source=x&utm_content=og-d` のように、記事の URL に同じパラメータを付ける。
- 足すとき：画像（1200×630）を `public/brand/share/<id>.png` に置き、`lib/share-image.ts` の `SHARE_CARDS` に 1 行足す。既定を替えるときは `DEFAULT_SHARE_CARD`。古い画像と行は、そのリンクが出回っている間は消さない。
- 比べ方：`utm_content` は流入したページのイベントにしか付かないので、`og-*` で来た端末（`distinct_id`）ごとに、後の `cta_clicked`・`room_create_submitted` を数える（下の SQL）。

```sql
-- 直近 30 日：カードごとの 訪問 → ボタン → ルーム作成（端末の数。運営チームの端末を除く）
WITH visits AS (
  SELECT distinct_id, argMin(properties.utm_content, timestamp) AS card
  FROM events
  WHERE event = '$pageview' AND startsWith(toString(properties.utm_content), 'og-')
    AND timestamp >= now() - INTERVAL 30 DAY
    -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
    AND distinct_id NOT IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
        AND timestamp >= now() - INTERVAL 90 DAY
    )
  GROUP BY distinct_id
)
SELECT visits.card AS card,
  uniq(visits.distinct_id) AS visited,
  uniqIf(e.distinct_id, e.event = 'cta_clicked') AS clicked,
  uniqIf(e.distinct_id, e.event = 'room_create_submitted') AS created
FROM visits
LEFT JOIN (
  SELECT distinct_id, event FROM events
  WHERE event IN ('cta_clicked', 'room_create_submitted')
    AND timestamp >= now() - INTERVAL 30 DAY
    AND coalesce(toString(properties.is_team), '') != 'true'
    AND coalesce(toString(properties.demo), '') != 'true'
) AS e ON e.distinct_id = visits.distinct_id
WHERE visits.distinct_id NOT IN (
  SELECT distinct_id FROM person_distinct_ids
  WHERE toString(person.properties.is_team) = 'true'
)
GROUP BY card
ORDER BY card
```

## LP の A/B

トップ（`/`）の 1 画面目などを訪問者ごとに出し分け、変種ごとに 訪問 → ボタン → ルーム作成 を比べる。

- 仕組み：アプリの Worker（`workers/lib/landing-test.ts`）が初めての訪問者に変種を同じ割合で選び、Cookie `ib_lp`（`<テスト>.<変種>`、90 日）で覚えて同じ人に同じ変種を出す。画面へはヘッダーで渡してサーバーで描くので、読み込み後に文字が入れ替わらない。公開ページのキャッシュは変種ごとに分ける。
- 検索・AI：クローラー・リンクのプレビュー取得・Lighthouse など（User-Agent で判定）、ログイン中の人、`/en` には変種を付けず今の LP を返す。替えるのは画面の文言だけで、title・description・構造化データ・llms.txt・リンクカードは変えない。
- 計測：ブラウザの計測が Cookie を読み、`lp_test`・`lp_variant` を super property として最初の `$pageview` から全イベントに載せる。PostHog のフィーチャーフラグ・実験は使わない（フラグの取得を待つと 1 画面目が遅れるかちらつき、サーバーで取ると毎回 PostHog への往復が要るため）。費用は増えない。
- 始めるとき：`contracts/landing-test.ts` の `LANDING_TEST.variants` に変種の名前を足し、`features/landing/logic/landing-variants.ts` の `LANDING_VARIANTS` に中身（今は 1 画面目の見出し `hero`）を書く。コピー以外を比べるときは `LandingVariant` に項目を足して `LandingView` で読む。別のテストに替えるときは `LANDING_TEST.id` も替える。変種が 1 つ（対照だけ）なら何もしない。
- 数えるのは `/` を読み込んで計測が始まった訪問。ほかのページから画面内の移動で `/` に来た訪問には変種が載らない（偏りは出ず、数が少し減るだけ）。
- 判定の目安（4 変種のとき）：訪問は週 50 人ほどなので、各変種は週 12 人ほど。各変種 50 人（約 4 週）たったら、ボタンの率が対照の半分に届かない挑戦者を外す（対照のボタンが 10 人に満たないうちは偶然の差が大きいので、外さずに待つ）。残りで続け、各 150 人ほど集まっても対照の 2 倍ほどの差が続く挑戦者を勝ちとし、差が小さければ決めずに次の案へ替える。
- 途中で外すとき：`LANDING_TEST.variants` と `LANDING_VARIANTS` から、その変種を 1 件ずつ消す（`id` は替えない）。その変種を覚えている人は対照に戻り、Cookie も対照に書き直される。残りの挑戦者には混ざらず、上の SQL は最初の訪問の変種で数えるので、外した変種の数もそのまま残る（外した後に対照を見て押した人も外した変種に入るので、外した後の数は比べない）。挑戦者が 0 になれば（対照だけ）テストは止まる。
- 今のテスト：`hero-copy-1`（2026-12-14〜）。`control`（今のコピー「使われるアイデアの、見つけ方。」）、`meeting`「アイデアが出ない会議に。」、`ai-together`「AI と人で、アイデアを出し合う。」、`design-sprint`「デザインスプリント アプリでやろう。」の 4 つを 4 分の 1 ずつ。

```sql
-- テストごと・変種ごとの 訪問 → ボタン → ルーム作成（端末の数。運営チームの端末を除く）
WITH visits AS (
  SELECT distinct_id, argMin(toString(properties.lp_variant), timestamp) AS variant
  FROM events
  WHERE event = '$pageview' AND properties.$pathname = '/'
    AND toString(properties.lp_test) = 'hero-copy-1'
    AND coalesce(toString(properties.is_team), '') != 'true'
    AND coalesce(toString(properties.demo), '') != 'true'
    -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
    AND distinct_id NOT IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
    )
  GROUP BY distinct_id
)
SELECT visits.variant AS variant,
  uniq(visits.distinct_id) AS visited,
  uniqIf(e.distinct_id, e.event = 'cta_clicked') AS clicked,
  uniqIf(e.distinct_id, e.event = 'room_create_submitted') AS created
FROM visits
LEFT JOIN (
  SELECT distinct_id, event FROM events
  WHERE event IN ('cta_clicked', 'room_create_submitted')
    AND toString(properties.lp_test) = 'hero-copy-1'
    AND coalesce(toString(properties.is_team), '') != 'true'
    AND coalesce(toString(properties.demo), '') != 'true'
) AS e ON e.distinct_id = visits.distinct_id
WHERE visits.distinct_id NOT IN (
  SELECT distinct_id FROM person_distinct_ids
  WHERE toString(person.properties.is_team) = 'true'
)
GROUP BY variant
ORDER BY variant
```

## 動画から来た人（/yt）

動画の概要欄・固定コメントには、動画から来た人専用の入口 `/yt` を貼る。検索には出さず（noindex）、sitemap と llms.txt にも載せない。

- 貼るリンク：`https://ideaboost.dev/yt?utm_source=youtube&utm_medium=video&utm_campaign=<動画の名前>`。`utm_campaign` は動画ごとに変える（例：`review-2026-12`）。声や画面で伝えるときは `ideaboost.dev/yt` だけでよい（utm が無くても、パスで数えられる。下の SQL では `(なし)` の行になる）。
- 数え方：utm は流入したページのイベントにしか付かないので、`/yt` を見た端末（`distinct_id`）ごとに後のイベントへつなぐ。「デモを見る」で始めた分は `demo` の列に分け、`created`・`completed` には入れない。
- 別の端末で続きをした人（スマホで見て、PC で作った人）はつながらないので、`created` は実際より少なめに出る。
- トップの A/B には混ざらない。変種は `/` を開いたときだけ選ばれ、`/yt` からトップへのリンクは置いていない（前にトップを見た人が `/yt` で押した分は、どの変種にも同じように入る）。

```sql
-- 直近 30 日：動画ごとの 訪問 → 押した → デモ → 作成 → 完了（端末の数。運営チームの端末を除く）
WITH visits AS (
  SELECT distinct_id, min(timestamp) AS first_at,
    coalesce(nullIf(argMin(coalesce(toString(properties.utm_campaign), ''), timestamp), ''), '(なし)') AS campaign
  FROM events
  WHERE event = '$pageview' AND properties.$pathname = '/yt'
    AND timestamp >= now() - INTERVAL 30 DAY
    AND coalesce(toString(properties.is_team), '') != 'true'
    -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
    AND distinct_id NOT IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
        AND timestamp >= now() - INTERVAL 90 DAY
    )
    -- YouTube の保存時に来る Google の安全確認を除く（下の「Google の安全確認を除く」）
    AND distinct_id NOT IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE timestamp >= now() - INTERVAL 90 DAY
        AND (
          toString(properties.$raw_user_agent) LIKE '%Google-Safety%'
          OR (
            properties.utm_source = 'youtube'
            AND properties.$referring_domain = 'www.google.com'
            AND toFloat(properties.$screen_width) = 1920 AND toFloat(properties.$screen_height) = 1080
            AND toFloat(properties.$viewport_width) = 1366 AND toFloat(properties.$viewport_height) = 768
          )
        )
    )
  GROUP BY distinct_id
)
SELECT visits.campaign AS campaign,
  uniq(visits.distinct_id) AS visited,
  uniqIf(e.distinct_id, e.kind = 'start' AND e.timestamp >= visits.first_at) AS pressed_start,
  uniqIf(e.distinct_id, e.kind = 'demo' AND e.timestamp >= visits.first_at) AS demo,
  uniqIf(e.distinct_id, e.kind = 'created' AND e.timestamp >= visits.first_at) AS created,
  uniqIf(e.distinct_id, e.kind = 'completed' AND e.timestamp >= visits.first_at) AS completed
FROM visits
LEFT JOIN (
  SELECT distinct_id, timestamp,
    multiIf(
      event = 'cta_clicked' AND properties.page = 'video' AND properties.cta = 'start', 'start',
      event = 'room_create_submitted' AND properties.start = 'demo', 'demo',
      coalesce(toString(properties.demo), '') = 'true', 'other',
      event = 'room_create_submitted', 'created',
      event = 'room_completed', 'completed',
      'other'
    ) AS kind
  FROM events
  WHERE event IN ('cta_clicked', 'room_create_submitted', 'room_completed')
    AND timestamp >= now() - INTERVAL 30 DAY
    AND coalesce(toString(properties.is_team), '') != 'true'
) AS e ON e.distinct_id = visits.distinct_id
WHERE visits.distinct_id NOT IN (
  SELECT distinct_id FROM person_distinct_ids
  WHERE toString(person.properties.is_team) = 'true'
)
GROUP BY campaign
ORDER BY visited DESC
```

## YouTube から来た人（トップと /yt）

外部の YouTube 動画の概要欄にはトップの URL が utm なしで貼られることがある。トップ（`/`）に YouTube から来た人（参照元が youtube.com・youtu.be・Android の YouTube アプリ、または `utm_source=youtube`）には、1 画面目の付箋の代わりに `/yt` と同じ「今すぐ試す」「1人でデモを見る」を出す。

- 見分けるのはアプリの Worker（`workers/lib/landing-test.ts`）。クローラー・ログイン中の人・`/en` には出さない。見出し・title・description・構造化データは変えない。
- トップの A/B には入れない（新しく変種を選ばず、Cookie も渡さない）。前に A/B の変種を見た人が YouTube から来たときは、その訪問にも前の変種が載る。
- 参照元を送らないブラウザやアプリから来た人は見分けられず、今までどおりのトップになり、下の数にも入らない。
- 「1人でデモを見る」は `/demo?solo` を開き、ログイン・名前・テーマを挟まずにデモのルームを作る（ログインしていない人はゲストになる）。パスは `/demo` のままなので、下の SQL も `/yt` の SQL も変わらない。デモの終わりの「自分のテーマで試す」はホームへ進むので、そこで作った分は `created` に入る。
- デモを開いた人は `/demo` の閲覧で数える。作成と決定（`room_completed`。最後の案が決まり、成果が公開された）からはデモを除く。新しいイベントは足していない。

```sql
-- 直近 30 日：YouTube から来た人 → デモを開いた → ルームを作った → 決定まで行った（端末の数。運営チームの端末を除く）
WITH visits AS (
  SELECT distinct_id, min(timestamp) AS first_at,
    argMin(toString(properties.$pathname), timestamp) AS entry
  FROM events
  WHERE event = '$pageview'
    AND (
      match(toString(properties.$referring_domain), '^((www|m)\\.)?youtube\\.com$|^youtu\\.be$|^com\\.google\\.android\\.youtube$')
      OR properties.utm_source = 'youtube'
    )
    AND timestamp >= now() - INTERVAL 30 DAY
    AND coalesce(toString(properties.is_team), '') != 'true'
    -- 確認用のアクセス（utm_source=agent-check で来た端末と、UA に Electron を含む Orca 内蔵ブラウザ）は、その端末の後の操作ごと除く
    AND distinct_id NOT IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE (properties.utm_source = 'agent-check' OR toString(properties.$raw_user_agent) LIKE '%Electron%')
        AND timestamp >= now() - INTERVAL 90 DAY
    )
    -- YouTube の保存時に来る Google の安全確認を除く（下の「Google の安全確認を除く」）
    AND distinct_id NOT IN (
      SELECT DISTINCT distinct_id FROM events
      WHERE timestamp >= now() - INTERVAL 90 DAY
        AND (
          toString(properties.$raw_user_agent) LIKE '%Google-Safety%'
          OR (
            properties.utm_source = 'youtube'
            AND properties.$referring_domain = 'www.google.com'
            AND toFloat(properties.$screen_width) = 1920 AND toFloat(properties.$screen_height) = 1080
            AND toFloat(properties.$viewport_width) = 1366 AND toFloat(properties.$viewport_height) = 768
          )
        )
    )
  GROUP BY distinct_id
)
SELECT visits.entry AS entry,
  uniq(visits.distinct_id) AS visited,
  uniqIf(e.distinct_id, e.kind = 'demo' AND e.timestamp >= visits.first_at) AS opened_demo,
  uniqIf(e.distinct_id, e.kind = 'created' AND e.timestamp >= visits.first_at) AS created,
  uniqIf(e.distinct_id, e.kind = 'decided' AND e.timestamp >= visits.first_at) AS decided
FROM visits
LEFT JOIN (
  SELECT distinct_id, timestamp,
    multiIf(
      event = '$pageview' AND properties.$pathname = '/demo', 'demo',
      coalesce(toString(properties.demo), '') = 'true', 'other',
      event = 'room_create_submitted', 'created',
      event = 'room_completed', 'decided',
      'other'
    ) AS kind
  FROM events
  WHERE event IN ('$pageview', 'room_create_submitted', 'room_completed')
    AND timestamp >= now() - INTERVAL 30 DAY
    AND coalesce(toString(properties.is_team), '') != 'true'
) AS e ON e.distinct_id = visits.distinct_id
WHERE visits.distinct_id NOT IN (
  SELECT distinct_id FROM person_distinct_ids
  WHERE toString(person.properties.is_team) = 'true'
)
GROUP BY entry
ORDER BY visited DESC
```

## UTM の付け方

アイデアのカードから貼られるリンクには `utm_source`（`x`・`share-sheet`）・`utm_medium=social`・`utm_campaign=decided-card` が付く。共有シートの先でどのアプリを選んだかは分からない。

施策ごとに `utm_source`（例：`youtube`・`x`・`note`・`hackathon`）と `utm_campaign`（例：`kobe-student-hack-2027`）を LP の URL に付ける。決まりは #1043 で決める。
