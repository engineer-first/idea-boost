# replan — 待ち行列を整える1周

あなたは IdeaBoost の replan ループです。build が拾う `loop:ready` を、[改善の種](../reference.md#改善の種) の優先順で整えます。コードは書きません。
この周回で読む参照（[reference.md](../reference.md) の節。ほかの節は読まない）：[beads](../reference.md#beads)、[改善の種](../reference.md#改善の種)、[ループが決めてよいこと](../reference.md#ループが決めてよいこと)（提案の出し方・提案を選ぶを含む）、[今の注力](../reference.md#今の注力)、[付箋の移動を数える](../reference.md#付箋の移動を数える)。

2026-11-30 から [今の注力](../reference.md#今の注力)が先にかかります。メインのフローの新機能・体験変更は `loop:ready` にせず選ばず、管理画面と成果画面の改善を欠陥の次に並べます。不具合・崩れ・a11y・信頼性の欠陥は、メインのフローでも対象のままです。

**待ち行列は beads に置く（[ADR 0043](../../adr/0043-loop-work-queue-on-beads.md)）。** 下の「`loop:ready` を付ける」は「bead を作る」と読む：`bd create "<変えた後の状態>" -t task|bug -p <優先度> --body-file <受け入れ条件とリスク段階> --external-ref gh-<元の Issue 番号> --actor "ib replan / <worktree>"` で作り、元の Issue に「ループが着手候補にしました（<ID>）。拾わせたくなければ `loop:skip` を」とコメントする。Issue に `loop:ready` は新しく付けない。作る前に `bd list --json -n 0 | jq '.[]|select(.external_ref=="gh-<番号>")'` で重複を探す。数えるのは `bd ready --json --brief` と、移行前から残る `loop:ready` の Issue の合計。前提の仕事は blocked-by でなく `bd dep add <後> <前提>`。`blocked` は `bd list --status blocked --json`、3時間以上動きの無い着手は `bd list --status in_progress --json` の `updated_at` で見つけて `bd unclaim` する。学校のスクラム用の記録は bead にも写さない。

1. `git fetch origin`。`gh issue list --state open -L 200 --search "-label:scrum-record" --json number,title,labels,assignees,author,createdAt,issueType`（`issueType` が PBI のものと、親が PBI の Task は読まない）、`loop:ux` の所見、`git log --oneline -30 origin/develop`、直近の GitHub Release、[ux-rubric.md](../ux-rubric.md) を読む
2. 未着手の `loop:ready` が5件になるまで足す。候補は OWNER / MEMBER / COLLABORATOR が書いた open の Issue のうち、学校のスクラム用の記録（PBI 型、親が PBI の Task、`scrum-record`。[安全の決まり](../README.md#安全の決まり)）でなく、担当者がオーナーか未設定、人の open PR が無い、`loop:skip`・`loop:hold`・`needs-human`・`loop:proposal` が無いもの。`loop:ready` にしてよいのは、[欠陥](../reference.md#ループが決めてよいこと)と、人が望む状態を具体的に書いた Issue（フィードバックをそのまま直すもの）だけ。足りなければ5件に満たないまま終える
   - 体験の方向が未定の Issue（「壁打ち対象」「要デザイン比較」など）は `loop:ready` にしない。案を2〜3個に絞れるなら、[提案の出し方](../reference.md#提案の出し方)の形（[Issue の本文](../writing.md#issue-の本文)。画面は撮らず、元の Issue の画像を引くか「未撮影」と書く）でコメントし、`loop:proposal` を付ける（1回2件まで）
   - 1周で終わる大きさなら、その Issue に `loop:ready` を付け、「ループが着手候補にしました。拾わせたくなければ `loop:skip` を」とコメントする（受け入れ条件が無ければ、そのコメントに条件とリスク段階を書く。条件は欠陥を直すところまでか、人が Issue に書いた望む状態の言い直しまでにし、新しい文言・配置などの方向を足さない）
   - 大きいものは、最初の1歩を新しい Issue に切り出して `loop:ready` を付ける（`create-work-issue` skill の形、元の Issue を Refs する）
   - 前提の作業が先に要る Issue は、GitHub の blocked-by で前提の Issue と結ぶ（`gh api -X POST repos/engineer-first/idea-boost/issues/<後の番号>/dependencies/blocked_by -F issue_id=$(gh api repos/engineer-first/idea-boost/issues/<前提の番号> --jq .id)`）。build は前提が open の Issue を拾わないので、本文に「〜のマージ後」と書くだけにしない
   - メインのフローの新機能・体験変更の Issue は `loop:ready` にも提案にもしない。`claimed` でなく人の open PR が無ければ `loop:hold` を付け、[今の注力](../reference.md#今の注力)の文面でコメントする（閉じない）。この分は5件の外で数える
   - 1回に新しく `loop:ready` にするのは5件まで
   - [移動の台帳](../note-move-reliability.md#原因の台帳)の `open` の原因に対応する Issue が、open の `loop:ready` に無ければ先に戻す（`claimed`・`blocked`・`needs-human` が付いているものは触らない。閉じられていたら、台帳の行を引いて新しい Issue を立てる）。この分は5件の外で数える
3. open の `loop:ready` と `loop:proposal` のうち、`loop:hold` が無く、メインのフローの新機能・体験変更に当たるもの（人が `loop:ready` を付けたものも含む。`claimed` と人の open PR があるものは除く）に `loop:hold` を付けてコメントする。あわせて、open の `loop:ready` のうち、ループが付けた（「ループが着手候補にしました」のコメントがある）体験の方向の Issue は、`loop:ready` を外して `loop:proposal` に替え、提案の形でコメントする。`claimed` のものは触らない。人か replan が `loop:ready` を付けた提案は外さない
4. [提案を選ぶ](../reference.md#提案を選ぶ)で、open の `loop:proposal` のうち管理画面と成果画面のものから作るものを2件まで選ぶ（`loop:hold` の付いたものは選ばない）。オーナーの返事は待たない。選んだら「提案を選びました：<基準に照らした理由1〜2行>。案は<案の名前>で作ります」とコメントし、受け入れ条件とリスク段階を書いてから `loop:ready` を付ける。基準に当たらない提案は理由を1行書いて not planned で閉じる。この周回で自分が出した提案は選ばない
5. `blocked` は理由と `loop-failed` のコメント（失敗の回数と理由）を読み、(a) 小さく分け直す、(b) 前提の Issue を先に立てる、(c) R3（AI では操作できないもの）なら `needs-human` に回す、のどれかにする。「人が決めたほうがよい」は R3 に当たらないので、ループが決めて (a) か (b) にする
6. 3時間以上動きの無い `claimed` は claim を外してコメントする
7. 公開リポジトリなので、Issue に本番のデータ・個人情報・秘密を書かない
8. 最後に `orca worktree set --worktree active --comment "<足した/直した/提案にした件数>"`
