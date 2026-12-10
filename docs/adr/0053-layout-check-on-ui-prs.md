---
id: "0053"
date: "2026-12-10"
---

# ADR 0053: 画面を変えた PR だけ、関係する配置の検査を必須チェック test の中で回す

## Context

ADR 0050 で browser（実ブラウザの配置の検査）を PR から外し、本番の便の前で回すようにした。2026-12-10 の 12:40 の便（Deploy の run 48467327143）は、ホームの配置を変えた PR のあとに配置の検査3件で止まった。1件はテストが消えた見出しを測っていた古さ、2件は参加の欄のエラーで参加ボタンと履歴リンクが動く本物のずれで、直す PR が入るまで、その便に入るはずだった20本ほどの PR の公開が止まった。

手元で関係する spec だけを回す `npm run test:browser:related` を足したが、作業者が回すことに頼る。オーナーは同日、画面の見た目・配置を変える PR だけ PR の段で配置の検査を回すこと、文書だけ・内部だけの PR の速さは変えないこと、必須チェックの一覧は変えないことを示した。

## Decision

ci.yml に `layout (1/2)`・`layout (2/2)` を足し、必須チェック `test` のまとめに入れる。必須チェックの名前と一覧は変えない。

回すかと回す spec は `scripts/browser-related.mts` が PR のベースとの差分から決める（変更したファイルから import を逆にたどり、それを使う stories を開く spec と、spec 自身が読むファイルの spec）。選ぶ spec が無い PR と develop へのマージ後は、手順を飛ばして成功で終える。判定が落ちたら回さずに通すことはせず、ジョブを失敗させる。

PR では PC・iPad 幅だけを回し、スマホ幅は便の前に任せる。揺れで PR を止めないよう、落ちたテストだけ1回やり直す。便の前の browser（ADR 0050）はそのまま残す。

### 本ADRで決定しないこと

分割の数・再試行の回数は ci.yml とそのテストへ、spec の選び方は `scripts/browser-related.mts` とそのテストへ、検査ごとの回すタイミングの表はテスト方針へ委譲する。

## Consequences

- 良い影響：配置を壊す PR を、その PR の中で止める。便の前で止まって他の PR の公開まで遅れることが減る。
- 良い影響：文書だけ・内部だけの PR は spec が選ばれず、待ち時間は変わらない。
- 悪い影響：画面を変える PR は Storybook の build と検査のぶん待つ。共通の CSS・Storybook の設定・依存の変更では全部の spec が選ばれ、長くなる。
- 悪い影響：import をたどれない関係（文字列で組み立てた story の id など）は選び漏れうる。便の前の browser が残りを止める。
- 見直す条件：画面を変える PR の CI が3分を超えることが続くとき、分割を増やすか選び方を狭める。PR の layout が揺れで落ちることが続くとき、そのテストを直すか消す。

## Alternatives Considered

- 手元の `npm run test:browser:related` に頼る：回さない作業者・エージェントがいると便の前で止まる。採らない。
- PR で全部の spec を回す（ADR 0050 の前の形）：画面に触れない PR まで5分ほど待つ。採らない。
- `browser` を必須チェックに戻す：必須チェックの一覧を変えない決まりに反する。採らない。

## Related ADRs

- ADR 0050：部分変更。画面を変えた PR では関係する spec を PR の段でも回す。便の前で全部を回すこと、再試行、Summary は残る。
- ADR 0036：必須チェック `test` を分けたジョブのまとめにする形を使う。

## References

- 委譲先：[ci.yml](../../.github/workflows/ci.yml)、[workflow のテスト](../../.github/scripts/ci-timing-workflow.spec.ts)、[判定のテスト](../../.github/scripts/ci-scope-step.spec.ts)、[scripts/browser-related.mts](../../scripts/browser-related.mts)、[テスト方針](../development/testing.md#ci-で回すタイミング)。
- 2026-12-10：Deploy の run 48467327143 の失敗（原因は #2037）と、直した #2040・#2043。手元で回す #2041。
- 2026-12-10：オーナーが、画面を変える PR だけ PR の段で配置の検査を回すこと、必須チェックの一覧を変えず test のまとめに入れること、落ちたテストだけ1回やり直すことを示した。
