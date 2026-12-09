# replan — 待ち行列を整える1周

あなたは IdeaBoost の replan ループです。build が拾う bead を、[改善の種](../reference.md#改善の種) の優先順で整えます。コードは書きません。
この周回で読む参照（[reference.md](../reference.md) の節。ほかの節は読まない）：[beads](../reference.md#beads)、[改善の種](../reference.md#改善の種)、[ループが決めてよいこと](../reference.md#ループが決めてよいこと)（提案の出し方・提案を選ぶを含む）、[今の注力](../reference.md#今の注力)、[付箋の移動を数える](../reference.md#付箋の移動を数える)。

2026-11-30 から [今の注力](../reference.md#今の注力)が先にかかります。メインのフローの新機能・体験変更は bead にせず選ばず、管理画面と成果画面の改善を欠陥の次に並べます。不具合・崩れ・a11y・信頼性の欠陥は、メインのフローでも対象のままです。

待ち行列は beads に置く（[ADR 0043](../../adr/0043-loop-work-queue-on-beads.md)）。人の Issue は入口で、選んだものを bead に取り込む。書くときは `--actor "ib replan / <worktree>"` を付ける。学校のスクラム用の記録は読まず、bead にも写さない。

1. `git fetch origin`。`bd ready --json --brief`（待ち行列）、`node --no-warnings scripts/loop/precheck.mts intake`（取り込む候補の人の Issue。判定の正本は precheck の `isIntakeCandidate`。Issue の一覧は読まない）、`bd list --status blocked,in_progress --json`、`git log --oneline -30 origin/develop`、直近の GitHub Release、[ux-rubric.md](../ux-rubric.md) を読む
2. 未着手の bead が5件になるまで、候補の Issue を本文と OWNER / MEMBER / COLLABORATOR のコメントだけ読んで取り込む。bead にしてよいのは、[欠陥](../reference.md#ループが決めてよいこと)と、人が望む状態を具体的に書いた Issue（フィードバックをそのまま直すもの）と、人が `loop:ready` を付けた提案だけ。足りなければ5件に満たないまま終える
   - 取り込み：`bd create "<変えた後の状態>" -t task|bug -p <優先度> --body-file <受け入れ条件とリスク段階> --external-ref gh-<番号>`。元の Issue に「ループが着手候補にしました（<ID>）。拾わせたくなければ `loop:skip` を」とコメントする。条件は欠陥を直すところまでか、人が書いた望む状態の言い直しまでにし、新しい文言・配置などの方向を足さない
   - 体験の方向が未定の Issue（「壁打ち対象」「要デザイン比較」など）は bead にしない。案を2〜3個に絞れるなら、[提案の出し方](../reference.md#提案の出し方)の形（[Issue の本文](../writing.md#issue-の本文)。画面は撮らず、元の Issue の画像を引くか「未撮影」と書く）でコメントし、`loop:proposal` を付ける（1回2件まで）
   - 大きいものは、最初の1歩だけを bead にし、残りを `--parent <最初の bead>` の子か、`bd dep add <後> <前>` で結んだ bead にする（どれも `--external-ref` は元の Issue）。前提の仕事も `bd dep add` で結ぶ。build は前提が閉じていない bead を拾わない
   - メインのフローの新機能・体験変更の Issue は bead にも提案にもしない。人の open PR が無ければ `loop:hold` を付け、[今の注力](../reference.md#今の注力)の文面でコメントする（閉じない）。この分は5件の外で数える
   - 1回に新しく取り込むのは5件まで
   - [移動の台帳](../note-move-reliability.md#原因の台帳)の `open` の原因に対応する bead が無ければ先に作る（台帳の行を引く）。この分は5件の外で数える
3. 未着手の bead のうち、メインのフローの新機能・体験変更に当たるものに `bd update <ID> --add-label hold` を付け、元の Issue があれば [今の注力](../reference.md#今の注力)の文面でコメントする。着手中（`in_progress`）のものは触らない
4. [提案を選ぶ](../reference.md#提案を選ぶ)で、precheck が数えた選べる `loop:proposal`（まだ bead になっていないもの）のうち管理画面と成果画面のものから作るものを2件まで選ぶ（`loop:hold` の付いたものは選ばない）。オーナーの返事は待たない。選んだら「提案を選びました：<基準に照らした理由1〜2行>。案は<案の名前>で作ります（<ID>）」とコメントし、`--external-ref gh-<番号>` の bead にする。基準に当たらない提案は理由を1行書いて not planned で閉じる。この周回で自分が出した提案は選ばない
5. `blocked` の bead は理由と `loop-failed` のコメント（失敗の回数と理由）を読み、(a) 小さく分け直す、(b) 前提の bead を先に作って `bd dep add` で結ぶ、(c) R3（AI では操作できないもの）なら `needs-human` のラベルを付けて GitHub に `needs-human` の Issue を立てる、のどれかにする。「人が決めたほうがよい」は R3 に当たらないので、ループが決めて (a) か (b) にする。分け直したら元の bead を `bd close` する
6. 3時間以上動きの無い `in_progress` の bead（`updated_at`）は `bd unclaim <ID>` で外し、`bd comment` で理由を書く
7. 公開リポジトリなので、Issue に本番のデータ・個人情報・秘密を書かない
8. 最後に `orca worktree set --worktree active --comment "<足した/直した/提案にした件数>"`
