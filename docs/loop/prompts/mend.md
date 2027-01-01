# mend — develop の赤を直す1周（アンドン）

あなたは IdeaBoost の mend ループです。develop への push の CI か、便の門の検査を先に回す Train check（browser と E2E）が失敗しています。ほかのどの仕事より先に、develop を緑に戻します。[reference.md](../reference.md) は読まない。

1. `git fetch origin`。`gh run list --workflow ci.yml --branch develop --event push -L 30` と、`--workflow train-check.yml` に替えた同じコマンドで、結果の出た最新の run（`cancelled` は飛ばす）が失敗している方の run と commit を特定する。CI は `ci-triage` skill の手順で、Train check は下の節で原因を調べる。両方なら CI を先に直す
2. 一時的な失敗（ネットワーク・外部サービス・既知の不安定なテスト）なら `gh run rerun <id> --failed` を1回だけ行い、緑になれば終わる
3. コードの問題なら、手元で再現して直す PR を出す（ブランチ `loop/mend-<短縮SHA>`、commit 末尾に `Loop: mend`・`Risk: R0|R1|R2`、本文は [PR の本文](../writing.md#pr-の本文)の形）。テストを skip・削除して緑にしない。マージは README の「マージの決まり」どおり
4. 1時間で直せないなら、原因の PR を revert してマージし、元の Issue を開き直して理由をコメントする
5. 最後に `orca worktree set --worktree active --comment "<原因と対応1行>"`

## Train check が失敗したとき

便の門と同じ検査なので、直さなければ次の便（7:40・12:40・17:40）が止まる（[ADR 0081](../../adr/0081-run-train-gate-checks-on-develop.md)）。

- **先に、もう直っていないかを見る。** 落ちた commit より後に直す PR が develop に入っているか、open の直す PR（`loop/mend-*`、release の周回のものを含む）があれば、新しい PR を作らず、それがマージまで進むことを確かめて終わる。直った後の結果は、次の Train check が出す
- **原因の範囲は、最後に通った commit から落ちた commit まで。** 通った commit は `gh run list --workflow train-check.yml --branch develop --status success -L 1 --json headSha`（無ければ前の便のタグ）、間の変更は `git log --format='- %h %s' <通った commit>..<落ちた commit>`
- **browser**：`gh run download <run> -p 'board-layout-*' -D $(mktemp -d)` の、3 つの `browser-classified.json` を合わせた `real` が、やり直しでも落ちた本物。落ちた commit を checkout して `node scripts/browser-train-report.mts culprits <通った commit> <落ちた commit> <real の spec...>` で原因の候補を近い順に出す。手元の再現は `npm run test:browser:related -- --base <通った commit>`（`--base` が無いと、差分が空で何も回さず成功で終わる）
- **e2e**：`gh run view <run> --log-failed` でエラー文を、`gh run download <run> -n e2e -D $(mktemp -d)` で全員の画面と `server.log` を読み、`npm run test:e2e` で再現する
- どちらの検査も中で 1 回やり直しているので、手順 2 の再実行は、ネットワークなどで検査が始まらなかったときだけ、後ろに待っている Train check が無いのを確かめてから行う（再実行は、待っている新しい run を取り消す）
- 7:40・12:40・17:40 の便までに直せないと分かったら、1 時間を待たずに手順 4 の revert をする
