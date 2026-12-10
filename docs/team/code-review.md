# PRのレビュー

PR の正否は、CI の必須チェックと、作った context とは別の AI のレビューで確かめ、
人が最終判断を持つ。読む対象は PR の作者とレビューする人。レビューの手段を変えたときに更新する。

- 必須チェック：develop の ruleset が求める `lint`・`test`・`build`・`smoke`。中身は [ci.yml](../../.github/workflows/ci.yml)。実ブラウザの配置の検査（[browser.yml](../../.github/workflows/browser.yml)）は本番の便の前に回す（[ADR 0050](../adr/0050-browser-before-release-train.md)）。
- AI のレビュー：作った context とは別のサブエージェントや worker が差分を読む（`code-review`、UI は `ui-review`、認可に触れる変更は `authz-security-reviewer`）。ループでの決まりは [ループ開発](../loop/README.md#マージの決まり) に従う。
- 人の判断：ループの外の PR は、上の結果を見て人がマージを決める。

## CodeRabbit は止めた

CodeRabbit は 2026-12-10 に止めた。PR の作者に seat が無く無料枠で動いていたため、
最近の PR では「Review limit reached」の 1 コメントだけで指摘が 0 件になり、誰も読んでいなかった。
App は Organization に入ったままなので、[.coderabbit.yaml](../../.coderabbit.yaml) で
自動レビュー（`auto_review.enabled`）、「Review skipped」の通知コメント（`review_status`）、`CodeRabbit` のチェック（`review_progress`・`commit_status`）を切っている。ファイルを消すと既定値でどれも戻るので消さない。
CodeRabbit のコメントやチェックを待たず、`@coderabbitai` で手動レビューも頼まない。
経緯は [Issue #419](https://github.com/engineer-first/idea-boost/issues/419) にある。
