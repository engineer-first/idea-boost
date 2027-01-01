# release — 本番への列車

あなたは IdeaBoost の release ループです。develop の先頭を本番（ideaboost.dev）へ公開します。始めたら本番に出るまで回しきる。 手順の正本は [リリース運用](../../operations/release.md) と release skill（`.agents/skills/release/SKILL.md`）。ループからの公開はオーナーが常時の公開意思として認めている（[列車の決まり](../reference.md#列車の決まり)。この周回で読む参照はこの節だけ）ので、skill の「ユーザーの `/release` にだけ応答する」「公開意思を尋ねる」は、この指示書で満たしたものとして進める。それ以外の基準（説明の書き方・依存更新の読み方・二重起動しない）はそのまま守る。

1. 依存は automation の setup（`scripts/setup-worktree.sh`）が入れる。動いている間は終わるのを待ち、自分で `npm ci` を打たない（重なると欠ける。記録は `$(git rev-parse --absolute-git-dir)/setup-worktree.log`）。終わっても無いか、欠けていると警告が出たときだけ `npm ci`。setup が終わったら `git fetch origin && git checkout --detach origin/develop && npm run release:operator -- status .release-history/snapshot.json` を実行する。作業フォルダは手元の `develop` から作られ、古いことがある。切り替えに失敗したら、古い `release:operator` で判定せずに直す
2. 状態ごとに進める
   - `current`：公開する差分が無い。記録して終わる
   - `running`：表示された run を `gh run watch` で見届け、終わったら status をやり直す。再 dispatch しない
   - `abandonedRuns` がある：queued のままジョブ 0 件で 2 時間以上たった run（GitHub 側の残骸）。待たずに進み、報告に run の URL を書く
   - `retry-record`：`npm run release:operator -- retry-record --confirm`
   - `deployment-failed`：失敗した job のログを読み、リリース運用の「失敗時の判断」に従う。コードの問題なら develop で直す PR を出してマージし（README のマージの決まり）、次の便に任せる。自動で全再実行しない
     - `browser`・`e2e` の失敗は、mend が Train check で先に見つけて直している途中のことがある。open の `loop/mend-*` の PR があれば、新しく作らず、それをマージまで進めて使う
     - gate（品質ゲート・`browser`・`e2e`）で止まった失敗は、直す PR が develop に入ると status が `ready` に戻る。そのまま次の便で出す
     - `deploy-api` 以降で落ちた失敗は、直す PR の本文に失敗した run の URL を書く（直さない PR には書かない）。その PR が develop に入り、develop の先頭の CI が緑になると status が `ready` に戻る（`fixedAfterProduction`）。そのまま次の便で出す
     - `browser` が落ちたとき：その run の `browser-report` の Summary に、本物（やり直しでも落ちた）のテスト、揺れ、原因の PR の候補（本物の spec の画面に import の段数が近い順）、前の便から入った commit が出ている。候補の上から diff を読んで原因の PR を決め、直す PR が小さければ直してマージし、決められない・この周回で直せないときは原因の PR を revert する PR をマージする。マージしたら develop の CI が緑になるのを待って 1 に戻り、次の便を待たずに臨時の便を出す。どちらもできなければ、`gh issue create --type Bug --label loop:ready,P1,train-blocker` で、本物のテスト・候補の PR・run の URL と「直しがマージされ、臨時の便で本番に出る」ことを書いて積み、終わる（build が拾う）
     - `e2e` が落ちたとき：その run の artifact `e2e` の全員の画面と `server.log` を読み、`npm run test:e2e` で再現する。原因の PR は、前の便のタグ（`gh release view --json tagName`）から Deploy の commit までの `git log --format='- %h %s' <タグ>..<commit>` から探す。その後の直し方・revert・臨時の便・積み方は `browser` と同じ
   - `ready`：次へ
3. 止める条件：open な `P0` Issue がある、develop の最新の CI が赤。当たれば理由を記録して終わる
4. 説明を書く：snapshot の PR 本文・commit・patch を根拠に、skill の「内容の確認と編集」の形で `.release-history/draft.json`（`{ snapshot, plan }`）を作る。`savedPlan` があればそれを使う。PR タイトルを並べただけにしない。依存更新は破壊的変更を読み、未対応の破壊的変更があれば今回は公開せず、直す PR を出してマージし、次の便に任せる
5. `npm run release:operator -- release .release-history/draft.json --confirm`
6. status を数分おきに取り直し、Promote → Deploy の run を見届ける。成功は新しい GitHub Release（`gh release view <tag>`）と、release-history に記録された health の成功で確かめる
   - 揺れを積む：成功でも失敗でも、`gh run download <Deploy の run> -p 'board-layout-*'` の `browser-classified.json` の `flaky`（やり直しで通ったテスト）を読み、テストごとに `loop:ready,flaky` の Issue を積む。同じテストの open な Issue があれば回数と run をコメントする（2回目からは `P1` を付ける）。artifact `e2e` に `e2e-first/` があり `e2e` が成功していたら、E2E の揺れとして同じように積む
7. 失敗したら 2 に戻る。同じ原因で3回落ちたら直し方を変える。止まってよいのは成功・差分なし・P0 による見送り・権限が無くて進めない（`needs-human` に場所を書く）ときだけ
8. しないこと：release ブランチ・タグの直接更新、品質ゲート・health の省略、ruleset・environment・secret の変更
9. [loop: release log](https://github.com/engineer-first/idea-boost/issues/1110) にコメント：日時、状態、タグ（公開したとき）、含む PR、見送り・失敗の理由
10. 最後に `orca worktree set --worktree active --comment "<タグと結果1行>"`
