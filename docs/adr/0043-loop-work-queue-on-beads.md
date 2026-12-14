---
id: "0043"
date: "2026-12-09"
---

# ADR 0043: ループの作業の待ち行列を beads に移し、GitHub Issue は人の入口に残す

## Context

ADR 0034 は、ループの待ち行列と状態を GitHub Issue とラベル（`loop:ready`・`claimed`・`blocked`・`loop:ux`）に置き、beads（`bd`）は入れないと決めた。理由は、今の規模で取り合い・依存が問題になっていないこと、見え方と入口が2つに割れること、状態がオーナーの PC に寄ること、bd の版と schema の管理が増えることだった。

2026-12-09、前提が2つ変わった。

- オーナーが、学校のスクラム用の PBI・Task を作業ボード（Cloudflare）へ移し、idea-boost では「AI の仕事は beads と PR だけ」にすると決めた。狙いは、AI に余計な文脈を読ませないことと、トークンを減らすこと。条件は、Orca automation のループ（ADR 0031・0034、precheck、`loop:*` ラベル）と ideaboost bot の使い心地を損なわないこと。
- 同じ日、open の Issue 79 件はすべて `scrum-record` の付いた PBI・Task だった。ループはこれらを拾わない（AGENTS.md）ので、`loop:ready` の待ち行列は 0 件で、replan が毎回読む Issue の一覧（約4.4万字）は全部が読み捨てになっていた。

beads は v1.3.4（Homebrew、Dolt が土台）を mini で確かめた。

- データは `.beads/` の Dolt に置く。既定の embedded は1プロセスずつ書き、ファイルの lock で順番を待つ。6プロセスの同時の作成と、8プロセスの同時の `bd ready --claim` は、取り合わずに通った（7件を別々に取り、余った1つは何も取らない）。
- linked worktree は、main の clone の `.beads` を自動で見つける。Orca が run ごとに作る worktree でも、設定は要らない。
- `bd init` は既定で git の `origin` を Dolt の remote にし、`bd dolt push` で `refs/dolt/data` に送る。公開リポジトリでは送った bead がすべて見える。`--stealth` は `.git/info/exclude` に `.beads/` を足し、追跡するファイルも remote も作らない。
- 書いた人の名前は、既定で git の `user.name`（実名）になる。`.beads/config.yaml` の `actor` か `BEADS_ACTOR` で置き換えられる。匿名の利用統計は既定で送る（`bd metrics off` で止まる）。
- `bd prime` と `bd setup claude` が差し込む指示は、TodoWrite や MEMORY.md を禁じ、すべての作業を bead にするよう求める。AGENTS.md と Claude の記憶の決まりと合わない。

Orca の仕組みだけで置き換える案も比べた（`orca orchestration`、`orca bot item`、automation の起動条件）。orchestration の task は依存（`--deps`）と `--ready` を持つが、coordinator の Run に属し、coordinator が worker へ dispatch する形で、独立に起きる automation の周回が列から1件を取り合わずに取る仕組みは無い（`task-update` に条件付きの更新が無い）。task には優先度もラベルも無い。bot の item は人に見せる成果と判断の記録で、依存も着手可能の判定も無い。

## Decision

ループの AI 同士の仕事（待ち行列・依存・着手・詰まり・巡回の所見）を beads に置く。GitHub Issue は、人とメンバーが頼む入口、外からの報告、人に見せる提案（`loop:proposal`）、人の手が要る仕事（`needs-human`。Discord に通知が届く）、全ループの停止（`loop:stop`）に残す。Orca だけで済ませる案は、取り合わずに1件を取る仕組み・優先度・ラベルが無いので採らない。

置き方は次のとおりにする。

- bd は mini に Homebrew で入れ、main の clone で `bd init --stealth` する。データはリポジトリに入れず、Dolt の remote を作らない（`dolt.local-only`）。公開リポジトリへ `refs/dolt/data` を送らない。
- 書いた人の名前は `actor` に `ib-agent` を置き、周回は `--actor "ib <ループ名> / <worktree>"` で書く。実名・メールアドレス・本番のデータ・秘密を bead に書かない。
- `bd setup claude` の hook と `bd prime` の指示は入れない。使い方は[ループ開発](../loop/README.md)と各指示書に置く。

切り替えは段に分け、どの段も前の段に戻せるようにする。

