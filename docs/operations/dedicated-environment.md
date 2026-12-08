# 企業ごとの専用環境

企業が社内で Idea Boost を使うときに、ideaboost.dev とは別の環境を、同じコードで立てる手順。
企業の Cloudflare アカウントに、アプリ（Next）の Worker・API の Worker・D1 を置く。
会社（テナント）の概念はスキーマに無いため、**1 社 = 1 環境** で分ける。

環境ごとに次の 3 つの設定（wrangler の `vars`）で、ideaboost.dev とは違う動きにできる。
設定しない環境は ideaboost.dev と同じ動きになる。読み方の正本は
[contracts/deployment-settings.ts](../../contracts/deployment-settings.ts)。

| 設定（vars）                            | 置く Worker  | 効き方                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPERATOR_OUTCOME_ACCESS=disabled`      | API とアプリ | 運営が成果を読まない。RoomDO から D1 へ共有成果・進行記録の**本文**を写さない（期限の行だけ残し、既に写した本文は次の利用で消す）。運営向けの閲覧 API（`/api/shared-outcomes`・成果の書き出し `/api/admin/outcomes/export`、`shared_outcomes:read`）は権限があっても 404。管理画面は共有成果への入口を出さず、`/shared-outcomes` は運営が見られない設定であることを表示する。管理の概要（`/admin`）は本文を含まない件数と曜日・時間帯だけを出す。プライバシーページ（`/privacy`）は運営の閲覧を書かない文面に変わる。完了ルームの本人向けの見返しは残る。成果画面の「次の一歩」はこの設定によらず D1 へ写さない |
| `AI_FEATURES=disabled`                  | API とアプリ | 整理のステップの「AI でグループ分け」と、成果画面と過去の成果の AI（採用案を次に進める）を出さない。AI を使わない「次の一歩」（担当・仮説・前提マップ・プレモーテム・ミニ実験の手書きの雛形・ストーリーボード・テストカード・チェックイン）は残る。AI の API（`/api/completed-rooms/:id/reflection`）は 403。RoomDO も AI を呼ばない（グループ分けの準備要求には「使えない」を返す）                                                                                                                                                                                                                            |
| `VOICE_INPUT=disabled`                  | アプリ       | マイ付箋の入力欄にマイク（声で書く）を出さない。音声入力は既定で出すが、端末内で日本語を認識できるブラウザ（PC の Chrome）でだけ出し、音声をサーバーや外部へ送らない。プライバシーページ（`/privacy`）の音声入力の説明も出さない                                                                                                                                                                                                                                                                                                                                                                                |
| `ALLOWED_EMAIL_DOMAINS=a.co.jp,b.co.jp` | API とアプリ | 社内ドメインだけ入れる。ゲストを出さず作らない。Google ログインは、メールのドメインと組織（id_token の `hd`）の両方が一覧にあるときだけ通す。Google の選択画面は `hd` で絞る（1 ドメインならそのドメイン、複数なら `*`）。API はログイン確定と、セッションを使うすべての操作（参加・作成・接続など）で確かめる                                                                                                                                                                                                                                                                                                  |

入室・保存期間・接続元を絞る次の 3 つも、同じく `vars` で設定する。詳しい効き方と即時削除の手順は[入室・保存期間・接続元の設定](access-controls.md)。

| 設定（vars）                   | 既定（未設定） | 置く Worker  | 効き方                                                                                        |
| ------------------------------ | -------------- | ------------ | --------------------------------------------------------------------------------------------- |
| `INVITE_CODE_MAX_AGE_HOURS=24` | 期限なし       | API          | ルームを作ってからこの時間を過ぎた招待コード・URL では新しく入れない                          |
| `OUTCOME_RETENTION_DAYS=30`    | `180`          | API とアプリ | 共有成果・進行記録・完了ルームを残す日数（`0`・`30`・`90`・`180`）。`/privacy` の日数も変わる |
| `IP_ALLOWLIST=203.0.113.0/24`  | 制限なし       | API とアプリ | CIDR の外からの画面・API・WebSocket を 403 で止める                                           |

- `disabled` 以外の書き間違い（`off`・`false` など）も止める側に倒す。有効にしたいときは消すか `enabled` にする。
- `ALLOWED_EMAIL_DOMAINS` はサブドメインを含めない。`example.co.jp` で `sub.example.co.jp` は入れない。必要なら両方書く。
  値があるのに読めるドメインが 1 つも無いときは、誰も入れない。
- 組織が管理しない個人の Google アカウントは、会社のメールで作られていても `hd` が無いため入れない。
- 設定は **API とアプリの両方** に置く。API だけだと画面に AI ボタンやゲストの入口が出たまま（押すと失敗する）、
  アプリだけだとサーバー側で止まらない。

### 運営者名と問い合わせ窓口

専用環境では導入企業が運営者になる。保存とプライバシー（`/privacy`）・利用規約（`/terms`）・セキュリティ（`/security`）に出す運営者名と問い合わせ窓口を、**アプリの Worker** の `vars` で差し替える。設定しない項目は ideaboost.dev の値（「Idea Boost 運営チーム（ギリ学生）」と Google フォーム）のまま。読み方の正本は [features/landing/logic/site-operator.ts](../../features/landing/logic/site-operator.ts)。

| 設定（vars）             | 例                              | 効き方                                                                                                       |
| ------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `OPERATOR_NAME`          | `株式会社アクメ 情報システム部` | 運営者名                                                                                                     |
| `OPERATOR_CONTACT_URL`   | `https://intra.acme.co.jp/help` | 問い合わせ窓口のリンク先。`https:` か `mailto:` だけ使え、それ以外や読めない値は既定の Google フォームに戻す |
| `OPERATOR_CONTACT_LABEL` | `情報システム部（メール）`      | 窓口のリンクの文字。省くと「お問い合わせ窓口」。`OPERATOR_CONTACT_URL` が使えるときだけ効く                  |

