# 設計判断の記録（ADR）

重要な選択の事情、選んだ方針と理由、その代償を残す記録。1ファイルに1判断で、題（`# ADR NNNN: 判断`）が決めた内容を表す。現在の構成は[構成概要](../architecture/overview.md)、要求は[PRD](../prd.md)、実装規則は[開発規約](../development/conventions.md)を参照する。

## 探す

[一覧](index.md)は長いので、AIは先に検索する。

1. 題から探す：`rg '^# ADR .*(投票|シール)' docs/adr`。言い換えも並べる（画面の言葉は[用語集](../glossary.md)、内部の名前は`RoomDO`・`Preview`・`Cookie`など）。
2. 題に無ければ本文から探す：`rg -l '探す語' docs/adr/0*`
3. それでも見つからない、または関係する判断を漏れなく見たいときに、[一覧](index.md)を読む。

`## Supersession`の節があるADRは置き換え済み。後継を読む。一部だけ変えた判断は、新しいADRの`## Related ADRs`と一覧の行に書いてあるので、見つけた番号でも検索する：`rg -l '(ADR |\[)0037' docs/adr`

## 足す・変える・レビューする

[ADRの書き方](writing.md)に従う。
