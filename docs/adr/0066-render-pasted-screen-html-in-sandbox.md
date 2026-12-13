---
id: "0066"
date: "2026-12-13"
---

# ADR 0066: 板に貼った画面の HTML は、別の origin に隔てた iframe でそのまま描く

## Context

成果の後の続きのキャンバスでは、Stitch で作った画面を板に貼って、人数ぶん並べて見比べる（[ADR 0046](0046-board-images-in-room-do.md)）。
ADR 0046 は HTML のコードを描かず、見出し・ボタン・文言の要約だけを持つと決めた。

2026-12-13 にオーナーが実際に触った画面収録では、Stitch の書き出し（Figma・Code to Clipboard・リンク・キャンバスのコピー）を 4 通り貼っても何も起きず、最後に OS のスクリーンショットで 5 画面を 1 枚の画像にして貼っていた。

- Code to Clipboard は、画面ごとの完全な HTML の前に `<!-- 1. 画面名 -->` の注記が付く。今の判定は HTML の頭しか見ないので、貼り付けを受けていなかった。
- 画像にすると、拡大したときに粗くなり、画面ごとにも分かれない。オーナーは「解像度が低くなってしまうのが嫌」と述べた。
- Stitch の HTML は Tailwind の CDN（スクリプト）で見た目を作る。スクリプトを止めると、色も余白も付かない。

貼られた HTML は他人が作った内容で、信用できない。アプリと同じ origin で動かすと、クッキー・保存域・ほかの参加者のデータに触れられる。

## Decision

### 画面の HTML はそのまま持ち、別の origin として描く

- コードの画面（`code`）の中身を、要約ではなく HTML そのもの（`text/html`）で持つ。前の版の要約（`text/plain`）の行もそのまま読める。種類は増やさないので、開いたままの古いタブも壊れない。
- 板では、在籍者だけが読める画面の URL を `sandbox="allow-scripts"` の iframe で描く。`allow-same-origin` を付けないので、中身は一意の不透明な origin で動き、アプリのクッキー・保存域・親の画面に触れない。フォーム・ポップアップ・上の画面の移動も許さない。
- 返すときの CSP にも `sandbox allow-scripts` を入れる。URL を直接開かれても同じく隔てられる。
- 描く窓はスマホ（幅 390）か PC（幅 1280）にし、板のカードの大きさへ縮めて見せる。HTML を描くので、拡大しても粗くならない。
- 板の上では iframe に操作を渡さず、選ぶ・動かす操作を奪わない。大きく見るときだけ、中をスクロールできる。
- AI と PRD に渡す要約は、読む側（ブラウザ）が HTML から作る。PRD の材料を返す Worker は、タグを外した文言を使う。

### スクリプトは Tailwind の CDN だけを許し、外へ送る通信を止める

見た目を保つためにスクリプトを許す。代わりに、許す先を Stitch の書き出しが使うものだけに絞る。

- スクリプト：中に書いた物と `https://cdn.tailwindcss.com` だけ。
- スタイル・文字：中に書いた物と Google Fonts（`fonts.googleapis.com`・`fonts.gstatic.com`）だけ。
- 画像：`data:`・`blob:` と Stitch が使う `lh3.googleusercontent.com` だけ。
- `connect-src`・`form-action`・`frame-src` は `'none'` にする。中のスクリプトが読めるのは貼った HTML だけで、それも外へ送れない。

### 大きさと数の上限、置き場

- 1 画面の HTML は 500KB まで。Stitch の 1 画面はおよそ 13KB で、十分に余る。
- 1 回の貼り付け・zip で置く画面は 12 枚まで。ルーム全体の 40 枚の上限（ADR 0046）は変えない。
- 置き場は画像と同じ RoomDO の表にする。R2 や新しい従量課金の契約は使わない。
- zip のデザインの Markdown（`design_system.md`）は、文字のカードとして全文（16,000 字まで）を持ち、AI と PRD の文脈にする。

### 本ADRで決定しないこと

- 中の部品を動かす・書き換える編集は決めない。案として PR に残す。
- Figma 用のコピーを描くことは決めない。Figma の中でしか読めない形なので、貼ったときは置けないと知らせる（[境界](../../contracts/board-image.ts)）。
- ほかの生成ツールの HTML が使う CDN を足すかは、使われたときに CSP の見直しとして決める。

## Consequences

- 良い影響：Stitch の Code to Clipboard と zip を、画面ごとに分けて高い解像度のまま置ける。チームの全員が同じ HTML を見る。
- 悪い影響：画面ごとに iframe が 1 つ増え、Tailwind の CDN を読み込む。40 枚近く置くと板が重くなる。
- 悪い影響：Tailwind の CDN（第三者）が止まる・変わると、見た目が崩れる。描く物は貼った HTML だけなので、アプリの動作には響かない。
- 中立の影響：大きく見るときは中をスクロールできる。中のスクリプトが自分の枠を別のページへ移すことは止められないが、移った先でも sandbox は外れず、アプリの origin には入れない。
- 保証しない範囲：Stitch 以外の HTML の見た目、外の画像・CDN を使う HTML の見た目。
- 受け入れるリスク：中の HTML が見る人の IP を Tailwind の CDN・Google Fonts・画像の置き場へ知らせる。Stitch の書き出しが元から読みに行く先と同じ範囲に限る。
- 見直す条件：板が重くて見比べにくいとき、別のドメインで配る構成を用意できたとき、sandbox の仕様が変わったとき。

## Related ADRs

- ADR 0046：「HTML のコードを描かない、要約だけを持つ」を、この ADR で置き換える。中身を RoomDO に持つこと、読めるのは在籍者だけであること、WS に中身を流さないこと、枚数の上限は残る。

## References

- 2026-12-13：オーナーの要望。Stitch からの持ち込みを画像にせず、Code to Clipboard・zip でもでき、高い解像度で見比べられるようにする。部品を動かす編集まで要るかはオーナーも迷っており、まずは高い解像度で置いて見比べることを先に満たす。
- AI の提案：sandbox と CSP の中身、上限の数、Figma 用のコピーを描かないこと。
- 実装：[境界](../../contracts/board-image.ts)、[表と操作](../../workers/room/board-images.ts)、[貼り付けの読み取り](../../features/room/logic/board-image-input.ts)、[描く部品](../../features/room/molecules/html-screen-frame.tsx)。
- [MDN: iframe の sandbox](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/iframe#sandbox)、[MDN: CSP sandbox](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/sandbox)。2026-12-13 確認。
- コードの確認日：2026-12-13。
