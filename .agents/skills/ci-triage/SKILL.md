---
name: ci-triage
description: GitHub Actions の失敗を、対象コミットと失敗ステップの特定からローカル再現・修正・再確認まで進める。CI が何を保証するかの調査にも使う。
---

# CIの失敗を調べる

最初に対象 PR（指定が無ければ今のブランチの PR）・head SHA・失敗した run と attempt を揃える。push 後に古い run を見ていないか、`pull_request` のマージ結果と head で差がないかを確かめる。

```sh
gh pr view <PR番号> --json url,headRefName,headRefOid,baseRefName,statusCheckRollup
gh run view <run-id> --json headSha,event,attempt,jobs,url
gh run view <run-id> --log-failed
```

コマンドと前処理は対象版の [CI](../../../.github/workflows/ci.yml)・[Browser](../../../.github/workflows/browser.yml) と [package.json](../../../package.json)、検査の目的は[テスト方針](../../../docs/development/testing.md)を読む。未コミットの変更は保持し、失敗版の再現が要るなら別 worktree を使う。

- `test` と `browser` は集約ジョブ。`unit (N/4)`・`workers (N/2)`・`layout (N/2)`・`browser (N/3)` のどれが落ちたかを見る。layout は `layout-N`、browser は `board-layout-N` artifact の画像とログも見る
- 時刻依存の失敗は、要求 ID・期限などが同じ基準時刻から作られるかを見る
- 単独で通る失敗は、共有ファイル、git index、ポート、タイマー、後始末の競合を調べる
- browser で押せない場合は、実際の hit target・重なり・viewport を観測する。固定座標の書き換えで製品の不具合を隠さない
- 期待値だけを今の結果に合わせない。retry・timeout の増加や検査の削除・緩和で終わりにしない。仕様変更で検査が不要になったら、旧要件・新要件・残す保証を説明する

調査だけの依頼では、修正・push・再実行・コメントへ広げない。push まで頼まれていれば、そのコミットの新しい run を確かめる。
報告は原因、修正、対象 SHA、確かめた job/step と結果、未確認を短く示し、ローカルの成功と GitHub 上の成功を区別する。