- 運営者名と窓口は**両方**設定する。片方だけだと、企業の名前で ideaboost.dev の窓口を案内するなど、食い違った表示になる。
- 3 つのページは実行時の `vars` を読むため、毎回描く（`force-dynamic`）。API の Worker には置かなくてよい。
- 差し替わるのは名前と窓口だけで、利用規約の条文（運営者による共有成果の閲覧・分析、AI の処理など）は ideaboost.dev 向けのまま、導入企業の名義で読まれる。`OPERATOR_OUTCOME_ACCESS`・`AI_FEATURES` を止める環境では、規約の条件を企業との契約で上書きすることを先に取り決める。
- `/security` は、運営者名か上の 3 つの設定、または[入室・保存期間・接続元の設定](access-controls.md)（`INVITE_CODE_MAX_AGE_HOURS`・`OUTCOME_RETENTION_DAYS`・`IP_ALLOWLIST`）が ideaboost.dev と違う環境で、冒頭に「この環境の設定」を出し、本文が共用の環境の説明であることを示す。これらの設定はアプリの Worker の `vars` にも置く。

### 止めないもの・残るもの

- RoomDO の中には共有成果・進行記録が保存期限（`OUTCOME_RETENTION_DAYS`、既定 180 日）まで残る。ルームの進行と本人向けの見返しに使う。
  Cloudflare アカウントの管理者は Worker を書き換えれば読めるため、「誰も読めない」ではなく「運営向けの保存と閲覧の機能が無い」。
- D1 の `shared_outcomes` 行（ルーム ID・期限・利用日時・公開状態）と `completed_room_viewers`（見返せるアカウント ID）は残る。
- 意見（`/feedback`）は参加者が自分で送るもので、`feedback:read` の閲覧は止めない。
- Workers Logs には本文を出していない（ルーム ID 等だけ）。
- 利用規約（`/terms`）とセキュリティ（`/security`）の条文・説明は ideaboost.dev 向けのままで、設定では切り替わらない（運営者による共有成果の閲覧・AI の処理の条文が残る）。専用環境では企業との契約で条件を決め、文面の出し分けは別途対応する。運営者名と問い合わせ窓口だけは、下の「運営者名と問い合わせ窓口」の設定で差し替えられる。

## 用意するもの

| どこで                                            | 何をする                                                                                              |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 企業の Cloudflare の画面                          | アカウントと、環境を置くドメイン（ゾーン）を用意し、作業者を Workers・D1 の編集ができるメンバーにする |
| 企業の Google Cloud Console                       | OAuth クライアント（ウェブ アプリケーション）を作る                                                   |
| 作業端末（Mac mini など、リポジトリを置いた端末） | 設定ファイルを作り、`wrangler` で D1 の作成・secret・deploy をする                                    |

作業端末では `develop` の最新を取得し、`npm ci` を済ませておく。

