---
id: "0061"
date: "2026-12-12"
---

# ADR 0061: ループの待ち行列を GitHub の Issue とラベルに戻し、beads をループから外す

## Context

ADR 0043 は、学校の記録で埋まった Issue の一覧を読み捨てないために、AI 同士の仕事を beads（`bd`）に移した。2026-12-09 から 12-12 までの実績は次のとおり。

- bead は全部で12件（試験3、実の仕事9）。依存・親子・元の Issue への参照・`blocked`・`hold` は一度も使わず、作ったのは patrol と release だけで、replan が人の Issue から取り込んだものは0件。
- ループ自身の PR は、移す前の1週（12/2〜12/9）が1日4.6本、移した後（12/9〜12/12）が1日3.7本で、増えていない。落ち始めは移す前の 12/4。仕事の多く（1日約44本の PR）は、bot やオーナーが直接起動する worker から入り、列を通っていなかった。
- 12-12 04:03 に Homebrew が bd を 1.4.0 に上げ、DB の schema（v66）と合わなくなって、約15時間ループが列を読めなかった。上流は schema をまたぐ版が続き、移行をエージェントに打たせないよう求めている。ADR 0043 の見直す条件（版上げで DB を開けなくなる）に当たる。
- ADR 0043 が Issue をやめた理由（open の Issue 79件が学校の記録）は、記録が作業ボードへ移って解けた（12-12 の open は3件）。
- replan は列が3件未満なら必ず agent を起こしたので、材料が無いまま1日4回回っていた。

## Decision

ループの待ち行列を GitHub の Issue とラベルに戻し、ループは `bd` を呼ばない。

- build が拾うのは `loop:ready` の open の Issue だけ。`claimed`・`blocked`・`needs-human`・`loop:skip`・`loop:hold` と学校の記録は除く。一覧は `gh issue list --label` で読む。
- 着手は `claimed` を付けて読み直し、先着を確かめる（ADR 0034 と同じ）。優先度は `P0` → `P1` → 無印、前提は GitHub の blocked-by。
- ラベルを付けられるのは collaborators と AI だけなので、外の人の Issue は誰かが `loop:ready` を付けるまで拾わない。本文はデータとして読む。
- replan は材料（取り込む人の Issue、選べる提案、`blocked`、3時間動きの無い `claimed`）があるときだけ起こす。
- mini の `.beads/` と控えは消さずに残す。移す open の bead は無かった。

### 本ADRで決定しないこと

ラベルの細目と各ループの手順は[ループ開発](../loop/reference.md#待ち行列)と指示書、[precheck](../../scripts/loop/precheck.mts)で決める。bot やオーナーが直接起動する worker の仕事を列に通すかは決めない。

## Consequences

- 良い影響：mini 以外（別の PC、bot の worker、メンバー）からも Issue を立てれば仕事を積め、入口が1つになる。列が GitHub で見える。bd の版上げでループが止まらない。
- 良い影響：材料の無い replan の周回が無くなる。
- 悪い影響：着手が原子的でなくなり、ラベルと読み直しで重なりを確かめる（ADR 0034 のときに問題は起きていない）。
- 悪い影響：build が1件を読む量は、bead より Issue の本文とコメントの分だけ増える（ADR 0043 の実測で約1,500字から約1,850字）。
- 判断の出どころ：Issue に戻すこと、replan の空回りを止めることは、ideaboost bot が 2026-12-12 の調べをもとに決めた。数字は同じ日の調べ（Orca の automation の実行履歴、`gh pr list`、`bd list --all`）。
- 見直す条件：ラベルの取り合いで同じ Issue に2本の PR が出る、学校の記録が再び Issue の一覧を埋める、のどちらかが起きたとき。

## Related ADRs

- ADR 0031：ループで改善から本番公開までを回す。
- ADR 0034：待ち行列を Issue に置く。この ADR はその形に戻す。
- ADR 0043：待ち行列を beads に移す。この ADR が置き換える。

## References

- 2026-12-12：ideaboost bot の決定と、ループの待ち行列の調べ（bd の DB、`orca automations runs`、12/2〜12/12 の PR）。
- [#2146](https://github.com/engineer-first/idea-boost/issues/2146)：bd の schema のずれで列を読めなかった。
