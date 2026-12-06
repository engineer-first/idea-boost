---
id: "0041"
date: "2026-12-06"
---

# ADR 0041: Workerに入る変更のPRでは、マージ前に本番構成のsmokeを回す

## Context

必須チェック smoke は、OpenNextでbuildしたNext.jsのWorkerとapi-workerを `wrangler dev`（ローカルのworkerd）で起動し、APIの疎通とトップ・ログインが200を返すかを確かめる。ADR 0030 で、PRではsmokeをジョブごとskipped（成功扱い）にし、代わりにCIの build がPreview用bundleをworkerdで起動して確かめる形にした。ADR 0040 でPreview用bundleの作成を `preview` ラベルのPRだけに移したため、ラベルのないPRでは、buildしたWorkerを起動する確認がマージ前に1つも走らなくなった。

2026-12-06、Renovateの next 16.5.0 の更新PRは、PRの必須チェック（smoke は skipped）を通って自動マージされた。developへのマージ後のsmokeで、OpenNext 1.20.19 上ですべてのページが500になると分かった。修理のループ（mend、毎時起動）が約50分後に戻した。本番には出ていない。lint・型・unit・Worker・browser・`build:cf` はすべて成功しており、OpenNextの変換後のWorkerを起動しないと分からない不具合だった。

## Decision

依存・ツールの版、ビルドと起動の設定、Workerに入るコードを変えたPRでは、マージ前に本番構成のsmokeを回す。Cloudflareに資源は作らず、CIのrunnerの中でローカルのworkerdで起動する。文書・エージェント指示・CI以外のworkflow・Renovateの設定のように、buildしたWorkerが変わらない変更だけのPRでは省き、developへのマージ後とリリース時に回す。

smokeのジョブは、ほかの変更範囲で決める検査と同じく常に起動し、ジョブの中でステップを飛ばす。範囲の判定に失敗したら省かずにジョブを失敗させる。ジョブごとskippedにはしない。ジョブごとのskippedは成功として扱われ、検査が走っていないことが必須チェックの結果から読めないためである。smokeは自分でbuildするので、buildのジョブを待たずに並列に走らせ、PRの待ち時間を延ばさない。

自動マージの対象を絞るのではなく検査を足すのは、依存の更新を人が触らない方針（2026-12-05）を保つためである。

### 本ADRで決定しないこと

どのファイルをsmokeの対象にするかの一覧は [scripts/ci-scope.mts](../../scripts/ci-scope.mts) と[テスト方針のCIで回すタイミング](../development/testing.md#ci-で回すタイミング)へ委譲する。smokeが確かめるページと手順は [scripts/smoke-test.sh](../../scripts/smoke-test.sh) に置く。止めた依存の更新を戻す手順は[依存関係の保守](../development/dependencies.md#ループが拾うpr)に置く。

## Consequences

- 良い影響：OpenNextの変換や `wrangler` の構成で起動できなくなる依存・設定の変更を、developへ入る前に止められる。依存の自動マージとループのauto-mergeは、smokeの成功を待ってから取り込む。
- 悪い影響：対象のPRごとに、smokeのジョブ（依存のインストール・`build:cf`・起動、developでの実績で約1分半）のrunnerが1つ増える。公開リポジトリのため費用は増えない。buildと並列なので、PRの待ち時間はbrowserなどほかの必須チェックで決まる。
- 中立：PRで省いた変更が起動を壊した場合は、これまでどおりdevelopへのマージ後のsmokeで赤になり、mend（毎時起動）が直すか原因のPRを戻す。
- 保証しない範囲：smokeは入口のページとAPIの疎通だけを見る。ルーム画面の操作・WebSocketの配線はADR 0030 のとおりCIで検査しない。
- 見直す条件：smokeの不安定な失敗でPRが止まる回数が目立つとき、またはsmokeが律速になってPRの待ち時間が延びたとき。

## Alternatives Considered

- 依存のPRだけ `preview` ラベルを付けてPreviewを作る：Cloudflareに PRごとのWorkerとD1を作ることになり、ADR 0040 の判断（見ないPRで資源を使わない）に反する。オーナーの希望で採らない。
- 本番で動く依存の自動マージをやめ、ループが確かめる：落ちた理由は人やループの見落としではなく、起動して確かめる検査がPRに無かったことで、ループが拾っても同じ検査を手で回すことになる。採らない。
- 依存の変更（`package.json`・lockfile・`mise.toml`）のPRだけで回す：Workerに入るコードの変更でもOpenNextの変換で起動が壊れうるうえ、追加の待ち時間がないため、範囲を広げた。

## Related ADRs

- ADR 0030：PRではsmokeをジョブごとskippedにする点を本ADRで変える。developへのマージ後とリリース時にsmokeを回すこと、変更範囲で検査を絞ること、それ以外のCIの判断は残る。
- ADR 0040：Preview用bundleを `preview` ラベルのPRだけで作る判断は残し、その代わりにPRで起動を確かめる手段を本ADRで足す。

## References

- 判断の出どころ：依存を変えるPRではマージ前にsmoke相当を必ず走らせ、Cloudflareに資源を作らない形を優先する、は 2026-12-06 のオーナーの指示。Workerに入るコードの変更まで対象を広げること、ステップを飛ばす形は AI の提案。
- 自動マージされたPR：[#1741](https://github.com/engineer-first/idea-boost/pull/1741)（smoke は SKIPPED）。developの失敗：[CI run 47582101837](https://github.com/engineer-first/idea-boost/actions/runs/47582101837)。戻したPR：[#1745](https://github.com/engineer-first/idea-boost/pull/1745)。止めを外す条件：[#1744](https://github.com/engineer-first/idea-boost/issues/1744)。上流の不具合：[opennextjs-cloudflare#1530](https://github.com/opennextjs/opennextjs-cloudflare/issues/1530)。
- smokeのジョブの所要時間：developの [CI run 47603545070](https://github.com/engineer-first/idea-boost/actions/runs/47603545070)（72秒）、[47586687512](https://github.com/engineer-first/idea-boost/actions/runs/47586687512)（80秒）。
- 委譲先：[CI](../../.github/workflows/ci.yml)、[変更範囲の判定](../../scripts/ci-scope.mts)、[smoke](../../scripts/smoke-test.sh)。
- コードの確認日：2026-12-06。