## 手順

以下、企業名を `acme`、ドメインを `ideaboost.acme.co.jp`、Cloudflare アカウント ID を `<ACCOUNT_ID>` とする。

### 1. Cloudflare に作業端末からログインする（作業端末で）

```sh
npx wrangler login      # 企業の Cloudflare アカウントのメンバーとしてログイン
npx wrangler whoami     # 一覧に企業のアカウント ID があることを確かめる
```

### 2. D1 を作る（作業端末で）

```sh
CLOUDFLARE_ACCOUNT_ID=<ACCOUNT_ID> npx wrangler d1 create idea-boost-acme-lobby --location apac
```

`--location apac` は D1 をアジア太平洋に置く希望（配置ヒント）。D1 の場所は作成時にしか選べず後から変えられないので、必ず付ける。付け忘れたらデータを入れる前に作り直す。ヒントは保証ではない（[データの置き場所](data-location.md)）。ルームと参加状況（Durable Objects）は、コードが `apac-ne` のヒントを渡すので設定は要らない。

リポジトリの `wrangler.jsonc` は ideaboost.dev のアカウント ID を持つため、`CLOUDFLARE_ACCOUNT_ID` で企業のアカウントを指定する（指定しないと ideaboost.dev 側に作られるか、権限が無く失敗する）。

表示された `database_id` を控える。Cloudflare の画面（Storage & Databases → D1）にも出る。

### 3. 設定ファイルを作る（作業端末で）

本番の設定をコピーし、企業用に書き換える。コピー先は元と同じディレクトリに置く（`main`・`migrations_dir` が相対パスのため）。
`*.dedicated.jsonc` は `.gitignore` 済みで、コミットされない（企業のアカウント ID・ドメインを公開リポジトリに残さない）。控えは企業ごとに 1Password 等へ保管する。

```sh
cp workers/wrangler.jsonc workers/wrangler.acme.dedicated.jsonc
cp wrangler.jsonc wrangler.acme.dedicated.jsonc
```

`workers/wrangler.acme.dedicated.jsonc`（API）で変えるところ：

```jsonc
{
  "name": "idea-boost-acme-api",
  "account_id": "<ACCOUNT_ID>",
  // 独自ドメイン以外の公開入口（*.workers.dev と Preview URL）を閉じる
  "workers_dev": false,
  "preview_urls": false,
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "idea-boost-acme-lobby",
      "database_id": "<手順2の database_id>",
      "migrations_dir": "migrations",
    },
  ],
  "vars": {
    "OPERATOR_OUTCOME_ACCESS": "disabled",
    "AI_FEATURES": "disabled",
    "ALLOWED_EMAIL_DOMAINS": "acme.co.jp",
  },
  // durable_objects・migrations・ratelimits・ai・triggers は本番のまま残す
}
```

`wrangler.acme.dedicated.jsonc`（アプリ）で変えるところ：

```jsonc
{
  "name": "idea-boost-acme-app",
  "account_id": "<ACCOUNT_ID>",
  "workers_dev": false,
  "preview_urls": false,
  "vars": {
    "NEXT_PUBLIC_SITE_URL": "https://ideaboost.acme.co.jp",
    "OPERATOR_OUTCOME_ACCESS": "disabled",
    "AI_FEATURES": "disabled",
    "ALLOWED_EMAIL_DOMAINS": "acme.co.jp",
    "OPERATOR_NAME": "株式会社アクメ 情報システム部",
    "OPERATOR_CONTACT_URL": "https://intra.acme.co.jp/help",
  },
  "services": [{ "binding": "API_WORKER", "service": "idea-boost-acme-api" }],
  "routes": [
    {
      "pattern": "ideaboost.acme.co.jp",
      "zone_name": "acme.co.jp",
      "custom_domain": true,
    },
  ],
}
```

3 つの設定は必要なものだけ書く。両方のファイルで同じ値にする。

### 4. Google の OAuth クライアントを作る（企業の Google Cloud Console で）

1. 「API とサービス」→「OAuth 同意画面」で、ユーザーの種類を **内部** にする（Workspace の組織内だけに出す）。
2. 「認証情報」→「認証情報を作成」→「OAuth クライアント ID」→ 種類は「ウェブ アプリケーション」。
3. 「承認済みのリダイレクト URI」に `https://ideaboost.acme.co.jp/auth/callback` を入れる。
4. 表示されたクライアント ID とクライアント シークレットを控える（秘密として扱い、文書や Git に残さない）。