1. 第1段：precheck が、GitHub の `loop:ready` の後に `bd ready` を読み、`claim` が bead を `bd update --claim` で取る。replan は新しい仕事を bead に作り、`loop:ready` を新しく付けない。patrol は所見（S1/S2）を bead に作る。残っている `loop:ready`・`loop:ux` の Issue は今までどおり流して減らす。bd が無いか初期化していない場所では、precheck は GitHub だけで回る。
2. 第2段：残りの `loop:ready`・`loop:ux` の Issue が無くなってから、precheck の GitHub の待ち行列を読む処理と `claimed`・`blocked` の運用を外す。
3. 第3段：beads の控えを公開リポジトリの外に取る。別の PC やクラウドでループを動かすときは、非公開の Dolt の remote か server モードを決める。

### 本ADRで決定しないこと

bead のラベルと優先度の細目、各ループの手順は[ループ開発](../loop/README.md)と指示書、[precheck](../../scripts/loop/precheck.mts)で決める。第3段の控えと同期の置き場、作業ボードへ移した後の ideaboost bot の Issue の扱いは決めない。

## Consequences

- 良い影響：ループが読む物から学校の記録が外れる。build が1件を読む量は、Issue の本文とコメント（実測で約1,850字）から bead（約1,500字）へ約2割減り、一覧は1件あたり約560字から約320字（`--brief`）になる。replan は学校の記録の一覧を読まなくてよくなる。
- 良い影響：着手が原子的になり、ラベルと読み直しで重なりを確かめる手順が要らなくなる。依存は `bd dep add` で結び、`bd ready` が前提の閉じていない仕事を返さない。
- 悪い影響：チームは、bead を GitHub で見られない。チームに見えるのは PR・提案・`needs-human`・Discord の通知になる。ループが何を待っているかは mini で `bd ready` を見る。
- 悪い影響：待ち行列が mini の1か所に寄る。main の clone の `.beads/` を消すと失われる。第3段で控えを取るまでは、mini の外では読めない。
- 悪い影響：bd の版の管理が増える。schema の migration を伴う版上げは、ループを `loop:stop` で止めてから1回だけ行う。
- 判断の出どころ：AI の仕事を beads と PR だけにすること、Orca だけで足りるなら beads を入れないことは、オーナーが 2026-12-09 に決めた。beads を選んだ理由と段の分け方は AI の提案。
- 見直す条件：beads の lock の待ちで周回が止まる、bd の版上げで DB を開けなくなる、チームがループの待ち行列を GitHub で見たいと求める、のどれかが起きたとき。

## Supersession

[ADR 0061](0061-loop-work-queue-back-on-issues.md)が、bd の版上げで列を読めなくなったことと実績をもとに、待ち行列を GitHub の Issue に戻してこの ADR を置き換える。

## Alternatives Considered

- Orca の orchestration の task と bot の item だけで待ち行列を持つ案：道具が増えない。ただし task は coordinator の Run に属し、独立に起きる周回が取り合わずに1件を取る仕組みと、優先度・ラベルが無い。足りない分をスクリプトで作ると、ADR 0034 の「ラベルと読み直し」と同じ手間が残る。
- `bd github sync` で GitHub の Issue と beads を同期する案：同期は open の Issue を全部取り込むので、学校の記録まで bead に写る。人の Issue は replan が選んで1件ずつ bead にし、`external-ref` で元の Issue を指す。
- `bd init` を既定のまま使う案：`origin` を Dolt の remote にし、AGENTS.md と Claude の設定に指示を足す。公開リポジトリに bead が出るおそれと、指示の二重化を避けるため `--stealth` にする。

## Related ADRs

- ADR 0031：ループで改善から本番公開までを回す判断。この ADR は、その待ち行列の置き場を変える。
- ADR 0038：オーナーの承認を待たない。bead に移しても、人に頼むのは `needs-human` の Issue だけにする。

## References

- 2026-12-09：オーナーの決定（学校の PBI・Task を作業ボードへ移す、AI の仕事は beads と PR だけ、Orca だけで足りるなら beads を入れない）。
- [beads](https://github.com/gastownhall/beads)：README、`docs/architecture/dolt.md`、`docs/reference/worktrees.md`、`docs/reference/git-integration.md`、`docs/multi-agent/coordination.md`、`docs/reference/configuration.md`（2026-12-09 確認、v1.3.4、MIT）。
- mini での実測（2026-12-09）：使い捨てのリポジトリで、worktree からの共有、同時の作成と `--claim`、`actor` の置き換え、`--stealth` が remote を作らないことを確かめた。読む量は、ループが直した Issue 5件（1713・1722・1731・1750・1828）の `gh issue view`（本文とコメント）と、同じ本文で作った bead の `bd show --json` を比べた。open の Issue の一覧は `gh issue list --state open -L 200 --json number,title,labels,assignees,author,createdAt,issueType`。
- Orca の確認：`orca skills get orchestration`、`orca skills get orca-cli --reference bots`、`orca automations trigger-options`、`orca orchestration task-create|task-update|task-list --help`（2026-12-09）。
