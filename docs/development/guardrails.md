# 柵の台帳

AI と人の作業を機械で止める仕組み（柵）を、1 つ 1 行で並べる。
柵を足す・変える・外すときは、この台帳の行も同じ PR で書き換える（CI の `Check guardrail ledger` が見る）。
背景の書けない柵は足さない。背景が消えた柵は、外してよい条件を見て外す。

- 何を止めるか：柵が通さないもの。
- 背景：その柵を作った出来事。PR・ADR・commit から拾い、分からなければ「不明」。
- 外してよい条件：この条件になったら外すか緩めてよい。

## Claude Code の hooks（`.claude/settings.json`）

| 柵 | 何を止めるか | 背景 | 外してよい条件 |
| - | - | - | - |
| [protect-agent-guardrails.sh](../../.claude/hooks/protect-agent-guardrails.sh)（編集の前） | `CLAUDE.md` の直接編集、`.env*` の編集、`.env.tpl` への値の行、tsconfig の `strict` 外し、Biome の無効化、`package.json` の `lint`・`typecheck`・`test` の削除や空 | 2026-07-02 導入（commit に理由なし。検査を通すために設定を緩めるのを止める目的と読める）。`.env` は 2026-07-03、`.env.tpl` は 1Password から環境ファイルを作るようにしたとき（#1423） | 検査の設定や秘密のファイルを AI が触らない別の仕組みができたとき |
| [guard-git-bypass.sh](../../.claude/hooks/guard-git-bypass.sh)（Bash の前） | `--no-verify`・`git commit -n`・`core.hooksPath` の書き換え | git の hooks を入れたとき、迂回されると手元の検査が意味を失うため（#2031） | git の hooks をやめたとき |
| [guard-browser-profile.sh](../../.claude/hooks/guard-browser-profile.sh)（Bash の前） | `--page` なしの `orca cookie delete`・`orca storage … clear` | Orca 内蔵ブラウザの Default プロファイルにオーナーがほかのサイトでログインしている。指示書 8 か所の文だけでは止まらないため（#2153） | Orca の既定が使い捨てのプロファイルになったとき |
| [check-boundaries.sh](../../.claude/hooks/check-boundaries.sh)（編集の後） | import の境界（ast-grep）を破る編集 | `workers/` の直接 import を禁じたとき（2026-07-07、[ADR 0002](../adr/0002-feature-boundaries.md)） | 境界の決まりをやめたとき |
| [format-on-edit.sh](../../.claude/hooks/format-on-edit.sh)（編集の後） | 整形されていないファイル（止めずに直す） | 2026-07-02 導入（理由の記録なし）。整形の差分で CI が落ちる往復を減らす | Biome の整形を CI だけに任せるとき |
| [sync-room-do-migrations.sh](../../.claude/hooks/sync-room-do-migrations.sh)（編集の後） | RoomDO migration の `.sql` と生成物のずれ（止めずに作り直す） | RoomDO migration をタイムスタンプ付きの `.sql` と自動生成にしたとき（2026-07-09） | 生成をやめたとき |
| [verify-on-stop.sh](../../.claude/hooks/verify-on-stop.sh)（返答の終わり） | 変更に関係する lint・境界・型・unit テストが落ちたままの終了（2 で返して直させる）。Worker のテストは回さない。timeout 120 秒 | 「終わる前にテストする」を文で頼んでも守られないため（2026-07-03）。全件で 43 秒かかり絞った（#1472）。2026-12-17、`contracts/` の中心を変えると 81 秒かかっていたので、Worker のテストを push と CI に回し 45 秒にした（Claude Code のベストプラクティスの「2 分以内」） | CI の結果を待つ方が速くなったとき |
| [install-git-hooks.sh](../../.claude/hooks/install-git-hooks.sh)（起動時） | git の hooks が入っていない worktree | Orca の新しい worktree で hooks が効かず、lint の落ちが CI まで届いていた（#2031） | git の hooks をやめたとき |

