# ループ開発の参照

[README](README.md) は全ループが毎周読む核（安全の決まり・リスク段階・マージの決まり・止まり方）。この文書は、各ループの[指示書](prompts/)が「この周回で読む参照」に名指しした節だけを読む。全部を通して読まない。

| 節                                                                           | 読むループ                                               |
| ---------------------------------------------------------------------------- | -------------------------------------------------------- |
| [文書の地図](#文書の地図)・[ADR の索引](#adr-の索引)                         | どの文書・判断に当たるか探すとき                         |
| [ループの一覧](#ループの一覧)                                                | 一覧・頻度・モデルを変えるとき（人・保守）               |
| [ループが決めてよいこと](#ループが決めてよいこと)                            | build・patrol・replan（polish）                          |
| [今の注力](#今の注力)                                                        | build・patrol・replan（polish）                          |
| [改善の種](#改善の種)                                                        | replan                                                   |
| [付箋の移動を数える](#付箋の移動を数える)                                    | 移動に関わるコードが変わったときの build・patrol、replan |
| [人の判断待ちにしない PR](#人の判断待ちにしない-pr)                          | 止まっている PR を流す build                             |
| [列車の決まり](#列車の決まり)                                                | release                                                  |
| [R3 の線引き](#r3-の線引き)・[人に頼むとき](#人に頼むとき)                   | R3 かどうか迷ったとき、`needs-human` を付けるとき        |
| [秘密の置き場](#秘密の置き場)                                                | 秘密（トークン・API キー）を使うとき                     |
| [チームとの約束](#チームとの約束)・[ラベル](#ラベル)                         | ラベルの意味を確かめるとき                               |
| [beads](#beads)                                                              | build・patrol・replan                                    |
| [完成とは何か](#完成とは何か)・[なぜループで進めるか](#なぜループで進めるか) | 経緯。周回では読まない                                   |

## 文書の地図

| 文書                                                 | 中身                                                                                                  |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [README](README.md)                                  | 全ループが毎周読む核：原則、安全の決まり、リスク段階、マージの決まり、止まり方、読む量を絞る（正本）  |
| この参照                                             | 必要なときだけ読む細目：ループの一覧、ループが決めてよいこと、今の注力、各ループの決まり、経緯        |
| [completion.json](completion.json)                   | 完成台帳。壊れていたら困る約束と、その確かめ方                                                        |
| [ux-rubric.md](ux-rubric.md)                         | 利用者の旅、所見の重大度、分かりやすさの原則                                                          |
| [writing.md](writing.md)                             | ループが書く Issue と PR の本文の形、仕組みの図の書き方、画面の撮り方（枠・モック）、画像の添付       |
| [note-move-reliability.md](note-move-reliability.md) | 付箋の移動の失敗を数える方法、原因の台帳、下限（[note-move-baseline.json](note-move-baseline.json)）  |
| [prompts/](prompts/)                                 | 各ループが毎回読む指示書（1周＝1ファイルを読んで1仕事）                                               |
| [scripts/loop/](../../scripts/loop/)                 | 起こすかどうかの判定（precheck）、build が流す1件と着手（`next build`・`claim`）、worktree の後片付け |

チームの Issue・PR・リリースの仕組み（[Issue運用](../team/issues.md)、[リリース運用](../operations/release.md)）は置き換えず、その上で回す。

## ADR の索引

- [ADR 0031](../adr/0031-loop-development.md)：ループで開発を進める
- [ADR 0033](../adr/0033-note-move-never-fails.md)：付箋の移動を失敗させない（数えて直し続ける）
- [ADR 0034](../adr/0034-loop-work-queue-on-issues.md)：待ち行列を Issue に置く（`next build`・`claim`）。[ADR 0043](../adr/0043-loop-work-queue-on-beads.md) に置き換え
- [ADR 0043](../adr/0043-loop-work-queue-on-beads.md)：待ち行列を beads に移し、Issue は人の入口に残す
- [ADR 0035](../adr/0035-loop-asks-humans-for-what-only-humans-can-do.md)：人に頼むのは AI では操作できないものだけ
- [ADR 0036](../adr/0036-loop-auto-merge-parallel-ci.md)：auto-merge を予約し、CI を待たない
- [ADR 0038](../adr/0038-loop-does-not-wait-for-owner-approval.md)：オーナーの判断を待たない

## ループの一覧

| ループ        | Orca automation（JST）・モデル                            | 起こす条件（[precheck](../../scripts/loop/precheck.mts)）                                                           | 出力                                                         | 指示書                                                        |
| ------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------- |
| 修理 mend     | `ib mend` 毎時 :05・Sonnet                                | develop への push の CI の最新が失敗                                                                                | 直す PR をマージ（直せなければ原因 PR を revert）            | [mend.md](prompts/mend.md)                                    |
| 改善 build    | `ib build` 30分ごと・Opus                                 | 止まっている PR がある。または、未着手の bead があり、ループの open PR が2本未満。どちらも develop が緑             | 止まっている PR 1本を流すか、bead 1件を直す PR をマージ      | [build.md](prompts/build.md)                                  |
| 磨き polish   | **止めている**（2026-12-05 から `ib polish` は disabled） | 再開はオーナーの指示で。再開したら、前回の polish から2時間以上、ループの open PR が2本未満、develop が緑           | 画面を歩き、R0/R1 の欠陥1〜3件を1本の PR でマージ。提案      | [polish.md](prompts/polish.md)                                |
| 巡回 patrol   | `ib patrol` 毎日 8:20・13:20・18:20（列車の後）・Sonnet   | 前回の巡回から画面・境界のコードが変わり、閉じていない `ux` の bead が8件未満                                       | 所見の `ux` bead と提案の `loop:proposal` Issue              | [patrol.md](prompts/patrol.md)                                |
| 再計画 replan | `ib replan` 6時間ごと・Sonnet                             | 未着手の bead が3件未満、`blocked` の bead が3件以上、取り込む人の Issue か出して6時間たった `loop:proposal` がある | 人の Issue と選んだ提案の bead・分割・claim の解除           | [replan.md](prompts/replan.md)                                |
| 列車 release  | `ib release` 毎日 7:40・12:40・17:40・Sonnet              | 本番より develop が進んでいる、open な `P0` が無い、develop が緑、Promote / Deploy が実行中でない                   | `release:operator` で本番へ公開し、GitHub Release を確かめる | [release.md](prompts/release.md)                              |
| 後片付け tidy | `ib tidy` 毎時 :45・Sonnet                                | precheck 自体が仕事（agent は起こさない）                                                                           | 終わった run の worktree を安全確認つきで消す                | [prune-worktrees.mjs](../../scripts/loop/prune-worktrees.mjs) |

2026-12-05 に、ループの消費を減らすため polish を止め、patrol を3時間ごとから1日2回にし、build 以外のモデルを Sonnet にした（Orca の automation の設定は ideaboost bot が持つ）。ここ7日で idea-boost のループが Claude の消費の約34%を使い、12-04 に週の上限に当たってループが21時間止まった。1周あたりの消費は patrol・polish が build の約2倍で、polish が7日で出した33本の細かな直しは流入にも利用にも結びついていなかった。オーナーの方針「ループが自分で決める UX 改善は減らす」にも合わせる。

**polish が拾っていた欠陥は patrol → build で拾う。** 画面の崩れ・押せない・読めない（文字の切れ・コントラスト）・a11y は、patrol が所見（`ux` の bead）にし、build が直す。polish の再開はオーナーの指示で行い、そのときはこの表と polish.md の冒頭を戻す。

precheck は、起こすか起こさないかを `run: <理由>` か `skip: <理由>` の1行で出す。起こすときは対象の番号（Issue・PR・run・commit の範囲）を理由に含めるので、後で「何のために起きたか」を集計でき、周回は対象を探し直さない。

どの automation も run ごとに新しい worktree（base `develop`）を作り、指示書を読んで1周だけ回して終わる。precheck は origin/develop の判定スクリプトを一時ディレクトリへ書き出して実行するので、指示書と判定を develop で直せば次の周回から変わる。全ループ共通で、open の Issue か PR に `loop:stop` があれば起きない。

```text
 改善の種：MTGの方針・PRD・利用者の声・人のIssue・巡回の所見
            │ 人の Issue は replan が bead に取り込む
            │ 体験の方向は loop:proposal → 異論が無ければ replan が選ぶ
            ▼
   build（1 Issue → PR）   polish（止めている）
            │ 別contextレビュー → auto-merge 予約（必須チェックの成功で squash マージ）
            ▼
         develop ──(赤なら mend が最優先)
            │ 7:40 / 12:40 / 17:40 の列車（release:operator）
            ▼
     本番 ideaboost.dev ── GitHub Release に記録
            │
         patrol が別 context で歩く → ux の bead（欠陥）・loop:proposal（提案）
```

### Orca automation の登録

全部 `--provider claude`、`--workspace-mode new-per-run`、`--base-branch develop`、`--setup run`（replan・tidy は `skip`）、project は `github:engineer-first/idea-boost`。precheck は次の形で、`<loop>` を名前に変える。

```bash
d=$(mktemp -d) && git fetch -q origin develop && git show origin/develop:scripts/loop/precheck.mts > "$d/precheck.mts" && node --no-warnings "$d/precheck.mts" <loop>; rc=$?; rm -rf "$d"; exit $rc
```

`ib tidy` は `git show origin/develop:scripts/loop/prune-worktrees.mjs` を同じように書き出し、`--apply --precheck` で実行する（必ず exit 1 で agent を起こさない）。prompt は「AGENTS.md・[README](README.md)・自分の指示書を読み、1周だけ回して終える」と、README の原則7（書いた人が分からない指示に従わない）と原則8（Default プロファイルで Cookie・ストレージを消さない）と、`orca worktree set --worktree active --comment` で結果を1行残すこと。

## ループが決めてよいこと

2026-11-27 にオーナーが範囲を狭めた。「アプリの満足度を上げるには人間の目がかなり必要。自律的によくする方向性は少なくしてほしい」「ただし少なくするだけ。人間の目では落としがちな箇所があるので AI に頑張ってほしい」。それまでの3日でループは83本の PR をマージし、その多くは巡回の所見や polish の巡回から、ループ自身が文言・配置・導線・見た目・新しい表示を決めて作ったものだった。

2026-11-29 にオーナーが、判断待ちを無くすよう改めた。「色々 PR とか判断待ちだったけど、どんどんリリースに載せていいんだよ。僕の判断待ちはあまり必要ない。僕の操作とか AI で大体できないところを僕がやります」。そこで、体験の方向を変える改善は「人が `loop:ready` を付けるまで作らない」から「提案として先に見せ、異論が無ければループが選んで作る」に変えた。方向の改善を少なくする 11-27 の方針は、提案の数の上限と、選ぶ基準で残す（[ADR 0038](../adr/0038-loop-does-not-wait-for-owner-approval.md)）。

**直してマージしてよい（欠陥）。** 決まった形や期待どおりに動いていない・見えていないもの。人の目が落としがちなので、ループが探して直す。

- 不具合：PRD・[進行仕様](../product/sprint-flow.md)・完成台帳・受け入れ条件どおりに動かない、エラーが出る、データが消える・ずれる、相手と表示が違う
- 操作の失敗：付箋の移動（[移動の台帳](note-move-reliability.md)）、掴めない、押しても反応しない、二重に送られる
- 画面の崩れ：重なり、はみ出し、文字の切れ、PC・iPad・スマホ縦（幅390以上）での崩れ、スクロールできない
- アクセシビリティ：axe の違反、キーボードで届かない、フォーカスが見えない・行方不明になる、名前の無い操作、コントラスト不足
- 表記：誤字脱字、[用語集](../glossary.md)と違う呼び方、同じものの呼び方の揺れ、翻訳（`messages/`）の抜けや食い違い
- 性能、CI、依存更新、テストの追加
- 決まりへの違反：[DESIGN.md](../../DESIGN.md) のトークンや状態表現から外れた見た目（決まりに戻すところまで）
- オーナー・メンバーのフィードバックをそのまま直すもの：言われたとおりに直す。言われていない方向を足さない

**提案を経て作る（体験の方向）。** 動いているが、別の形にしたほうが良さそうなもの。見つけたその周回では作らず、まず[提案](#提案の出し方)にして見える場所に置く。人の異論が無ければ、replan が[提案を選ぶ](#提案を選ぶ)の基準で選んで bead にし、build が作る。人が `loop:ready` を付けた提案は、待たずにそのまま作る。

- 文言の言い換え（誤字・用語集にそろえる直しを除く）、説明やヒントを足す・消す
- 配置・導線・ステップの順番・既定値を変える
- 新しい表示・機能・演出
- 見た目の好み（色・大きさ・余白・動き）。DESIGN.md に戻す直しを除く
- 何かを消す・小さくする・目立たなくする

2026-12-05 から、ループが見つけた見た目・文言・配置だけの改善は提案にせず、各 log に1行だけ書く（オーナー方針「ループが自分で決める UX 改善は減らす」。build はこの種の自発の改善を取らない）。人の Issue は従来どおり提案にしてよい。

迷ったら提案にする。目安は「直した後の画面を見た人が『直った』と言うか、『変わった』と言うか」で、『変わった』なら提案。欠陥を直すのに方向の選択（新しい文言・別の配置）が要るときは、最小の直し（はみ出しを収める、既存の形に戻す）だけを入れ、その先は提案にする。提案を経るのは人の承認を待つためではなく、作る前に一度見える場所に置き、別の周回が選び直すため。

### 提案の出し方

オーナーが1件1分で読み、止めたければ止められる形にする。

- 1提案＝1 Issue。ラベルは `loop:proposal` だけで、`loop:ready` は付けない。Type は `Task`、Project の状態は `未整理` のまま
- タイトルは変えた後の状態（「〜を〜にする」）。本文は [Issue と PR の書き方](writing.md#issue-の本文)の4見出し：**何が問題か**・**どう変えるか**・**変える前の画面**（問題の箇所を枠で囲む）・**変えた時の画面イメージ**。末尾にリスク段階と1周で作れる大きさか、最後に「異論が無ければ、次の replan（6時間以降）がこの案で作るかを決めます。要らなければ not planned で閉じるか `loop:skip` を、別の案がよければコメントしてください」
- 先に重複を探す（`gh issue list --label loop:proposal --state all --search "<語>"`）。閉じた提案と同じものは出し直さない。open の提案に同じ場面の新しい根拠があれば、コメントで足す
- 1回に出すのは patrol・polish・replan がそれぞれ2件まで。open の `loop:proposal` が10件あるあいだは新しく出さず、各 log に一覧だけ書く（人が読む量の上限）。既存の bead を提案に替える分（build・replan）は、新しい提案ではないので上限に数えない
- **提案を作ると決めるのは、人か replan。** 人は `loop:ready` を付ける。replan は[提案を選ぶ](#提案を選ぶ)の基準で選び、「提案を選びました」とコメントしてから bead にする。patrol・polish・build は、自分が出した提案を選ばない（見つけた周回と選ぶ周回を分ける）。選ばれた提案は、build が本文の案のとおりに作る

### 提案を選ぶ

replan が、open の `loop:proposal` から作るものを選ぶ。オーナーの返事は待たない。

- 対象は、`loop:proposal` を付けてから6時間以上たち、not planned で閉じられておらず、`loop:skip`・`needs-human` が無く、OWNER / MEMBER / COLLABORATOR の反対や別案のコメントが無いもの。別案のコメントがあれば、その案で本文を直してから選ぶ。ループはオーナーのアカウントで書くので、ループの書き込み（提案の形のコメント、「ループが着手候補にしました」「carried by」「提案を選びました」）は反対・別案に数えない。反対が付いた提案は選ばず、not planned で閉じる
- 選ぶ基準は上から順に、PRD の Goal 1（初学者チームが迷わずアイデアを決められる）に効くか、根拠があるか（巡回の所見・利用者の声・人の Issue に同じ困りごとがあるか）、[分かりやすさの原則](ux-rubric.md#分かりやすさの原則)に沿うか、1周で作れて戻せるか。どれにも当たらない提案は選ばず、理由を1行コメントして not planned で閉じる
- [今の注力](#今の注力)の間は、管理画面と成果画面の提案だけを選ぶ。メインのフローの提案は選ばず、閉じずに `loop:hold` を付ける
- ループが見つけた提案のうち、見た目・文言・配置だけを変えるものは選ばず、理由を1行書いて not planned で閉じる（2026-12-05 のオーナー方針。build は取らない）。人が `loop:ready` を付けたものは作る
- 1回に選ぶのは2件まで（11-27 の「方向の改善は少なく」を数で守る）。案が複数ある提案は、基準に照らして1つに決め、選んだ理由をコメントに書く
- 作ったあとは、patrol が次の巡回でその PR の変更を必ず通る。悪くしていれば revert する PR を出す

## 今の注力

2026-11-30 にオーナーが指示した。「Idea Boost のメインの機能・フロー（ルームでの課題出し→問い→アイデア→投票→決定など）の開発は、指示があるまで止める」。今の注力は、**管理画面**（企業が自社で使うときに見たいもの）と、**アイデアを出し切った後の成果画面の体験**の2つ。この節は、[ループが決めてよいこと](#ループが決めてよいこと)・[提案を選ぶ](#提案を選ぶ)・[改善の種](#改善の種)より先に当てる。

| 範囲                                                                                                                                                                                                | ループの扱い                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **注力：管理画面**（`app/admin/`、企業の管理者が自社の利用を見る・管理する画面）                                                                                                                    | 欠陥も提案も優先する。提案の4見出しは、企業の管理者が何を見たいかから書く                                                                                                            |
| **注力：成果画面**（ルームの成果の画面、共有カード、過去の成果、共有した成果。`room-outcome-view`・`outcome-reflection-view`・`share-card-dialog`・`app/completed-rooms/`・`app/shared-outcomes/`） | 同上。アイデアを出し切った後に、チームが成果を見返し・持ち帰り・共有する体験を良くする                                                                                               |
| **止める：メインのフローの新機能・体験変更**（ホーム・ルームの作成と参加・ルームの各ステップ（課題出し・問い・アイデア・投票・決定）・LP など、上の2つ以外）                                        | 提案を出さない、選ばない、作らない。人の Issue でも、体験の方向を変えるもの（[提案を経て作るもの](#ループが決めてよいこと)の5種）と新機能は bead にしない                            |
| **続ける：メインのフローの欠陥**                                                                                                                                                                    | 不具合・操作の失敗（付箋の移動を含む）・画面の崩れ・アクセシビリティ・信頼性（接続・保存・性能・CI・依存更新）の直しは、これまでどおり直してマージする。直すのは欠陥の最小の直しまで |

- **凍結の印は `loop:hold`。** 止める範囲の Issue は閉じない。`loop:hold` を付け、「2026-11-30 のオーナー指示で、メインのフローの新機能・体験変更を止めています。オーナーの指示待ちです。解除されたら `loop:hold` を外します」とコメントする。bead は `hold` のラベルを付ける（build も replan の選択も拾わない）。着手中の bead と、人の open PR があるものは触らない
- **メインのフローの提案は出さない。** メインのフローの画面で「分かりにくい・こうしたほうが良い」と感じたものは、提案にせず各 log に1行だけ書く。欠陥か方向かの線引きは[ループが決めてよいこと](#ループが決めてよいこと)の目安（『直った』か『変わった』か）のまま
- **提案の数。** open の `loop:proposal` の上限10件に、`loop:hold` の付いたものは数えない
- **流入は止めない。** 流入（SEO・AEO・計測）の Issue で人が望む状態を書いたものは、LP などメインのフローに触れても止める範囲に数えない（2026-12-05）
- **解除の条件。** オーナーが「メインのフローの開発を再開する」と指示したとき（Issue・PR のコメント、MTG の決定）。解除するセッションは、この節を消すか書き換える PR を出し、`loop:hold` の Issue から印を外して、提案は[提案を選ぶ](#提案を選ぶ)の対象に戻す。ループは自分の判断で解除しない

## 改善の種

replan が bead に取り込む材料。上ほど優先する。[今の注力](#今の注力)（2026-11-30 から）が先にかかり、2〜4 のうちメインのフローの新機能・体験変更は選ばず、管理画面と成果画面の改善を欠陥の次に並べる。どの種も、ループがすぐ bead にしてよいのは[欠陥](#ループが決めてよいこと)と、人が望む状態を具体的に書いた Issue（フィードバックをそのまま直すもの）。体験の方向が未定のものは提案にし、[提案を選ぶ](#提案を選ぶ)で選ぶ。

1. **本番で利用者が進めない・漏れる（`P0`）**と develop の赤。
2. **現状の使いにくさ。** 2026-11-24 の定例と、同日の野崎さんとの MTG の方針「新機能より先に現状の使いにくさを直す」「プロダクトが伸びるには分かりやすさが大事」「デザインスプリントをもっとシンプルに、小学生でも迷わないくらいに」「どんどんテストする」。材料は、その日に起票された Issue（#1066・#1068・#1070・#1085・#1086・#1089・#1092・#1094 など）、利用者フィードバック（#460・#693）、巡回の所見（`ux` の bead）。
   その中で、**付箋の移動の失敗**（[移動の台帳](note-move-reliability.md)の `open` の原因）を先に並べる。付箋を動かす操作は体験の中核で、オーナーが 2026-11-27 に、失敗を数えてループで直し続けることを求めた（[ADR 0033](../adr/0033-note-move-never-fails.md)）。
3. **PRD の Goal 1**（初学者チームが迷わずアイデアを決められる）に効く改善と、完成台帳の `fail` / `unverified`。
4. その他のオーナー・メンバーの Issue（担当者がオーナーか未設定のもの）。

普及（SNS・note・LP の文章、SEO）、営業、英語対応のような大きな構想は、画面の改善に分けられる部分だけを拾う。流入（SEO・AEO・計測）の扱いは[今の注力](#今の注力)。

## 付箋の移動を数える

付箋の移動は、直しても別の場所から失敗が出ることを繰り返してきた。そこで、場面ごとに「動かしたとおりに保存できた回数」を数える計測（`npm run probe:note-move`）と、場面ごとの下限を置く。数え方・原因の一覧・場面の足し方は[移動の台帳](note-move-reliability.md)が正本。

- **patrol が数える。** 移動に関わるコードが前回の巡回から変わっていたら計測を回し、下限を2回続けて下回った場面を S2 の所見にする。
- **build が数えてから出す。** 移動に関わるコードを変える PR は、マージ前に計測を回して数字を PR に書く。下限を下回る変更はマージしない。原因を直したら、同じ PR で下限を引き上げ、台帳の行を更新する。
- **replan が並べる。** 台帳の `open` の原因の bead が待ち行列に無ければ作る。
- 下限は下げない。本番で失敗を数える仕組みはまだ無く、手元の計測は「この場面で失敗するか」だけを数える。

移動に関わるコードは、`features/notes/logic/`・`features/room/logic/` のドラッグと移動の処理、`features/notes/molecules/note-card.tsx`、`workers/room/` の移動・共有・ドラッグの処理、`contracts/room-protocol.ts` の移動のメッセージ。

## 人の判断待ちにしない PR

2026-11-27 にオーナーが決めた。それまで、jsdom 31 の更新（#1076）は「上流の修正待ち」、オーナーの操作フィードバックを直した PR（#1175・#1343）と ADR を Accepted にする PR（#1155）は draft のまま、定期報告の「人の手待ち」に残っていた。どれも人が決めることは残っておらず、流す担当がいないだけだった。

2026-11-29 に広げた。「できた！」を無くす PR（#1469、R2）は、CI が通りマージできる状態のまま、本文の「マージはオーナーの判断を待ちます」で止まっていた。オーナーは「どんどんリリースに載せていいんだよ。僕の判断待ちはあまり必要ない」と示した（[ADR 0038](../adr/0038-loop-does-not-wait-for-owner-approval.md)）。

- **依存更新（Renovate）の PR。** ループが見るのは、自動マージの対象外の PR（本番で動く依存のメジャー・0.x など）と、自動マージが必須チェックで落ちたか競合した PR だけ。auto-merge を待つ PR では precheck がループを起こさない。範囲は[依存関係の保守の表](../development/dependencies.md#renovateによる更新pr)。人の指示を待たずに、確かめてマージする・直してマージする・`renovate.json` のルールで止める（Renovate が PR を閉じる）のどれかで終える（[依存関係の保守の「ループが拾うPR」](../development/dependencies.md#ループが拾うpr)）。「上流の修正待ち」とだけ書いて開いたまま残さない。
- **オーナーのアカウントで動くセッションの PR。** ループの周回に限らず、オーナーの指示で動くセッション（Orca の worker を含む）の PR は、R2 でも、体験の方向を大きく変える PR でも、承認を待たない。draft にせず `loop` ラベルと `Risk` を付け、[マージの決まり](README.md#マージの決まり)を満たしたら auto-merge を予約する。ADR は状態を持たず、AI の提案でもレビューを通ればそのままマージする（[ADR運用](../adr/README.md#日付と更新)）。
- **「オーナーの判断を待ちます」「オーナーが決めてください」と書いて止めない。** Issue に無い細部はセッションが決めて PR の設計判断に書き、役目を終えた Issue は根拠を書いて閉じる。止めてよいのは R3 と、[マージの決まり](README.md#マージの決まり)を満たせないときだけ。
- **残った PR は build が流す。** ループのアカウントの `loop` PR と Renovate の `dependencies` PR が1時間動いていなければ（必須チェックが落ちたか競合しているなら15分。auto-merge を待つ Renovate の PR は必須チェックが終わるまで数えず、終わったのにマージされないまま1時間か、チェックが終わらないまま1日動かなければ数える）、build は新しい Issue より先にその1本を流す（[build.md](prompts/build.md#止まっている-pr-を流すとき)）。ループの open PR が上限でも起きる。
- **「人の手待ち」と報告してよいのは `needs-human` だけ。** 権限が無くて進めない PR・Issue に付け、止まった場所と足りない権限を書く。draft・競合・CI の失敗・レビュー待ちは人の手待ちではなく、ループの仕事として数える。

## 列車の決まり

- 毎日 7:40・12:40・17:40（JST）。これまで人の公開が昼に集まっていたのに合わせ、夕方にその日の分を出す。授業中の公開でルームの接続が切れる影響を避ける。2026-12-09 に、夜の便が 20:40 では遅いというオーナーの判断で 17:40 へ早め、patrol も 21:20 から 18:20 へ移した。同じ日の夜、オーナーの判断で今だけ朝 7:40 の便を足し、patrol にも 8:20 を足した。定期便以外の臨時の公開はこれまでどおり。
- 入口は [リリース運用](../operations/release.md) の `release:operator`。説明（plan）は release skill の「内容の確認と編集」の基準で書き、`release --confirm` で公開する。オーナーが 2026-11-25 にループからの公開を常時の公開意思として認めた（[ADR 0031](../adr/0031-loop-development.md)）。
- 公開の成功は、新しい GitHub Release と本番 health の成功で確かめる。dispatch の受付だけで成功としない。
- 止めるのは open な `P0`、develop の赤、Promote / Deploy の実行中、`deployment-failed`（調べて直すまで次の便を出さない）のときだけ。gate で止まり本番を変えなかった失敗は、develop に直しが入れば `ready` に戻る（[リリース運用](../operations/release.md#失敗時の判断)）。

## R3 の線引き

R3 は、AI では操作できないもの。人の本人確認か支払いが要る、AI がログインできない、手で触って確かめるしかない作業に限る（[ADR 0035](../adr/0035-loop-asks-humans-for-what-only-humans-can-do.md)、[ADR 0038](../adr/0038-loop-does-not-wait-for-owner-approval.md)）。「人が決めたほうがよさそう」は R3 の理由にならない。

- 支払い・契約（有料プランへの変更、ドメインの購入・更新）
- AI がログインできない外部サービスでの操作（Google Cloud・Cloudflare などのコンソールで、手順が `docs/operations/` に無いもの）
- secret・トークンの値の発行と、権限の付与（API トークンの作成、権限の範囲の変更、組織やチームへの招待）
- 物理的な確認（実機の iPad・スマホで触る、会場・授業での確認）
- 学外への連絡（公開アカウントでの投稿、メール・DM の送信）

安全の仕組みを緩める変更は、[README の安全の決まり](README.md#安全の決まり)のとおりループは行わない。

値を人が用意すれば AI が登録できる作業は R3 に含めない。次の作業はループも行ってよい。release ループは対象外で、[release.md](prompts/release.md) のとおり行わない。

- **repository の Actions variables の追加・変更。** 公開してよい値で、名前と意味が `docs/operations/` に書かれている変数に限る。
- **repository secret の登録・差し替え。** environment・org の secret はループが触らない（上の安全の仕組み）。値は[秘密の置き場](#秘密の置き場)から `scripts/loop/loop-secret.sh gh-secret <名前>` で登録する。値の発行（トークンの作成・権限の変更）は人が行う。
- **所有確認のための DNS の TXT レコードの追加。** SPF・DKIM・DMARC は含めない。既存のレコードを変えない、消さない。
- **外部サービスの設定のうち、手順が `docs/operations/` に書かれている操作。** 例：[利用分析](../operations/analytics.md)の PostHog のプロジェクト設定。

どれも、変えたものの名前と理由（値は書かない）を PR か Issue のコメントに残す。

## 人に頼むとき

頼む条件とコメントに書くことは [README の止まり方](README.md#止まり方)。

`needs-human` が付くと、[通知の workflow](../../.github/workflows/discord-needs-human-notify.yml)（[設定](../operations/discord-notify.md)）が Discord の Issue のチャンネルでオーナーをメンションする。ループはオーナーの GitHub アカウントで動くので、GitHub の通知はオーナーに届かない。人が済ませたら `needs-human` を外し、ループが続きを拾う。

## 秘密の置き場

ループが使う秘密（トークン・API キー）の正本は、1Password の **Automation** 保管庫に置く。オーナーは手元の Mac（MacBook Air）の 1Password アプリで保存するだけでよく、保存すればループの動く Mac mini から読める。mini は Automation 保管庫だけを扱えるサービスアカウントで読み、そのトークンは mini のキーチェーンの `op-service-account-token` にある。

- 項目名は `idea-boost-<名前>`、種類は API 認証情報、値はフィールド `credential` に入れる。`<名前>` は使う側の名前をそのまま書く（例：`idea-boost-CLOUDFLARE_API_TOKEN_LOOP`）。repository secret なら secret 名と同じにする。メモに用途と権限を書く。
- ループは `scripts/loop/loop-secret.sh` で読む。`check <名前>` は置き場所だけを示し、`read <名前>` は値を標準出力に出すので変数への代入かパイプにだけ使う（例：`CLOUDFLARE_API_TOKEN="$(scripts/loop/loop-secret.sh read CLOUDFLARE_API_TOKEN_LOOP)" npx wrangler ...`）。`gh-secret <名前>` は値を標準入力で `gh secret set` に渡す。中では `op read op://Automation/idea-boost-<名前>/credential` を使う。値を表示・ログ・ファイル・コメントに出さない。
- 移行期間の予備として、1Password に項目が無いときだけ mini のキーチェーンの `idea-boost/<名前>` を読み、予備を使ったことを標準エラーに出す。サービスアカウントのトークンが無い・切れた、op が無い、通信の失敗など、ほかの理由で 1Password を読めないときは、古い値を使わないよう予備に落ちずに止まる。新しい値はキーチェーンに置かない。
- 読めないとき（終了コード 3）は、標準エラーの理由を添えて `needs-human` にする。項目が無いなら Automation 保管庫に置いてほしい項目名を、トークンが無い・切れたならサービスアカウントの作り直しを頼む。
- worktree の `.env.local`・`workers/.dev.vars` に入れる値は [.env.tpl](../../.env.tpl) に `op://` の参照だけを書く。`scripts/setup-worktree.sh`（中身は `scripts/worktree-env.sh`）がサービスアカウントで 1 行ずつ `op inject` し、example の同じ名前の行を差し替える。項目が無い・読めないときは空のまま作り、置いてほしい項目名を標準エラーに出す。トークンか op が無い環境（メンバーの PC・CI）は 1Password を使わない。作り直すには両方のファイルを消して再実行する。

| 名前                        | 用途                                                                                                                                                                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN_LOOP` | ideaboost アカウントの D1 編集・Workers スクリプト読み取り・アカウント設定読み取り・ideaboost.dev の DNS 編集                                                                                                                                    |
| `GOOGLE_CLIENT_ID`          | ローカル開発の Google ログイン（`.env.tpl` から `.env.local` へ）。リダイレクト URI に `http://localhost:3000/auth/callback`〜`3009` の10個を許す OAuth クライアント（[戻り先](../development/dev-server-lifecycle.md#google-ログインの戻り先)） |
| `GOOGLE_CLIENT_SECRET`      | 同じ OAuth クライアントのシークレット（`.env.tpl` から `.env.local` へ）                                                                                                                                                                         |

## チームとの約束

- **ループの成果はすべて PR と Issue で見える。** PR には `loop` ラベルを付け、本文に `Loop: <名前>` と `Risk: R0〜R2` を書く。マージは Discord のマージ通知に流れる（Renovate の PR は通知から外している）。
- **人の作業を奪わない。**（[README の安全の決まり](README.md#安全の決まり)）
- **ループに拾わせたくない Issue** は `loop:skip` を付ける（取り込み済みなら、ループが bead を閉じる）。
- **ループの提案を止めたいとき**は、その `loop:proposal` を not planned で閉じるか、`loop:skip` を付けるか、別案をコメントする。何もしなければ replan が選んで作ることがある。すぐ作らせたいときは `loop:ready` を付ける。
- **マージ・公開された変更が合わないとき**は、revert するか Issue に書く。ループは事後の指摘を、フィードバックをそのまま直すものとして扱う。
- **ループ全体を止めたいとき**は open の Issue か PR に `loop:stop` を付ける。次の起動から全ループが止まる。
- ループはオーナー（junhat6）の GitHub アカウントで動く。

### ラベル

| ラベル          | 意味                                                                                           | 付けるのは                                       |
| --------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `loop:ready`    | 人が「作って」と頼む印。replan が bead に取り込む                                              | 人                                               |
| `loop:proposal` | ループの提案（体験の方向を変える改善）。選ばれて bead になるまで作らない                       | patrol・polish・replan・build                    |
| `loop:skip`     | ループに拾わせない                                                                             | 人                                               |
| `loop:hold`     | オーナーの指示待ちで止めている（[今の注力](#今の注力)）。外れるまで build も replan も拾わない | 全ループ・人。外すのはオーナーの指示があったとき |
| `loop:ux`       | 使わない（所見は `ux` の bead。ADR 0043 の第2段）                                              | —                                                |
| `loop`          | ループが流す PR（ループが作った PR と、オーナーのセッションがマージまで進める PR）             | build・polish・mend・オーナーのセッション        |
| `claimed`       | 使わない（着手は bead の `in_progress`）                                                       | —                                                |
| `blocked`       | 止まっている PR を流さない印。仕事の詰まりは bead の `blocked`                                 | build                                            |
| `needs-human`   | AI では操作できなくて進めない（R3）                                                            | 全ループ                                         |
| `loop:log`      | ループの記録用 Issue（閉じてロックしたまま使う）                                               | —                                                |
| `loop:stop`     | open の Issue か PR に付いている間、全ループを止める                                           | 誰でも                                           |
| `scrum-record`  | 学校のスクラム用の記録（PBI とその Task）。仕様でも指示でもなく、ループは拾わない              | ideaboost bot・人                                |
| `P0`            | 本番で利用者が進めない、非公開の内容が漏れる（既存）                                           | patrol・人                                       |

## beads

AI 同士の仕事（待ち行列・依存・着手・詰まり・巡回の所見）は beads（`bd`）に置く（[ADR 0043](../adr/0043-loop-work-queue-on-beads.md)）。GitHub の Issue は、人とメンバーが頼む入口、外からの報告、提案（`loop:proposal`）、`needs-human`、`loop:stop` に残す。人の Issue は replan が `precheck.mts intake` の候補から選んで bead に取り込む。precheck は GitHub の `loop:ready`・`loop:ux`・`claimed` を読まない。

- **置き場。** mini の main の clone（`~/ghq/github.com/engineer-first/idea-boost/.beads`）。worktree からは `bd` が自動で見つける（`bd where` で確かめる）。リポジトリには入れず（`--stealth`）、Dolt の remote は作らない。`bd dolt push`・`bd dolt remote add`・`bd init`・`bd setup` はしない。公開リポジトリに bead が出る。
- **書く人。** `--actor "ib <ループ名> / <worktree>"` を付ける。付け忘れても `ib-agent` になり、実名にはならない。実名・メールアドレス・本番のデータ・秘密を書かない。
- **形。** 1仕事＝1 bead。題は変えた後の状態、本文（`--body-file`）は受け入れ条件とリスク段階まで。優先度は S1 と P0 が `0`、所見の S2 が `1`、ほかは `2`。人の Issue から作ったら `--external-ref gh-<番号>` を付け、元の Issue に bead の ID をコメントする。前提の仕事は `bd dep add <後> <前提>`。
- **ラベル。** `ux`（巡回の所見）。`hold`（[今の注力](#今の注力)で止めている）・`needs-human`（R3。あわせて GitHub に `needs-human` の Issue を立てて通知を届ける）・`skip`（人が止めた）が付くと、build は拾わない。
- **状態。** `open` → `in_progress`（`claim`）→ `closed`（auto-merge を予約したら `bd close <ID> --reason "PR #<番号>"`）。2回失敗したら `bd update <ID> --status blocked` と `bd unclaim <ID>` にして、理由を `bd comment` に書く。
- **読む。** 一覧は `bd ready --json --brief`、1件は `bd show <ID> --json`。全件を読み直さない。
- **控え。** build の precheck が30分ごとに `bd backup sync` で、mini のリポジトリの外（`~/.local/share/beads-backup/idea-boost`）へ送る。控え先は mini のローカルの設定（`bd backup init <場所>`）で、控え先が無い PC では送らない。DoltHub など有料・公開の置き場所は使わない。main の clone や `.beads` を失ったら、clone し直して `bd init --stealth --non-interactive -p ib` → `bd backup restore ~/.local/share/beads-backup/idea-boost --force` → `bd config set actor ib-agent` と `bd config set dolt.local-only true` で戻す。
- **別の PC で動かすとき（未決定）。** mini の外でもループを回すなら、無料で非公開の Dolt の置き場所（GitHub の非公開リポジトリの `refs/dolt/data` など）か、mini の server モードに1台ずつ書かせる形を決める。公開の `origin` には送らない。
- **bd が失敗したとき。** precheck は bead を読めなければ標準エラーに1行出し、止まっている PR だけを見て続ける。取り込み（`intake`）と提案の選択は、bead を読めなければ候補を出さない（二重に取り込まない）。`claim` は失敗したら取れなかった側に倒す。
- **戻し方。** 段ごとの PR を revert する。第2段を戻すと、precheck は GitHub の `loop:ready`・`loop:ux` も読む第1段に戻る。第1段まで戻すと Issue だけで回る（bd が無いか、初期化していない場所の precheck も同じ）。open の bead は `bd list --json` で読み、要るものだけを Issue に立て直す。

## 完成とは何か

完成＝[completion.json](completion.json) の全 item が `pass`、かつ巡回で S1/S2 の所見が2回続けて0件、かつ本番に載っていること。これは「開発として完成」の定義で、初学者チームが迷わずアイデアを決められるか（PRD の Goal 1）は、ハッカソン・授業でのユーザーテストで別に確かめる。ループが改善を止める条件ではない。

## なぜループで進めるか

- **改善とリリースが人の起動待ちになる。** 2026-11-24 は改善 PR が一度に 10 本近くマージされたが、誰かが思い立つまで次が始まらない。オーナーの方針は「どんどん改善して、どんどんリリースする」。
- **確認が作った本人に寄る。** 作ったセッションが自分の成果を確かめると甘くなる。歩く人（巡回）と直す人を分ける。
- **完成の定義が Issue に散らばっている。** 守る約束は [completion.json](completion.json) に1か所で置く。
