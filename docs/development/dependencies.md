# 依存関係の保守

読者は依存更新PRの作成者・レビュー担当者。採用する実行環境、overrideの理由と削除条件をここで確認する。直接依存・lockfile・上流修正版を更新するときに見直す。個々の実行ログとマージ判断はPRへ残す。

## Node.jsとnpm

開発端末・CI・ループは、`mise.toml` に書いた版のNodeとnpmを使う。Nodeは `node = "26"` で検証対象のLTSである26系の更新に追従し、npmは `"npm:npm" = "12.2.3"` で版を固定する。`packageManager` には同じnpmの版を書き、`npm ci` でlockfile v3を再現する。別のパッケージマネージャのlockfileを追加しない。2026-12-05の検証版はNode.js 26.14.0 / npm 12.2.3。

npmの版は `mise.toml` と `packageManager` の2か所にあり、Renovateが同じPRで上げる。`packageManager` だけではnpmは切り替わらないため、実際に動くnpmはmiseが決める。miseは先に書いたツールの実行ファイルを優先するので、`"npm:npm"` は `node` より前に書き、Node同梱のnpmより前に置く。2か所の版の一致と並び順は `.github/scripts/renovate-config.spec.ts` で検査し、CIのunitでは実際に動いたnpmの版も確かめる。Claude CodeのBashは起動時のPATHを使い続けてディレクトリごとの `mise.toml` を読まないため、SessionStartフック（[.claude/hooks/mise-env.sh](../../.claude/hooks/mise-env.sh)）が `mise env` の結果を以後のBashへ渡す。miseを有効にしていない端末やシェルでは `mise exec -- npm ...` で実行する。

`.npmrc` の `min-release-age=3` で、npmは公開から3日たっていない版を新たに選ばない（`npm install`・lockfileの再解決）。`npm ci` はlockfileの版をそのまま入れるので影響しない。Renovateの `minimumReleaseAge` は直接依存の版だけを待つため、推移依存とlockfileメンテナンスはnpm自身に待たせる。急ぐ脆弱性の修正で3日待てない場合は、その1回だけ `--min-release-age=0` を付けて解決し、理由をPRに書く。

