[![Idea Boost — 使われるアイデアの、見つけ方。](https://capsule-render.vercel.app/api?type=soft\&color=0:0049B4,100:035EDE\&height=150\&section=header\&text=Idea%20Boost\&fontColor=FFFFFF\&fontSize=52\&fontAlignY=40\&desc=%E4%BD%BF%E3%82%8F%E3%82%8C%E3%82%8B%E3%82%A2%E3%82%A4%E3%83%87%E3%82%A2%E3%81%AE%E3%80%81%E8%A6%8B%E3%81%A4%E3%81%91%E6%96%B9%E3%80%82\&descSize=20\&descAlignY=68\&animation=none)](https://ideaboost.dev/?utm_source=github\&utm_medium=readme\&utm_campaign=readme-banner)

# idea-boost

[![Idea Boost のルームで、3枚のアイデアの付箋に「イチオシ！」「需要ありそう」の投票シールが順に貼られ、票の集計が出て、いちばん票を集めた付箋に「決定」のはんこが押される様子](readme-runtime/vote-to-decide.svg)](https://ideaboost.dev/?utm_source=github\&utm_medium=readme\&utm_campaign=readme-card)

**[Idea Boost を実際に試す（ideaboost.dev）](https://ideaboost.dev/?utm_source=github\&utm_medium=readme\&utm_campaign=readme-try)**

[![ideaboost.dev の稼働状況](https://img.shields.io/website?url=https%3A%2F%2Fideaboost.dev\&label=ideaboost.dev\&up_message=%E7%A8%BC%E5%83%8D%E4%B8%AD\&up_color=1E8E3E\&down_message=%E5%81%9C%E6%AD%A2%E4%B8%AD\&down_color=B45309)](https://ideaboost.dev/?utm_source=github\&utm_medium=readme\&utm_campaign=readme-badge)
[![最後に本番へ出した日](https://img.shields.io/github/release-date/engineer-first/idea-boost?label=%E6%9C%AC%E7%95%AA%E5%85%AC%E9%96%8B\&color=035EDE)](https://github.com/engineer-first/idea-boost/releases)
[![develop の最終コミット](https://img.shields.io/github/last-commit/engineer-first/idea-boost/develop?label=%E6%9C%80%E7%B5%82%E3%82%B3%E3%83%9F%E3%83%83%E3%83%88\&color=035EDE)](https://github.com/engineer-first/idea-boost/commits/develop)
[![develop へのコミット数（月あたり）](https://img.shields.io/github/commit-activity/m/engineer-first/idea-boost/develop?label=%E3%82%B3%E3%83%9F%E3%83%83%E3%83%88%2F%E6%9C%88\&color=035EDE)](https://github.com/engineer-first/idea-boost/pulse/monthly)

アイデア出しに慣れていないチームが、迷わずアイデアを出し、整理し、1つに絞るための Web アプリ **Idea Boost** のリポジトリです。

ハッカソン・ビジコン・チーム制作の初期で起きる「何を作ればいいか分からない」「アイデアが出ない」「どれを選べばいいか分からない」といった課題を、発散・整理・選定の流れに沿ったブレスト体験で支援します。Miro や FigJam のような自由なホワイトボードではなく、初学者でも迷わず進められるフレームワーク型のアイデア創出支援を目指しています。

> \[!TIP]
> 無料・ブラウザだけで使えます。ルームを作って参加リンクをチャットに貼れば、進行役なしで始められます（一案まで約2時間。進めたチームの中央値）。

```mermaid
flowchart LR
  p1["① 課題<br>困りごとを出す"] --> p2["② 問い<br>どうしたら〜できる？"]
  p2 --> p3["③ アイデア<br>案を広げて1つに決める"]
```

3つのフェーズは、どれも「ひとりで付箋に書く → チームに共有 → シールで投票 → 1つに決定」の順に進みます（課題では共有の後に整理、アイデアでは投票の前に2軸評価が入ります）。

実際の操作（ルームを作る → アイデアを書く → シールで投票 → 1つに決定。ローカルで録画し、場面をつないで約14秒にしたもの）:

![Idea Boost の操作デモ。ホーム画面でルーム名を入力してルームを作成し、マイ付箋にアイデアを書いて Enter で追加し、2軸マップの付箋に「イチオシ！」と「需要ありそう」のシールを貼り、いちばん票を集めた付箋を選んで「決定」のはんこが押されるまで](docs/images/readme-demo.webp)

本番アプリ: **[ideaboost.dev](https://ideaboost.dev/?utm_source=github\&utm_medium=readme\&utm_campaign=readme-intro)**

最新 `develop` のStorybook: **<https://develop--6a4bbd16fb0c79d61671a5d4.chromatic.com>**（Chromaticがdevelopへのpushごとに上書き公開する固定URL）

## ドキュメント

本番で公開した追加・変更・修正は [リリース履歴](https://github.com/engineer-first/idea-boost/releases) で確認できます。記録の書式・公開・訂正は [本番リリース履歴の運用](docs/operations/release.md) を参照してください。

文書の入口は[docs/README.md](docs/README.md)。プロダクト要求は[PRD](docs/prd.md)、進行と画面の詳細は[進行仕様](docs/product/sprint-flow.md)を正本とし、Wikiは更新しません。

[![使っている技術: Next.js、React、TypeScript、Tailwind CSS、Cloudflare、Cloudflare Workers、Node.js、Vite、Vitest、GitHub Actions](https://skillicons.dev/icons?i=nextjs,react,ts,tailwind,cloudflare,workers,nodejs,vite,vitest,githubactions\&perline=10)](docs/architecture/overview.md)

技術構成は **Next.js（UI）+ Cloudflare Workers（api-worker）+ Durable Objects（1ルーム = 1 権威サーバー）+ D1（ディレクトリ・成果投影・意見）** です。[現在の構成](docs/architecture/overview.md)と[設計判断の記録](docs/adr/README.md)を参照してください。

## 環境構築

### 前提

- [mise](https://mise.jdx.dev/)（Node.js のバージョン管理に使用）
- Git

Node.js は検証済みの24系LTS、依存の解決はnpmと `package-lock.json` を使います。採用版・互換性・overrideの更新条件は[依存関係の保守](docs/development/dependencies.md)を参照してください。

Docker や外部サービスのアカウントは不要です（wrangler がローカルで D1 / Durable Objects をエミュレートします）。

### 手順

```bash
git clone git@github.com:engineer-first/idea-boost.git
cd idea-boost

# mise で検証済み Node.js 26 LTS をインストール（初回のみ）
mise install

# 依存関係のインストール
npm ci

# 環境設定ファイルをコピー
cp .env.example .env.local                       # Next.js 側
cp workers/.dev.vars.example workers/.dev.vars   # api-worker 側の秘密（gitignore 済み）

# セッション署名用の秘密を生成
openssl rand -base64 32
# 出力された同じ値を .env.local と workers/.dev.vars の SESSION_SECRET に設定

# D1（ローカル）に migration を適用（初回のみ）
npm run db:migrate

# ターミナル1: api-worker（D1 + Durable Objects）を起動
npm run dev:api

# ターミナル2: Next.js 開発サーバーを起動
npm run dev
```

ブラウザで <http://localhost:3000> を開いて動作を確認できます。

`dev`・`dev:api`・`dev:verify`は起動から2時間で停止します。継続利用には
`dev:persistent`・`dev:api:persistent`・`dev:verify:persistent`を使います。
どちらも終了は `Ctrl+C`。期限変更と並行worktreeのポート指定は
[開発サーバーの起動と停止](docs/development/dev-server-lifecycle.md)を参照してください。

`.env.example` と `workers/.dev.vars.example` の `SESSION_SECRET` は、コピーした
まま誤って利用されることを防ぐため、意図的に認証処理で拒否されます。生成した
値は Git にコミットせず、必ず両方のファイルで同じ値を使用してください。

### 共有成果のローカル検証

通常操作の共有成果は `dev` と `dev:api` を併用するとローカルへ保存され、再起動しても残ります。開発用 Owner でログインすると、`/shared-outcomes` の閲覧と `/admin/access` での閲覧者管理ができます。

`npm run dev:verify` は通常開発と分離した保存先で起動します。Ownerで `/dev/verify` を開くと成果一覧への導線があり、途中・完了・空・保存失敗からの復旧・期限切れを準備できます。詳しくは [ローカル検証](docs/development/local-verification.md) と [共有成果の運用手順](docs/operations/shared-outcomes.md) を参照してください。

本番では既存の Google ログインと D1 のユーザー権限で閲覧を制御します。初期ユーザーへの権限付与は [本番の認証と閲覧権限](docs/operations/access.md) を参照してください。

### Orca の worktree

Orca で新しい worktree を作る場合は、Settings → Repository → Hooks の
Setup Script に次を設定します。

```bash
bash scripts/setup-worktree.sh
```

このスクリプトは mise のツールと npm パッケージをインストールし、worktree
専用の `SESSION_SECRET` を設定した環境ファイルを作成して、ローカル D1 migration
を適用します。再実行時は既存の環境ファイルを保持します。

1Password のサービスアカウントを使える Mac（ループの Mac mini）では、
[.env.tpl](.env.tpl) の参照を `op inject` で埋めて `GOOGLE_CLIENT_ID` などの値も入れます。
トークンや `op` が無い環境では今までどおり example の値で作ります（[秘密の置き場](docs/loop/reference.md#秘密の置き場)）。

### 認証のローカル開発

本番のログインは Google 認証（OIDC）のみを想定しています。ローカル開発では、固定のメール/パスワードユーザーでログインできます（`NEXT_PUBLIC_ENABLE_DEV_AUTH=true` かつ production 以外の環境でだけ表示されます）。

固定ユーザー（初回ログイン時に自動作成されるため、シードは不要です）:

| メール                | パスワード |
| --------------------- | ---------- |
| `owner@example.test`  | `password` |
| `member@example.test` | `password` |
| `viewer@example.test` | `password` |

Google ログインを確認する場合は、Google Cloud Console で OAuth クライアントを作成し、`.env.local` に `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` を設定してください（リダイレクト URI は `http://localhost:3000/auth/callback`〜`http://localhost:3009/auth/callback` の10個。並行 worktree の扱いは [開発サーバーの起動と停止](docs/development/dev-server-lifecycle.md#google-ログインの戻り先)）。

### よく使うコマンド

<details>
<summary>npm スクリプトの一覧（開く）</summary>

| コマンド                                    | 説明                                                                                                                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`                               | Next.js 開発サーバーを起動                                                                                                                                                                                                     |
| `npm run dev:api`                           | api-worker（D1 + Durable Objects）をローカル起動                                                                                                                                                                               |
| `npm run db:migrate`                        | ローカル D1 に migration を適用                                                                                                                                                                                                |
| `npm run new:room-do-migration -- 短い説明` | RoomDO migration の `.sql` スタブをタイムスタンプ付きで作成（例: `-- add-note-kind`）。コミットするのは `.sql` だけ（集約 `index.ts` は gitignore 済みの生成物で、`npm ci` / `test:workers` / `dev:api` などが自動再生成する） |
| `npm run build`                             | Next.js 本番ビルド                                                                                                                                                                                                             |
| `npm run build:cf`                          | Cloudflare Workers 向けビルド（OpenNext）                                                                                                                                                                                      |
| `npm run deploy:api`                        | api-worker をデプロイ                                                                                                                                                                                                          |
| `npm run deploy:app`                        | app-worker をビルド + デプロイ（全体の公開は `npm run deploy`）                                                                                                                                                                |
| `npm run deploy`                            | migration → api → app → health確認後、成功receiptを作りリリース履歴の記録を依頼                                                                                                                                                |
| `npm run preview:cf`                        | Workers 向けビルドを workerd 上でローカル実行（2構成同時）                                                                                                                                                                     |
| `npm run lint`                              | Biome による静的解析 (lint + format チェック)                                                                                                                                                                                  |
| `npm run fix`                               | Biome の自動修正 (lint + format)                                                                                                                                                                                               |
| `npm run format`                            | Biome でファイルを一括フォーマット                                                                                                                                                                                             |
| `npm run test`                              | アプリ側ユニットテストを実行 (CI でも実行)                                                                                                                                                                                     |
| `npm run test:workers`                      | Worker / Durable Object のテストを workerd 上で実行                                                                                                                                                                            |
| `npm run typecheck`                         | 型検査（Worker の型生成込み）                                                                                                                                                                                                  |

</details>

### デプロイ（Cloudflare）

本番アプリは **[ideaboost.dev](https://ideaboost.dev/?utm_source=github\&utm_medium=readme\&utm_campaign=readme-deploy)** で利用できます。

2 Worker + D1 + RoomDO 構成です。デプロイ順は **D1 migration → api → app → health確認** です。通常は `$release` から内容を確認し、Actionsで公開、成功後にリリースノートを自動記録します。

| Worker          | 設定ファイル             | 役割                                                         |
| --------------- | ------------------------ | ------------------------------------------------------------ |
| `idea-flow-app` | `wrangler.jsonc`         | UI（Next.js / OpenNext）+ `/api/*` を service binding で転送 |
| `idea-flow-api` | `workers/wrangler.jsonc` | REST + WebSocket（D1 / RoomDO への唯一の入口）               |

**本番の更新方法:** 開発PRを `develop` にマージし、CIと公開範囲を確認します。最新の `develop` を取得してCodexで `$release` → 内容確認・必要なら `edit` → `release`。GitHub上のdevelop全体が対象です。Promote Releaseが `release` を更新し、Deployの品質ゲート → D1 → API → App → health → GitHub Releaseへ進みます。SkillなしのActions操作、実行ブランチ、手動公開と復旧は [本番リリース手順書](https://engineer-first.github.io/idea-boost/release-flow/) に記載しています。Actionsには `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` / `vars.NEXT_PUBLIC_SITE_URL` の設定が必要です。

ローカルからの手動公開は `npm run deploy`（GitHub・Cloudflareへの認証が必要）。PR/Issue URLの入力は不要で、成功後にreceiptを作って履歴記録を自動依頼します。Actions経路で記録だけ失敗した場合は `$release` → `retry-record`（手動入口は **Record Release**）、ローカル公開の記録だけ失敗した場合は出力済みのreceiptを `npm run release:submit -- .release-history/出力されたファイル.json` で再送します。どちらも本番の再デプロイは不要です。各入口・部分再試行・ロールバックの扱いは [リリース履歴の運用](docs/operations/release.md) を参照してください。

秘密・初回手順・カスタムドメイン・CI・動作確認の詳細は **[デプロイ構成図](docs/site/deploy-map/index.html)**（公開後: [GitHub Pages](https://engineer-first.github.io/idea-boost/deploy-map/)）を参照してください。

### MSW (Mock Service Worker)

- **ブラウザ (dev)** は `.env.local` の `NEXT_PUBLIC_USE_MSW` で制御します
  - 有効化: `NEXT_PUBLIC_USE_MSW=true` をセット
  - 無効化: `false` にする (または行ごと削除)

Node.js のバージョンは `mise.toml` で LTS に固定しています。CI でも同じ mise 設定を使用しています。

### AIエージェントで開発する

共有スキルは `.agents/skills/` に含まれています。Codex は直接読み、Claude Code は
同梱の相対symlinkから読みます。`npm ci` の後、`npm run check:agent-harness` で配置と参照を
確認できます。CIの失敗調査は `$ci-triage` を使えます。
既存スキルの用途とhookの有効化は[チーム向けの使い方](docs/development/agent-maintenance.md#チームで使い始める)を参照してください。

### Cloudflare の文書とコマンド (AIエージェント向け)

Cloudflare の文書参照には MCP ではなく [cf](https://developers.cloudflare.com/cf/) CLI（`npm install -g cf`）を使います。
`cf docs search` と `cf cli search` はログインなしで動きます。ビルド・デプロイ・ローカル開発は Wrangler のままです。

### ブラウザ操作 (AIエージェント向け)

実ブラウザでの UI 確認・スクリーンショット取得には MCP ではなく [agent-browser](https://github.com/vercel-labs/agent-browser) CLI を使います。
`npm install -g agent-browser && agent-browser install` で導入し、エージェントには `agent-browser skills get core` で使い方を読ませてください。
`agent-browser install` はエージェント専用の Chrome for Testing を入れます。これを入れないと普段使いの Google Chrome が流用され、リンクの開き先が混ざります。

## スクラム運用

- [Issue と GitHub Project の運用ルール](docs/team/issues.md)
- [物理ホワイトボードとの連携](docs/team/whiteboard.md)

## ドキュメントのフォーマット

Markdown の整形には [remark](https://github.com/remarkjs/remark) を使用します。設定は `.remarkrc.mjs` に集約されており、VS Code 拡張 [remark](https://marketplace.visualstudio.com/items?itemName=unifiedjs.vscode-remark)（保存時整形）と CLI（`.claude/hooks/format-on-edit.sh` 経由のAIエージェント編集時整形、`npm run format:md`）が同じ設定・同じ実装を共有するため、人間が保存したときとAIが編集したときで整形結果が一致します。テーブルは `remark-gfm` の `stringLength` に `string-width` を渡すことで、全角文字幅を考慮した列揃えに対応しています。拡張子ごとの Biome/remark 振り分けは `scripts/format-file.sh` に一本化されており、Claude Code・opencode（`opencode.json` の `formatter`）・Codex CLI（`.codex/hooks.json` 経由の `scripts/format-changed-files.sh`）はいずれもこのスクリプトを共通で呼び出します。

リポジトリを開いたら、推奨拡張機能として案内される **remark** をインストールしてください。

## 命名規則

| 対象                 | 規則         | 例                                                    |
| -------------------- | ------------ | ----------------------------------------------------- |
| ファイル名           | `kebab-case` | `idea-card.tsx`, `use-idea-list.ts`, `format-date.ts` |
| 関数名               | `camelCase`  | `getUserName`                                         |
| スキーマ名 (型・zod) | `PascalCase` | `User`, `Idea`, `IdeaStatus`                          |

## 開発用の状態再現

`npm run dev:verify` で付箋付きの検証ルームを作れます。環境ファイルの編集は不要です。
`http://localhost:3000/dev/verify` をOwnerで開き、開始待ち／全14ステップから選びます。
Owner・Member・Viewerは既存の開発ログインを使い、別ブラウザの検証ボードも次の状態へ追従します。
操作UIは別ページに置き、通常ボードに重ねません。詳しくは[ローカル検証環境](docs/development/local-verification.md)を参照してください。

## README 先頭のカード（実験的）

先頭のカードは録画ではなく、ルームの付箋の部品（`NoteCard`・`StickyNote`・`DotVoteSticker`）を [README Runtime](https://github.com/otonasi-muonn/README-Runtime)（CSS Modules などを直した [fork](https://github.com/junhat6/README-Runtime/pull/1) の版）で SVG にしたものです。上流がまだ実験的なため試しに入れており、カードの SVG が部品の今の見た目と合っているかは CI で確かめません（`demo.tsx` の型検査だけは `npm run typecheck` に含まれます）。
付箋の部品・`features/notes` の公開境界・`app/globals.css`・`messages/ja/app.json` など、[`readme-runtime.lock.json`](readme-runtime.lock.json) の `uiInputs` に並ぶファイルを変えたときは、[`readme-runtime/demo/vote-to-decide/`](readme-runtime/demo/vote-to-decide/) を元に、手元で `npx --yes https://github.com/junhat6/README-Runtime/archive/13e398d5aec04af3153ce9068eecd93dc38ef034.tar.gz build` で作り直し、`check` で確かめてください（生成した SVG と lock は手で直しません）。

## README の操作デモ

冒頭の操作デモ（[`docs/images/readme-demo.webp`](docs/images/readme-demo.webp)）は、カード（部品の動き）とは別に、実際の画面の操作を録ったものです。画面が変わって作り直すときは、`npm run dev:verify` を起動した状態で `node --no-warnings scripts/record-readme-demo.mts http://localhost:3000` を実行します（`ffmpeg` と `img2webp` が必要。PostHog と個人情報を避けるため、本番では録りません）。

## つくっている人たち

[![Idea Boost のリポジトリにコミットした人たちのアイコン一覧](https://contrib.rocks/image?repo=engineer-first/idea-boost)](https://github.com/engineer-first/idea-boost/graphs/contributors)

## ライセンス

このリポジトリは運用の都合で公開していますが、オープンソースではありません。権利は Idea Boost 運営チーム（ギリ学生）が留保しており（第三者のライブラリなどは各自のライセンスに従います）、書面による事前の許可なしに利用・複製・改変・再配布・商用利用はできません。GitHub の利用規約が認める GitHub 上での閲覧と fork は妨げません。詳細と相談先は [LICENSE](LICENSE) を参照してください。
