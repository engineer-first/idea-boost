---
id: "0050"
date: "2026-12-10"
---

# ADR 0050: 実ブラウザの配置の検査（browser）は PR で回さず、本番の便の前で回す

## Context

2026-12-08〜12-10 に develop へマージされた直近100本の PR は、開いてからマージまで中央値7分・p90 30分だった。PR の必須チェックのうち最も遅いのが browser（Storybook を配信して実ブラウザで重なり・到達性を確かめる検査）で、1回の中央値は5.1分・p90 6.6分、PR の待ち時間の下限を決めていた。136回のうち23回がやり直しで、14回はコードを変えずにやり直して通った。

12-03〜12-10 に落ちた Browser の run 39本の失敗ログを読むと、13本は2件のテスト（ホームの「自動確認の応答で取り消されない」新規作成と招待の2件）の時間切れで、画面に触れない PR や develop への push でも落ちていた。ほかに、関係のない PR で同じテストが落ちる揺れが数件あった。PR の変更で落ちたものは、どれも PR がテストの前提（プリセットの数、ボタンの数、拡大の動き、行の数）を変えたのに合わせてテストを直したもので、本番に出れば利用者が困る不具合を止めた例は見つからなかった。

develop へのマージ後の Browser は、マージが1日に数十本あるので新しい push で取り消されることが多く、落ちると mend ループを起こしていた。本番への公開は1日3便の列車で、Deploy の gate（lint・型・unit・Worker・build・smoke）が約10分かかる。gate に browser は無く（ADR 0030）、develop の browser が落ちたままでも公開できた。オーナーは 2026-12-10、PR のマージまでを速くすること、Browser と画面の重なりの検査は PR に要らないのではないか、リリースの時だけ検査を厳しくしてもよいことを示し、判断を任せた。

## Decision

browser を PR の必須チェックと develop への push から外し、本番の便ごとに Deploy の gate と並べて、出す commit そのもので回す。browser が落ちたら本番を変える前に便を止める。gate と同時に走るので、便の時間は延びない。

便の前の browser は今より弱くしない。PR では `mobile` ラベルを付けたときだけ回していたスマホ幅も、便の前では毎回回す。揺れで便が止まらないよう、落ちたテストだけをその場で2回まで再試行し、3回とも落ちたものだけを失敗とする。

便の前で落ちたら、落ちたテストと、前の便（最新の GitHub Release）から入った commit の一覧を Deploy の Summary に出す。release ループはこれを読み、原因の PR を直すか revert して次の便に任せる。直せない周回では、テスト名と候補の PR を beads に積む。

揺れで落ちるだけで本物の不具合を止めた実績が無いテストは消す。今回は上の2件を消す。工程の進行が壊れる不具合は RoomDO の統合テストが PR で止める（ADR 0030）ことは変えない。

`mobile` ラベルでスマホ幅を回すための Browser Mobile Label の workflow は、PR で Browser を回さなくなるので消す。画面を変える PR の作業者は、手元で `npm run test:browser` を回すか、Browser を workflow_dispatch で自分のブランチに回して確かめられる。

### 本ADRで決定しないこと

分割の数・再試行の回数・Summary の形は Browser と Deploy の workflow とそのテストへ、便の前で落ちたときの手順は release ループの指示書へ、検査ごとの回すタイミングの表はテスト方針へ委譲する。develop の Rulesets の必須チェックから browser を外すことはリポジトリ設定で行う。委譲先へのリンクは References に置く。

## Consequences

- 良い影響：PR の待ち時間の下限が browser の約5分から CI の長さになり、揺れによる PR のやり直しが無くなる。develop への push の browser の揺れで mend が起きなくなる。
- 良い影響：本番に出す commit そのものを、スマホ幅も含めて毎便確かめる。これまでは develop の browser が赤でも公開できた。
- 悪い影響（受け入れるリスク）：画面の配置を壊した PR が develop に入り、便の前まで気づかない。便が止まると、その便に入るはずの他の PR の公開も遅れる。1便に入る PR は数十本になるので、原因の PR を決めるのに、落ちたテストと変更ファイルの突き合わせが要る。
- 悪い影響：PR の中で「配置の検査とのずれをテストを直して通す」機会が無くなり、テストの前提を変えた PR があると便の前で落ちる。作業者が手元で browser を回すことに頼る。
- 中立：再試行は揺れを隠しうる。3回とも落ちたものだけを失敗にし、再試行で通ったテストはログに残る。
- 保証しない範囲：develop の各 commit が browser を通ることは保証しない。便に出る commit だけを保証する。
- 見直す条件：
  - 便の前の browser が、揺れでない理由で1週間に2便以上止まるとき。PR で画面に関わる変更のときだけ回すことを戻すかを判断する。
  - 便の前の browser の再試行で通るテストが続くとき。そのテストを直すか消す。

## Alternatives Considered

- PR で画面に関わる変更のときだけ回し続ける（ADR 0030・0036 の形）：100本の PR の多くが画面に触れ、PR の待ち時間の下限が変わらない。揺れのやり直しも残る。採らない。
- develop への push で回し、mend が直す：マージが多く新しい push で取り消されることが多い。揺れのたびに mend が起き、便に出る commit を確かめることにもならない。採らない。
- Promote Release の前（release ループが dispatch する前）に回す：便の commit と検査した commit がずれうる。Deploy の gate なら出す commit と同じで、落ちても本番は変わらない。採らない。

## Related ADRs

- ADR 0030：部分変更。browser を PR と develop へのマージ後でなく、リリース前のゲートで回す。致命的な不具合を基準にすること、RoomDO の統合テスト、他の検査の配置は残る。
- ADR 0053：本 ADR を部分変更する。画面を変えた PR では関係する spec を必須チェック test の中で回す。
- ADR 0036：部分変更。PR の必須チェックから browser を外す。ループが必須チェックを待たずに auto-merge を予約すること、unit を分割することは残る。

## References

- 委譲先：[browser.yml](../../.github/workflows/browser.yml)、[deploy.yml](../../.github/workflows/deploy.yml)、[workflow のテスト](../../.github/scripts/ci-timing-workflow.spec.ts)、[release の指示書](../loop/prompts/release.md)、[テスト方針](../development/testing.md#ci-で回すタイミング)。
- 実測（2026-12-10 確認）：develop へマージされた直近100本の PR の作成・マージ時刻、PR の Browser の workflow run 136回の所要時間と `run_attempt`、Deploy の run 48424405107 のジョブの所要時間、2026-12-03〜12-10 に失敗で終わった Browser の run 39本の `gh run view --log-failed` と、その PR の後の commit。
- 2026-12-10：オーナーが、CI を見直して PR のマージまでを速くすること、Browser と画面の重なりの検査は要らないのではないか、リリースの時だけ検査を厳しくしてもよいことを示し、判断を任せた。
- 判断の根拠：便の前に移すこと、スマホ幅を毎便回すこと、再試行、消すテストの選び方は、上の実測をもとにした AI の判断。