### 5. secret を入れる（作業端末で）

`SESSION_SECRET` は API とアプリで同じ値にする。32 バイト以上のランダム値を新しく作り、ideaboost.dev と使い回さない。

```sh
openssl rand -base64 48   # 出た値を次の 2 回で入力する
npx wrangler secret put SESSION_SECRET --config workers/wrangler.acme.dedicated.jsonc
npx wrangler secret put SESSION_SECRET --config wrangler.acme.dedicated.jsonc
npx wrangler secret put GOOGLE_CLIENT_ID --config wrangler.acme.dedicated.jsonc
npx wrangler secret put GOOGLE_CLIENT_SECRET --config wrangler.acme.dedicated.jsonc
```

Worker がまだ無いと聞かれたら、作成に同意する。

### 6. D1 の migration と deploy（作業端末で）

API → アプリの順に出す（アプリは API の Worker 名をサービスバインディングで参照する）。

```sh
npx wrangler d1 migrations apply DB --remote --config workers/wrangler.acme.dedicated.jsonc
npm run gen:room-do-migrations
npx wrangler deploy --config workers/wrangler.acme.dedicated.jsonc
NEXT_PUBLIC_SITE_URL=https://ideaboost.acme.co.jp npx opennextjs-cloudflare build --config wrangler.acme.dedicated.jsonc
npx wrangler deploy -c wrangler.acme.dedicated.jsonc
```

`NEXT_PUBLIC_*` は build 時に画面へ埋め込まれ、`.env.local` の値（`NEXT_PUBLIC_SITE_URL=http://localhost:3000`・`NEXT_PUBLIC_ENABLE_DEV_AUTH`・`NEXT_PUBLIC_API_WORKER_URL` など）も読まれる。build は `.env.local` の無い checkout（例：`git worktree add` した作業用ディレクトリ）で行い、`NEXT_PUBLIC_SITE_URL` は上のように専用ドメインを渡す。混ざると Google ログインの戻り先が localhost になる。利用分析（PostHog）を送りたくない環境では `NEXT_PUBLIC_POSTHOG_KEY` を設定しない（送信しない）。

### 7. 確かめる（ブラウザと Cloudflare の画面で）

1. `https://ideaboost.acme.co.jp/api/health` が `{"ok":true}` を返す。
2. `/login` にゲストの入口が無く、Google の選択画面が組織のアカウントに絞られる。組織外のアカウントで入るとログイン画面に戻る。
3. 組織のアカウントでルームを作って完了まで進め、成果画面に AI が無く「次に試すこと」が出る。
4. `/privacy` が「運営者は共有成果を閲覧しません」の文面になる。
5. Cloudflare の画面（D1 → `idea-boost-acme-lobby` → Console）で
   `SELECT COUNT(*) FROM shared_outcomes WHERE snapshot_json IS NOT NULL;` と
   `SELECT COUNT(*) FROM progress_history_snapshots;` が 0 になる。

## 更新するとき

コードの更新は、ideaboost.dev へ公開した版と同じ `develop`（または `release`）を取得して、手順 6 を繰り返す。
環境の数だけ deploy と migration を回す必要がある（自動の Deploy ワークフローは ideaboost.dev だけを出す）。
設定（vars）を変えるときは、2 つの設定ファイルを直して手順 6 の deploy をやり直す。

## 関連

- 招待コードの照会・参加・参加先の準備は、アカウントごとに 1 分 30 回まで（`ratelimits` の `INVITE_CODE_RATE_LIMITER`）。どの環境でも同じ。Cloudflare の Rate Limiting は拠点（データセンター）ごとの概算で、厳密な上限ではない。総当たりを遅くするためのもの。
- 本番の閲覧権限の付け方は[認証と権限付与](access.md)。`OPERATOR_OUTCOME_ACCESS=disabled` の環境では `shared_outcomes:read` を付けても閲覧できない。
- 共有成果の保存と削除は[共有成果](shared-outcomes.md)。
- IP 制限は `IP_ALLOWLIST` でかけられる（[設定](access-controls.md)）。コードを変えずに Cloudflare の画面でゾーンに WAF・Access をかけてもよい。`*.workers.dev` と Preview URL を閉じていないと、そこから迂回できるため、手順 3 の `workers_dev: false`・`preview_urls: false` を必ず入れる。