## git の hooks（`.githooks/`）

| 柵 | 何を止めるか | 背景 | 外してよい条件 |
| - | - | - | - |
| [pre-commit](../../.githooks/pre-commit) | stage したファイルの Biome・ast-grep・remark・秘密（gitleaks）・構成の検査（配置・ADR・migration・指示書の参照） | lint の落ちが CI まで届いていた（2 日で 2 本、#2031）。秘密の走査が無かった（#2153） | 同じ検査を CI が数秒で返すようになったとき |
| [pre-push](../../.githooks/pre-push) | 送る commit の変更に関係する lint・型・unit・Worker のテスト（[verify-changes.sh](../../scripts/verify-changes.sh)） | 途中で commit した変更が手元で一度も検査されずに push されていた（#2031） | 同上 |

## CI（`ci.yml` ほか）

| 柵 | 何を止めるか | 背景 | 外してよい条件 |
| - | - | - | - |
| 必須チェック `lint`・`test`・`build`・`smoke` | 落ちた PR のマージ（develop の ruleset が求める） | リリース時の致命的な不具合を止める基準（[ADR 0030](../adr/0030-ci-release-fatal-bug-bar.md)）。ループが CI を待たず auto-merge するため（[ADR 0036](../adr/0036-loop-auto-merge-parallel-ci.md)） | 外さない（緩めるのはオーナーの判断） |
| `Scan commits for secrets (gitleaks)` | commit に入った秘密の値 | 公開リポジトリで、秘密を書かない決まりが文だけだった（#2153） | 外さない |
| `Check invisible characters`（`check:invisible-chars`） | git で管理するファイルに直書きした見えない文字（異体字補助 U+E0100〜U+E01EF、タグ文字 U+E0000〜U+E007F、異体字セレクターの連続、双方向制御文字）。1 個だけの異体字セレクター（絵文字の直後の U+FE0F など）は通す。要るときは `\u` 表記で書く | 異体字セレクターにコードを隠すマルウェア（GlassWorm）は GitHub のレビュー画面でも見えず、PR の多くを AI が自動でマージしているので人の目に頼れない（2026-12-31、オーナーが[日経クロステックの記事](https://xtech.nikkei.com/atcl/nxt/column/18/00989/040100204/)を見て依頼）。入れた時点の該当は 0 件 | GitHub が見えない文字の入った PR を止めるようになったとき |
| `min-release-age=3`（[.npmrc](../../.npmrc)） | 公開から 3 日たっていない npm の版を新しく選ぶこと（npm 11.10 以上で効く。`npm ci` は lockfile の版をそのまま入れる） | 乗っ取られた npm パッケージの出したてを踏む事故を避ける（[依存の更新](dependencies.md)。台帳には 2026-12-31 に追記） | npm が公開直後の版を既定で避けるようになったとき。急ぐ脆弱性の修正は、その 1 回だけ `--min-release-age=0` |
| `Check tests were not removed or rewritten` | テストの正味の減少、`skip`・`todo` への書き換え（`Tests-removed: <理由>` で通す）。既存の expect の期待値だけの書き換え（`Tests-changed: <理由>` で通す） | 落ちるテストを消して通すことを止める仕組みが無かった（#2153）。期待値を実装に合わせて通すことは決まり文も検査も無かった（2026-12-18、デジタル庁の AI 駆動開発実践ガイドブック 2.2.7） | 外さない |
| 見張りの対応表（[prod-watch.spec.ts](../../scripts/loop/prod-watch.spec.ts)） | `app/` の画面の先頭の道と、`workers/` が呼ぶ Workers AI のモデルを、見張りの表に足し忘れた PR | 見張りは表に無い道を機械の要求、表に無いモデルを手元の試しとみなして捨てるので、足し忘れると本番の失敗に黙って気づけない（2027-01-01、[ADR 0077](../adr/0077-production-watch-without-new-service.md)） | 表を使わずに見分けられるようになったとき |
| `Run mutation tests (authorization)`（unit の 1 つ目） | 認可・可視性・セッションの純粋なロジック（[stryker.config.json](../../stryker.config.json) の `mutate`）に入れた変異を、テストが 90% 未満しか見つけない PR | テストが通っても判定の誤りに気づけるかを測っていなかった。試しに回すと、`filterVisible` が全件を返しても落ちるテストが無かった（2026-12-18、同ガイドブック 1.6.3） | 約 3 秒を大きく超えたら毎 PR をやめて定期実行にする |
| `Check guardrail ledger` | 柵を変えたのにこの台帳を変えていない PR（`Guardrail-ledger: <理由>` で通す。workflow の action の版の差し替えだけは見ない） | 背景のない柵が足され続けて無駄にきつくなるのを防ぐ（2026-12-17、オーナーの方針） | 柵の数が少なくなり、台帳を見なくても把握できるとき |
| `Check agent skills and instruction docs`（`check:agent-harness`） | 共有スキルの配布のずれ、指示書が指す script・パス・リンクの不在、`AGENTS.md` より先に読まれる `.hermes.md`・`AGENTS.override.md` | 共有スキルの正本とリンクを手で確かめていた（#712）。消えたファイルを指す指示書があった（#2153） | 指示書の仕組みを変えたとき |
| `Check ADR structure and index` | 形の崩れた ADR、索引の漏れ | ADR を採用根拠・判断・代償を追える形にそろえた（#914） | ADR をやめたとき |
| `Check import boundaries (ast-grep)`（`rules/ast-grep/`） | 境界を破る import | [ADR 0002](../adr/0002-feature-boundaries.md)（2026-07-07）。2026-12-19、LP の実演をルームの実物の部品で見せるため（オーナーの依頼）、landing → room の公開境界だけを許した。逆向きは禁止のまま。LP が実物の部品を使わなくなったら、この許可を外す | 境界の決まりをやめたとき |
| `Check feature directory layout` | 配置の決まり（フラットか 5 箱）を外れた feature | 配置規約を機械で確かめるため（2026-07-13） | 配置の決まりをやめたとき |
| `Check generated design tokens`・`Lint DESIGN.md` | DESIGN.md と違う色・文字 | 色トークンをそろえた（#902、[ADR 0027](../adr/0027-color-tokens-and-lint.md)） | DESIGN.md をやめたとき |
| `Check D1 migration numbers` | D1 migration の番号の重複 | 並行するブランチで同じ番号を使っても git が衝突せず、レビューで見落とされる（2026-07-09） | D1 をやめたとき |
| `Check merged RoomDO migrations are immutable` | マージ済みの RoomDO migration の書き換え | 適用済みの migration を変えるとルームが開けなくなる（2026-07-12） | 外さない |
| `Check dependency graph`（`npm ls`） | 推移依存の optional peer の不整合 | `npm ci` だけでは見つからなかった（ci.yml のコメント） | npm が `ci` で止めるようになったとき |
| `peer-motion-fast.spec.ts`（unit）・`peer-note-motion.spec.ts`（`layout`・`browser`） | ほかの人が付箋をとても速く動かしたときの、跳ね・遅れ・飛び・行き過ぎ・カーソルとのずれ。unit は動きの計算を決まった手の動きと回線で見る（毎回同じ結果）。browser は盤面がその計算どおりに描くかを、盤面に関わるファイルを変えたときだけ見る。どちらも時計を手で進め、機械の混み具合で結果を変えない（実時間で動かしていた browser は、混んだ CI で位置が遅れて届き、関係の無い #2559 を止めた） | 2026-12-26、オーナーの差し戻し（#2538 の確認カード）。一定の速さでしか測っておらず、速く動かして離すと飛び、カーソルから離れるのを見落としていた | ほかの人の付箋の途中の動きを見せるのをやめたとき。上限の値は、見え方を変えると決めたときに一緒に変えてよい |
| `layout`（PR）・`browser`（便の前） | 画面の配置・到達性の崩れ | [ADR 0053](../adr/0053-layout-check-on-ui-prs.md)、[ADR 0050](../adr/0050-browser-before-release-train.md) | ADR を改めたとき |
| Deploy の `e2e`（便の前） | 本物の画面とサーバーを通して、2 人で入る・付箋を書く・投票する・読み直して残る、のどれかができない版の公開。1 回やり直し、2 回とも落ちたときだけ止める | 部品と統合のテストだけでは、画面とサーバーのつなぎ間違いに気づけない（2027-01-01、オーナーの決定、[ADR 0078](../adr/0078-short-e2e-before-release-train.md)） | 本物の不具合でない理由で、1 か月に 2 回便を止めたとき |
| Train check（develop へのマージの後） | 何も止めない。便の門の `browser` と `e2e` を先に回し、落ちたら `ib mend` が直す。便の門はそのまま残す | 2027-01-01 の夜、#2668 が E2E と画面の検査を壊したが、便の門でしか回らず、別の作業の担当が偶然見つけるまで気づかなかった（直しは #2689・#2691、[ADR 0081](../adr/0081-run-train-gate-checks-on-develop.md)） | 便の門から `browser` と `e2e` を外したとき。または、runner の順番待ちで PR の CI が目に見えて遅れたとき（回す回数を減らす） |
| `browser`・Train check の 30 分の上限（`timeout-minutes`） | 固まった検査が、次の検査を GitHub の既定の 6 時間まで待たせること | Train check は実行中の run を取り消さないので、1 つ固まると後ろが全部待つ（2027-01-02、ADR 0081） | 検査がふだん 15 分を超えるようになったら、上限を延ばす |
| Deploy の `gate` | 品質ゲートを通らない版の本番公開 | PR と同じ検査を公開する版で回す（ADR 0030） | 外さない |
| Deploy の `health-check` | `/api/health`・`/`・`/login` のどれかが 200 を返さない公開を、成功として記録すること。`/?check=app` は必ずアプリの Worker が描く | API が動いていても画面だけ壊れることがあるため（#1053、[ADR 0030](../adr/0030-ci-release-fatal-bug-bar.md)）。2026-12-24、`/` を入口の Worker が描いておいた HTML で返すと、アプリの故障に気づけなくなるので `/?check=app` を足した（[ADR 0073](../adr/0073-prerendered-public-pages-from-small-worker.md)） | 外さない。`/?check=app` は、入口の Worker をやめたら外してよい |

## GitHub の設定

2026-12-17 に `gh api` で読んだ内容（本番の鍵の置き場は 2026-12-18）。変えたときはここも直す。

| 柵 | 何を止めるか | 背景 | 外してよい条件 |
| - | - | - | - |
| develop の ruleset | PR を通らない変更、必須チェック 4 つの失敗、削除、force push。承認 0 人、最新への追従は求めない、Repository admin は PR のマージでだけ bypass | チームが PR で変更を追う。ループが admin で動き承認を待たない（[ADR 0031](../adr/0031-loop-development.md)・[0036](../adr/0036-loop-auto-merge-parallel-ci.md)・[0038](../adr/0038-loop-does-not-wait-for-owner-approval.md)） | 外さない |
| release の ruleset | 削除、force push、必須チェック 4 つが通っていない commit への更新。bypass なし（admin も） | 2026-12-17、release が無保護で、admin で動くループや人が直接 push すれば本番に出せた。Promote Release は `GITHUB_TOKEN` で CI の通った develop の先頭へ fast-forward するので通る（GitHub Actions は bypass に入れられないため、PR 必須ではなく必須チェックで守る） | 外さない |
| Deploy を push で起動しない | release への push だけで本番に出ること | 同上。Promote Release は Deploy を明示的に起動している（`GITHUB_TOKEN` の push では起動しないため） | 外さない |
| `cloudflare` environment | release 以外のブランチで動く Deploy のジョブ（`deploy-api`・`deploy-app`） | 同上。Deploy は手動でも起動でき、別のブランチの workflow で本番に出せた | 外さない |
| 本番の鍵（`CLOUDFLARE_API_TOKEN`）を `cloudflare` environment の secret に置く | release 以外のブランチの workflow（PR のブランチを含む）が本番の鍵を読むこと。リポジトリの secret には置かない。プレビューは権限の狭い別の鍵（`PREVIEW_CLOUDFLARE_API_TOKEN`）を使う | 2026-12-18、鍵がリポジトリの secret にあり、environment の制限をかけても PR のブランチの workflow から読めた。鍵は D1 Write・Workers Scripts Write・Workers Routes Write・Zone Read・Account Settings Read で作り直した（1Password の `idea-boost-cloudflare-prod-deploy`） | 外さない |
| main の ruleset | main への PR なしの変更（承認 1 人） | 背景不明。main ブランチは今は無いが、誰かが main を作れば保護が効くので残す | main を使わないと決めたとき |
| `github-pages` environment | 決めたブランチ以外からの Pages の公開 | 不明（deploy-pages.yml の既定） | Pages をやめたとき |
| org（engineer-first）の ruleset | 無い。org は Free プランで org の ruleset を使えない（API が `Upgrade to GitHub Team` で 403、2026-12-17） | — | — |

### 残る穴

- `CLOUDFLARE_ACCOUNT_ID` はリポジトリの secret のまま。プレビューも使い、値はアカウントの識別子で鍵ではない（wrangler の設定に書いてある）。
- org のメンバーの既定の権限は全リポジトリで admin（`default_repository_permission: admin`、2026-12-17、背景不明）。admin は ruleset を書き換えられ、develop の PR のマージで bypass できる。

## 管理の口（Cloudflare とアプリ）

運営者だけが使う画面と API を、公開の ideaboost.dev から外して守る柵（[ADR 0071](../adr/0071-admin-origin-behind-access.md)、[管理の口](../operations/admin-origin.md)）。2026-12-18 に API で読んだ内容。

| 柵 | 何を止めるか | 背景 | 外してよい条件 |
| - | - | - | - |
| Access アプリ「Idea Boost Admin」 | admin.ideaboost.dev への、ideaboost の Cloudflare アカウントのメンバー以外の到達。ログインは Cloudflare だけ（「アカウントのメンバー」の条件は Cloudflare のログインでしか一致せず、Google のログインは拒否されたため、2026-12-18） | 管理の口がアプリ自前のセッションと D1 の権限だけで守られていた（2026-12-17） | 管理の口をやめたとき |
| 管理の Worker の入口（[admin-gate.ts](../../workers/lib/admin-gate.ts)） | Access の JWT の無い要求、D1 に Google アカウントの無い人、別のオリジンからの書き込み。workers.dev とプレビューの入口は開けない | Access の設定を外したり誤ったりしても開かないため。別のオリジンからの書き込みはレビューで見つかった（#2288） | 管理の口をやめたとき |
| 公開の Worker で管理の口を閉じる（`ADMIN_ORIGIN`） | ideaboost.dev での管理の画面と API（運営者の Cookie でも 404） | 公開の画面のスクリプトや公開の Cookie の盗難で、管理の操作に届かないため（#2289） | 外さない。専用環境は `ADMIN_ORIGIN` が無く、今は閉じない |

## 指示書から外した決まりと、代わりに守る柵

| 外した文 | 代わりの柵 |
| - | - |
| `.hermes.md`・`AGENTS.override.md` を足さない | `check:agent-harness` |
| 変更範囲の lint・型・テストは Stop と pre-push が回す | `verify-on-stop.sh`・`pre-push` |
| `contracts/` と RoomDO の境界を保つ（import の部分） | `check-boundaries.sh`・ast-grep |