`engines.node: ^26.13.1` を最低条件とし、`.npmrc` の `engine-strict=true` で修正前のNodeによる依存インストールを拒否する。26.13.1は26系LTSの[2026-11-10のセキュリティ修正版](https://nodejs.org/en/blog/release/v26.13.1/)。npm依存のUndiciへのoverrideでは、Node内蔵版は修正できない。

npm 11.20以降は依存パッケージのinstall scriptを既定で実行せず（npm 12も同じ）、`allowScripts` に未登録のパッケージを `npm ci` の最後に警告する。2026-11-13の時点で対象はesbuild・workerd・@ast-grep/cli・fsevents。いずれも実行ファイルをoptional dependencyから解決し、scriptなしでlint・型検査・unit/Worker/Preview/検証用テスト・Cloudflare build・smokeが成功したため、`allowScripts` へ登録しない。依存更新でscriptが必要な部品が増えた場合は、`npm install-scripts ls` で内容を確認し、必要なものだけを版指定で許可する。

完全固定は更新のたびに設定変更が必要になり、`lts` だけでは将来のLTSメジャー切替で `engines.node` と検証対象から外れる。このため26系の範囲指定を採用する。ローカルに古い26系がある場合は `mise upgrade node` で更新し、`mise exec -- node --version` で最低条件以上を確認する。将来のLTSメジャー移行は依存のengine・peer条件とCIを確認する別の変更として扱う。[miseの版指定](https://mise.jdx.dev/lang/node.html#choosing-a-version)と[NodeのLTS方針](https://nodejs.org/en/about/previous-releases)も参照。

jsdom 31.0.1のNode要件は `^22.22.2 || ^24.15.0 || >=26.0.0`、Vitest 5.0.5は `^22.12.0 || ^24.0.0 || >=26.0.0`、Wrangler 4.168.0は `>=22.12.0`であり、採用する26系は条件内。各CI runの実解決版はmiseのセットアップログで確認する。miseは条件に合う導入済みの版を優先するため、PR・pushで動く `ci.yml`・`browser.yml`・`chromatic.yml` は `jdx/mise-action@v5` の `cache_max_age_days: 1` でtool cacheを毎日作り直す。毎回GitHubのリリースからダウンロードすると配布側の一時障害（HTTP 5xx）でジョブが落ちるため、修正版への追従を最大1日遅らせる代わりにダウンロードを減らす。デプロイ・リリース記録・Secretを扱う `workflow_run` のworkflowと、PR Preview buildは、低信頼の実行が書いたcacheを取り込まないようcacheを使わない。tblsを使わないジョブは `install_args: npm:npm node` でNodeとnpmだけを入れる。この方針は `.github/scripts/node-runtime-workflow.spec.ts` で検査する。[miseの更新仕様](https://mise.jdx.dev/dev-tools/#upgrade-tools)と[mise-actionのcache設定](https://github.com/jdx/mise-action#cache-configuration)も参照。

Node.jsはビルドと検証のホスト。公開先はworkerdであり、Nodeのバージョン指定でWorkersの互換性を保証したことにはしない。App/APIの `compatibility_date: 2026-06-01` と `nodejs_compat` を維持し、Workerテストとコンパイル済みPreviewでサービスバインディング・D1・RoomDOを検査する。[OpenNextの前提](https://opennext.js.org/cloudflare/get-started)は互換日付2024-09-23以降と `nodejs_compat`。

## Renovateによる更新PR

`renovate.json` を正本とし、方針は `.github/scripts/renovate-config.spec.ts` で検査する。Mend Renovate の GitHub App がこのリポジトリだけを対象に、日本時間9時前に更新PRを作る。どの版も公開から3日たってから取り込み（`minimumReleaseAge`）、直後の取り下げや乗っ取られた版を避ける。1時間あたりのPR作成数の上限（`config:recommended` の既定は2）は外す。パッチ・マイナーをまとめたためPRの数は少なく、上限があると朝の時間帯に作られずに翌日へ持ち越されるため（2026-11-17に発生）。同時に開くPRの上限は既定の10のまま。

依存の更新は、CIで確かめられる範囲を自動マージに任せ、AIも人も読まない（2026-12-05のオーナー方針）。自動マージはGitHubのauto-mergeで、developの必須チェック（`ci.yml` の lint・test・build・smoke と `browser.yml` の browser）が最新headで成功した時だけ取り込む。rulesetと必須チェックは緩めない。developへの取り込みと本番公開は別で、CIで分からない挙動の変化は、本番公開時にreleaseスキルがリリースノートから確かめる。

Renovateが管理する版の指定は次のとおり。ここに無い場所へ版を直書きしない。増やすときは `customManagers` に足す。

| 場所                      | 内容                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| `package.json`            | dependencies・devDependencies・`packageManager`（npm）・`engines.node`                         |
| `package-lock.json`       | 推移依存（週1回のlockfileメンテナンス）                                                        |
| `mise.toml`               | Node・npm（`npm:npm`）・tbls                                                                   |
| `.github/workflows/*.yml` | actionの版。commit SHAに固定し、版をコメントに残す（`helpers:pinGitHubActionDigestsToSemver`） |
| `readme-runtime.json`     | ビルドコマンドの assemblyscript（`customManagers`）                                            |

| 更新                                                           | 扱い                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0以上のパッチ・マイナー                                      | パッチ・マイナーを別々の1つのPRにまとめ、自動マージ。対象は依存・npm本体・miseのツール                                                                                                                                                                                                                         |
| 開発にだけ使う依存（devDependencies）                          | 0.x・メジャーも自動マージ。lint・型・テスト・build・smokeを動かす道具なので、壊れればCIが落ちる                                                                                                                                                                                                                |
| lockfileのメンテナンス                                         | 毎週月曜に1つのPRで推移依存を上げ、自動マージ                                                                                                                                                                                                                                                                  |
| GitHub Actions                                                 | SHA固定・SHAの更新・パッチ・マイナーを1つのPRにまとめ、自動マージ。メジャーはエージェントがレビューする                                                                                                                                                                                                        |
| npm本体                                                        | `packageManager` と `mise.toml` を同じPRで上げる。パッチ・マイナーは自動マージ、メジャーはエージェントがレビューする                                                                                                                                                                                           |
| 本番で動く依存のメジャーと0.x                                  | 部品ごとのPR。エージェントがレビューする（next・react・class-variance-authority など）                                                                                                                                                                                                                         |
| 開発用でも本番の成果物・デプロイ・実行環境に効く依存のメジャー | エージェントがレビューする。対象は `renovate.json` に名前で列挙（Wrangler・Miniflare・Vitest plugin・OpenNext・Tailwind・TypeScript・Node/React の型）                                                                                                                                                         |
| Node                                                           | 偶数のLTSだけを候補にし（奇数版のPRは作らない）、`mise.toml` と `engines.node` を同じPRで上げる。LTSのメジャー移行はエージェントがレビューする                                                                                                                                                                 |
| Wrangler・Vitest plugin・Miniflare                             | 3つを1つのPRにまとめる。直接のMiniflareはbetaの版にも追従する（下の「Miniflareの版」）                                                                                                                                                                                                                         |
| readme-runtimeの assemblyscript                                | wasmと `readme-runtime.lock.json` の作り直しが要り、CIでは確かめないため、エージェントがレビューする                                                                                                                                                                                                           |
| `overrides` の固定版                                           | Dashboard で承認した時だけPRを作る。削除・更新は下の「限定override」の条件で判断する                                                                                                                                                                                                                           |
| TypeScriptのメジャー                                           | #738 の条件を満たすまでDependency Dashboard（Renovateが作るIssue）で承認した時だけPRを作る                                                                                                                                                                                                                     |
| 脆弱性の修正                                                   | Dependabotのアラートを元にRenovateが予定外でもPRを作る。Dependabot security updatesは二重PRを避けるため無効のまま。修正版が公開から3日たっていないと、`.npmrc` の `min-release-age` でnpmが版を拒み、lockfileを更新できずにCIが落ちる。ループが拾い、その版だけ `--min-release-age=0` で解決してPRに理由を書く |

依存更新PRには `dependencies` ラベルが付く。ループ（build）が見る依存のPRは、**自動マージの対象外のPR**と、**自動マージを予約したが必須チェックが落ちたか競合したPR**だけ。auto-mergeを待っているPRでは、precheckがループを起こさない（`scripts/loop/precheck.mts` の `isStalledPr`）。ただしauto-mergeを予約したまま1日動かないPRは、チェックが始まらない等とみなしてループが拾う。拾ったPRは下の「エージェントによるレビュー」の手順でマージまで進める（[ループ開発の「人の判断待ちにしない PR」](../loop/reference.md#人の判断待ちにしない-pr)）。Renovateのマージはdevelopへのマージ通知（Discord）から外す。本番公開はループの列車（[列車の決まり](../loop/reference.md#列車の決まり)）が行う。

自動マージが失敗のまま取り込んだ場合（必須チェックが見落とした不具合）は、その範囲の `automerge` を `false` に戻して原因を調べ、検査を足してから戻す。導入時の最初のまとめPR #1000 では、`overrides` の誤判定・OpenNextの設定変更・optional peerの不足で必須チェックが失敗し、取り込まれずに止まった。

まとめPRは1つの部品の失敗で全体が止まる。#1000と同じく、必要な修正をそのブランチへ足すか、developで先に直してから取り込む。すぐに直せない部品は `packageRules` で一時的にまとめから外し、外した理由と戻す条件をこの文書に書く。

### エージェントによるレビュー

依存更新は人が管理する手間をなくすための仕組みなので、PRを人が1件ずつ見て承認する前提にしない。自動マージしないPRと、自動マージがCIで落ちたPRは、エージェントがレビューしてマージまで進める。人はマージ通知と、止めたPRの報告だけを見る。

1. リリースノート・移行ガイドの破壊的変更を、このリポジトリでの使い方（`git grep` で探した利用箇所、workflowの入力値・イベント）と突き合わせる
2. 必要なら同じブランチで設定・コード・テストを直す。関係する部品のPRは1つにまとめてよい
3. 必須チェックと、変更範囲に応じた検証（[検証](#検証)）が成功してからマージする。`workflow_run`・Pagesのworkflowはdefault branchの定義で動き、PRのCIでは確かめられない。マージ後の最初の実行で確認する

次の場合はマージせず、理由と再評価の条件をPRまたは関係Issueに残して人へ報告する。PRには `needs-human`（権限が無い）か `blocked`（それ以外）を付け、ループが同じPRで起き続けないようにする。これに当たらないPRを、理由を書いただけで開いたまま残さない。

- 通るようにするには、テストを広く書き換える・検査を緩める必要がある
- 限定override・関係Issue（例: TypeScriptの #738）の条件を満たしていない
- 本番のデータ・認証・課金など、CIとPreviewでは確かめられない経路に影響する

2026-11-22にDashboardの承認待ちを処理し、GitHub Actions（#1071）と jest-dom・string-width（#1072）を取り込んだ。TypeScript 7は #738 の条件を満たしていないため止めて残している。npm 12（#1699）は、当時はNode同梱のnpmを使っていて `packageManager` だけを上げると記録と実際がずれたため止めていたが、2026-12-05にnpmをmiseで固定する作りに変えて取り込んだ。開発端末・CI・ループのNodeとnpmは `mise.toml` に従うので、npm本体・Nodeの更新はほかの依存と同じ扱いで、止める理由にしない。

jsdom 31（#1076）は2026-11-22に「上流の修正待ち」として残したが、2026-11-27に取り込んだ。unit 24件の失敗は不具合ではなく、新しいCSS実装がcomputed styleを仕様どおりに返すようになったことによる（`var()` は解決後の値になり、文書から外れた要素では空になる）。製品コードは変えず、Reactが渡した式を確かめるテストを `toHaveInlineStyle`（[vitest.setup.ts](../../vitest.setup.ts)）へ移し、computed styleを読むロジックのテストでは要素を文書へつないだ。「上流待ち」で残す前に、失敗が上流の不具合か、こちらのテストの前提かを切り分ける。

## 限定override

2026-11-28時点で `overrides` は無い。脆弱な推移依存を修正版へ置き換える必要が出たら、アプリ全体への強制置換はせず、親パッケージ配下だけへ適用し、採用値・理由・削除条件をこの節に書く。削除を判断するときは、そのルールだけを別worktreeで外して再解決し、`npm explain`、`npm ls --all`、全件auditと関連テストを確認する。

`@node-minify/core → glob`（10.5.0）は2026-11-27に外した（#739）。OpenNext AWS 4.2.0が使うcore 10.5.0はglobに依存しなくなり、適用先が無くなった。外す前後でlockfileの解決結果とauditは変わらない。

OpenNext 1.20.12のpeer条件はNext `>=15.5.28 <16 || >=16.4.1`、Wrangler `^4.148.0`。採用版Next 16.4.2/Wrangler 4.151.1は条件内。Cloudflare Vitest plugin 1.4.4はVitest `^4.1.0 || ^5.0.0`を要求するため、5.0.5を使う。TypeScriptは公式の併用方法で、`typescript` に6系（`@typescript/typescript6`）、型検査用の `@typescript/native` に7.0.2を置き（下の「TypeScript 7の併用」）、Node型も実行基準の26系を使う。peer条件の書換え・検査の省略で通さない。Storybook 10までは内部の `vite-tsconfig-paths → tsconfck 3.1.6` がTypeScript `^5.0.0` のoptional peerを持ち、6.0.3では `npm ls --all` がinvalidで失敗したため5.9.3に留めていた。Storybook 11（#1700）でtsconfckはlockfileから無くなり、6系へ上げた（#738）。

Biome 2.6からMarkdownも整形・lint対象になったが、Markdownはこれまでどおり `npm run format:md`（remark）に任せ、`biome.json` の `markdown` で無効にする。2つの整形が同じファイルを別の形へ書き換え合うのを避けるため。YAML・CSSはBiomeの整形に揃える。

`diff` はアプリから直接使わないが、devDependenciesに `^9.0.0` を置く。OpenNext 1.20.16 と同梱の `@opennextjs/aws` 4.1.15 は `diff ^9.0.0` を optional peer に持ち、shadcn が使う diff 8 がルートに置かれると `npm ls --all` がinvalidで失敗するため。peer条件の書換え・検査の省略では通さない。shadcnがdiff 9へ移るか、OpenNextがこのpeerを外したら削除する。

## TypeScript 7の併用

型検査（`npm run typecheck`）はTypeScript 7（Go製のネイティブ版）で回し、Compiler APIを読む部品にはTypeScript 6を渡す（#738）。TypeScript 7はJSのCompiler APIを持たないため、[公式の併用方法](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)どおり2つを分ける。2026-11-28に型検査だけを7へ移し、2026-12-04に `typescript` を5.9.3から6系へ上げた。

| パッケージ                                           | 版                                                    | 使う所                                                                                                                                                                                                     |
| ---------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@typescript/native`（`npm:typescript@^7.0.2`）      | 7.0.2                                                 | `npm run typecheck`（app・workers・scripts の3つの tsconfig）、`npm run tsc -- <引数>`、Stopフックの型検査、CIのlintジョブ                                                                                 |
| `typescript`（`npm:@typescript/typescript6@^6.0.2`） | 6.0.2（中身は `@typescript/old` の typescript 6.0.3） | Compiler APIを読む部品（MSW・Storybookのdocgen）、`next build` の型検査（Nextは `typescript/package.json` の `tsc` か `tsc6` を実行する）、エディタのtsserver（`@typescript/old/lib`）とNextのTSプラグイン |

- 実行ファイルの名前が違う。`@typescript/typescript6` の実行ファイルは `tsc6` で、`node_modules/.bin/tsc` は内側の `@typescript/old`（6.0.3）を指す。どちらを指すかに頼らず、scriptsでは `node node_modules/@typescript/native/bin/tsc` を直接呼ぶ。
- 型検査の時間（M4・Node 26.13.1、3回の中央値）：`npm run typecheck` は初回 9.9s→2.4s、2回目 5.2s→1.4s。アプリの tsconfig は初回 6.5s→1.3s。3つの tsconfig とも診断は変わらない（エラー0、故意に入れた型エラーは3つとも検出）。6系へ上げた後も `npm run typecheck` は7.0.2のままで、時間は変わらない。
- `next build` の型検査（`npm run build:cf` の「Running TypeScript」、各1回）：5.9.3 は 7.7s、6.0.3 は 8.3s。
- Storybookのdocgen（`storybook-static/services/core/docgen/`）は5.9.3と6.0.3で同じ出力になる（169件のうち props あり160件）。
- エディタはNextのTSプラグインが動く6系のtsserverを使う。`@typescript/typescript6` は `tsserver.js` を持たないため、`.vscode/settings.json` の `typescript.tsdk` で中身の `node_modules/@typescript/old/lib` を指す。TypeScript 7の言語サーバーはプラグインに対応していない。
- 撤去条件：TypeScript 7がJSのCompiler APIを持ち、MSW・Storybookのdocgen・NextのTSプラグインがそれで動いたら、`typescript` を7へ上げて `@typescript/native` を外す。それまで `renovate.json` の `typescript` のメジャー更新は承認制にしておき、Renovateが直接7へ上げるPRはマージしない（#1698はこの理由で閉じた）。

## Miniflareの版

Miniflare配下の `sharp`（0.35.5）・`undici`（7.30.1）は2026-11-28に外した（#739）。直接採用していたMiniflare 4.20260730.0は脆弱な版（sharp 0.35.2・undici 7.28.0）を固定していたが、Miniflare 4は2026-07以降更新が無く、Wrangler・Cloudflare Vitest pluginはすでにMiniflare 5を同梱しているため、上流を待っても解けなかった。直接依存のMiniflareをWrangler 4.168.0・Vitest plugin 1.9.2が固定する版（5.20261123.1-beta）へ揃え、lockfileのMiniflareを1つにした。Miniflare 5は修正版のsharp 0.35.5・undici 7.30.2を指す。外す前後でauditはhigh 2・moderate 15のまま。

直接のMiniflareは [scripts/preview-smoke.mts](../../scripts/preview-smoke.mts) だけが使う。Miniflare 5は設定の形が変わったため、4の形の設定を `convertV4MiniflareOptions` で変換し、廃止された `createFetchMock` の代わりに `outboundService` でテストIdPの公開鍵だけに答える。直接のMiniflareは、WranglerとVitest pluginの `dependencies.miniflare` と同じ版へ揃える。Miniflare 5はnpmのbetaタグで公開されるため、[renovate.json](../../renovate.json) ではbetaへ追従させ、Wrangler・Vitest pluginと同じPRにまとめる。版のずれは [miniflare-version.spec.ts](../../.github/scripts/miniflare-version.spec.ts) で検査する。

## auditの残件と到達性

2026-11-21時点で `--omit=dev` は0件、全件auditはhigh 2・moderate 15。10月に残件だった[bracesの再帰DoS](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)は10月23日に取り下げられた。同じ日に、範囲内で直せるbody-parser 2.4.0・fast-uri 3.1.9・systeminformation 5.33.23・glob 13.0.7へlockfileを更新した。残りは次の3系統で、どれも依存元の対応を待つ。

| 対象と経路                                                                                                                           | 残る理由                                                                                                                                                                                                                                                                              | 到達性                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [zodの配列検証のメモリ枯渇](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)。`@google/design.md 0.4.0 → zod 3.25.76`              | 修正は4.6.6以降だけで3系の修正版はない。上流はzod 4へ移した0.4.1をマージ済み（[#185](https://github.com/google-labs-code/design.md/pull/185)）だが、2026-11-28時点でnpmは0.4.0のまま（[#200](https://github.com/google-labs-code/design.md/issues/200)）。0.4.1が公開されたら更新する | `lint:design`・`gen:design-tokens` がリポジトリ内のDESIGN.mdだけを検証する。アプリの `contracts/` は修正済みのzod 4.6.7を使う |
| [minimatchのパターン増幅DoS](https://github.com/advisories/GHSA-g3hv-75wg-m249)。shadcn・remark-cli配下の9.0.9・10.2.6               | 修正は11.0.1以降だけで9・10系の修正版はない                                                                                                                                                                                                                                           | 影響は利用側が `optimizationLevel` 2以上で未信頼のパターンを渡した場合。CLIへ渡すのはリポジトリ内の固定パターンだけ           |
| [globの中断後の走査継続](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)。OpenNext・Storybook配下の13.0.7、remark-cli配下の10.5.0 | 13.0.7は修正コミット[d94a8c8](https://github.com/isaacs/node-glob/commit/d94a8c8d0a)を取り込み済みだが、advisoryの範囲（`<=14.0.1`）が未更新のためauditに残る。10系は修正版がない                                                                                                     | 影響は `signal` で走査を打ち切る呼出し。ビルド・整形ツールが信頼するリポジトリを走査するだけで、アプリ入力から到達しない      |

shadcnはCSSをビルド時にimportするためdevDependenciesへ分類する。`--omit=dev` の0件だけでは安全と判断しない。Miniflare/Wrangler/Storybook等も開発端末やCIでコードを実行する。auditが返さないadvisoryもあるため、上流のsecurity情報と実際のlockfileを突き合わせる。

Next.jsはReactのServer Components実装を同梱するため、`react-server-dom-*` の脆弱性はルートのreact版だけで判断しない。2026-11-10の[RSCのRCE](https://github.com/advisories/GHSA-xqc2-xf4c-x3h3)では、Next 16.4.6の同梱版に修正版19.3.1と同じ修正が入っていることを確認した。

未信頼のglob・registryをCLIへ渡さず、信頼するリポジトリのビルド・整形に限定する。上の残件へ通常のアプリ入力から到達する呼出経路は確認されていないが、非到達を全面的に証明したものではない。修正版または依存除去を追跡し再監査する。機能破壊を伴う古いshadcn/remarkへのaudit推奨ダウングレードは採用しない。

## 検証

`npm ci` と `npm ls --all` でlockfileとpeerを確認する。CIのlintジョブも `npm ls --all` を必須の検査として実行する。`npm audit --json` と `npm audit --omit=dev --json` を両方保存する。`npm outdated` の最新タグだけでメジャー移行を決めない。公式移行ガイドと利用箇所を確認し、[テスト方針](testing.md)とCIに沿って型・lint・unit・Worker・Preview・browser・Cloudflare buildを実行する。外部Google認証と本番確認は別項目として残す。
