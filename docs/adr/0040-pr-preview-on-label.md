---
id: "0040"
date: "2026-12-05"
---

# ADR 0040: PR Previewは preview ラベルを付けたPRだけに作る

## Context

PR Previewは、すべての同じリポジトリのPRで、CIの build がPreview用のbundleを作って起動を確かめ、CIの成功後に公開していた。PRごとにWorkerとD1を作り、PRを閉じたときに `pull_request_target` で起動する処理が消していた。

2026-12-02 から、GitHub は Actions のポリシーで許可していない public リポジトリで `pull_request_target` の実行を止めるようになった。このリポジトリでは 12/2 23:52Z 以降、`pull_request_target` で起動する3つのworkflowがすべて起動前に失敗した。Previewの公開は続いたが、閉じたPRのWorkerとD1が消えずに残った。

あわせて調べると、直近100件のPRで人やループがPreviewのURLを参照した記録はなかった。開発の大半はAIエージェントが行い、レビューもAIが行う（ADR 0038）。

## Decision

PR Previewは、人が動く画面でPRを確かめたいときに `preview` ラベルを付けたPRだけに作る。ラベルのないPRでは、Previewのbuild・公開・保存先の作成をしない。ラベルを付けたら作り、付いたままのpushで更新し、ラベルを外したとき・PRを閉じたときに消す。

PRのコードからbundleを作る処理は、秘密を持たない別のworkflowに置き、CIから外す。公開と削除は、default branch の定義とプログラムで行う。`pull_request_target` は使わない。別のリポジトリからのPRは引き続き公開しない。

Previewを置く価値は人が見るときにしかなく、見ないPRのたびにCIの時間とCloudflareの資源を使う理由がないためである。

### 本ADRで決定しないこと

ラベルの名前、workflowの起動条件、公開・削除の手順と確認は[Preview運用](../operations/preview.md)へ委譲する。Previewの画面・API・保存先をPRごとに分ける方式は ADR 0012 のまま変えない。

## Consequences

- 良い影響：ラベルのないPRでは、CIの build にあったPreview用bundleの作成（1回のpushで約50秒）と、公開側のjob（1回のpushで3回起動し各30〜45秒、公開時はさらに約1分）、WorkerとD1の作成が走らない。
- 悪い影響：人が見たいときは、ラベルを付けてからbuildと公開を待つ。ラベルのないPRでは、Preview用bundleをworkerdで起動する確認がPRのCIで走らない。本番構成の起動確認（smoke）は develop へのマージ後とリリース時に引き続き行う。
- 中立：`pull_request` では別のリポジトリからのPRへ秘密が渡らない。ラベルは書き込み権限より弱い triage 権限でも付けられるが、build するのは同じリポジトリのブランチのコードだけである。
- 保証しない範囲：競合のあるPRでは GitHub が `pull_request` の workflow を起動しないため、競合を残したまま閉じたPRのPreviewは自動では消えない。
- 見直す条件：人がPRを動く画面で確かめる機会が増え、ラベルの付け忘れで待つことが多くなったとき。Previewそのものをやめるときは本ADRを置き換える。

## Alternatives Considered

- Actions のポリシーで `pull_request_target` を許可する：GitHub が既定で止めた仕組みを緩めることになり、リポジトリの外の設定に依存する。採らない。
- 閉じたときの削除だけを `pull_request` に替え、すべてのPRでPreviewを作り続ける：見ないPRで資源を使い続ける。オーナーの判断で採らない。

## Related ADRs

- ADR 0012：PRごとに画面・API・保存先を分ける判断は残し、Previewを作る対象だけを本ADRで変える。
- ADR 0030：PRごとの build にPreview用bundleの起動確認を含める点と、PR Previewが `name: CI` の成功を待つ点を本ADRで変える。それ以外のCIの判断は残る。

## References

- 判断の出どころ：2026-12-05 にオーナーが、PR Previewは既定では作らず、PRにラベルを付けたときだけ作ると決めた。`pull_request_target` を使わない置き換え方はAIの提案。
- [GitHubの変更告知（2026-12-02）](https://blog.github.com/changelog/2026-12-02-github-actions-will-block-pull-request-target-by-default-in-affected-public-repo/)、[pull_request_target の既定のポリシー](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target#default-policy-for-pull_request_target)（2026-12-05確認）。
- 起動に失敗した実行の例：[PR Workers Preview #8381](https://github.com/engineer-first/idea-boost/actions/runs/46998469534)（注釈「GitHub restricts `pull_request_target` on public repositories by default」）。
- 委譲先：[Preview運用](../operations/preview.md)、[Preview build](../../.github/workflows/preview-build.yml)、[公開・削除](../../.github/workflows/preview.yml)、[公開制御](../../scripts/preview-control.mts)。
- コードの確認日：2026-12-05。
