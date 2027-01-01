# ループの Issue と PR の書き方

ループが書く Issue と、ループの PR（オーナーのアカウントで動くセッションがマージまで進める PR を含む）の本文の形、画面の撮り方・添付の仕方の正本。オーナーとメンバーが1件を1分で判断できることを目指す。

## Issue の本文

ループが立てる Issue（`loop:ux`・`loop:proposal`・`loop:ready` など）は自由に書き、短くする（[ADR 0065](../adr/0065-light-loop-issues.md)）。

- **困りごと**：誰が・どの場面で・何に困るか。**なぜ今か**。合わせて2〜5行。
- 必要なら**場所の手がかり**を1行（画面とステップ、またはファイル）。
- 提案は案を1行ずつ（3案まで）と、末尾に「作ってほしければ `loop:ready` を、要らなければ not planned で閉じてください」。
- 受け入れ条件・長い背景・決まった見出しは書かない。画像は、言葉より早く伝わるときだけ1枚（[画像の添付](#画像の添付)）。
- 公開リポジトリなので、実名・メールアドレス・本番のデータ・秘密を書かず、画像にもローカルの架空データだけを写す。

## PR の本文

画面が変わるかどうかにかかわらず、すべて次の形にそろえる。「仕組みの図」「変える前の画面」「変えた後の画面」「DBの変更」は、該当しなければ節ごと省く。

````markdown
Closes #N（Issue 全体を終えない PR は Refs #N。Issue が無ければ、見つけた記録へのリンク）

## 何が問題か

元の Issue の困りごとを1〜3文で。polish のように Issue の無い欠陥は、歩いた旅と見つけた瞬間。

## どう変えたか

何をどう変えたか。選ばれた案（案A など）と、Issue に書かれていない細部をどう決めたか（設計判断）。

### 仕組みの図（該当する PR のみ）

<何がどう変わったかの1文要約>

```mermaid
...
```

### DBの変更（DB変更がある PR のみ）

D1 / DO の対象・スキーマの差分・既存データへの影響・migration・復旧時の注意点（書式は diagrams.md）。

## 変える前の画面（画面が変わる PR のみ）

<画面幅・ステップ・役割・何をした直後か>

![変える前：<枠の所>](./before.png)

## 変えた後の画面（画面が変わる PR のみ）

<変える前と同じ条件>

![変えた後：<枠の所>](./after.png)

## 確認結果

確かめたこと（テスト・verify での操作・付箋の移動の計測）と結果。未確認があれば書く。

## Risk

Risk: R0〜R2。理由、戻し方、巡回で見てほしい所。
Loop: <build|polish|mend|watch>
````

- 本文の先頭に元の Issue へのリンクを置く。無ければ、mend は失敗した run と原因の PR、polish は polish log の記録へのリンクで代える。欠陥を複数直した PR は、欠陥ごとに「何が問題か」〜「変えた後の画面」を繰り返す。
- 変える前と後は、画面幅・データ・ステップ・役割をそろえ、同じ所を同じ色の枠で囲む。変える前は develop の別 worktree か、変更を入れる前に撮る。
- 画像はコメントに分けず、本文に埋め込む。

## 仕組みの図の書き方

実装の関数名を知らなくても、データのやり取りや挙動がどう変わったかを1分でつかめる Mermaid 図を載せる（すべての PR 共通）。箱の形・色・役割名と見本、DB 変更は[図のカタログと見本](../../.agents/skills/write-pr/references/diagrams.md)が正本。

### いつ描くか

| 判定 | 対象の PR |
| - | - |
| **必須** | R2 すべて（境界・同期・保存・認可・DB / migration） |
| **必須** | R1 のうち動き・連動が肝のもの（複数人の画面が連動、条件分岐、タイミング競合） |
| **任意** | 1つの画面の中だけの R1（前後の画像や箇条書きで伝わらない制約があるときだけ） |
| **不要** | R0 すべて |

### 図の種類（3つから1つ選ぶ）

1. **やり取りの図（時間順：`sequenceDiagram`）** — 通信順、タイミングのすれ違い、再接続。
2. **状態・条件の図（切り替わり：`flowchart` / `stateDiagram-v2`）** — 条件による表示・操作可否・誤検知防止。
3. **データの流れ・構造の図（どこからどこへ：`flowchart LR` / `TB`）** — 発生源・絞り込み・送らないもの・保存先。

### 書き方とガード

- **カタログから選ぶ：** 箱の形・`classDef` の色・役割（仕組み）名は [カタログ](../../.agents/skills/write-pr/references/diagrams.md#部品と言葉のカタログ) だけを使う。関数名・ファイル名・イベント名・型名・コンポーネント名は入れない。
- **一発で出す（描画検査はしない）：** 図は実装に関わらないため、Playwright 等で図を描画して確かめたり撮ったりしない。
- **大きさ・改行・要約：** 直上に1文の要約を置く。1図あたり **箱8個以内・矢印10本以内** を目安に周辺を切り、ラベルは **1行12〜14文字以内** で `<br/>` 改行する。
- **強調・並び・折りたたみ：** 変更箇所は `changed` で目立たせ、前後比較は **上＝変更前 → 下＝変更後** の縦積みにする。短い1図は開いたまま、2図並べや縦に長い図だけ `<details>` で閉じる。

## 画面の撮り方

撮るのは `verify` skill で起動したローカルだけ。既定は PC 幅（1280×800）で、問題が出る幅が別ならその幅で撮り、本文に幅を書く。

### 問題の箇所を枠で囲む

撮る前に、ページの上で問題の要素を枠で囲む。どのブラウザ操作でも、ページで次の JavaScript を実行してから撮る（agent-browser は `eval`、Playwright は `page.evaluate`、Orca 内蔵ブラウザは JavaScript の実行）。`"SELECTOR"` を問題の要素の CSS セレクタに、`"LABEL"` を枠の名前（「マイ付箋の欄」「案A」など、無くてよい）に替える。

```js
((target, label) => {
  const el = typeof target === "string" ? document.querySelector(target) : null;
  if (typeof target === "string" && !el) throw new Error(`not found: ${target}`);
  el?.scrollIntoView({ block: "center" });
  const r = el ? el.getBoundingClientRect() : target;
  const left = Math.max(2, r.left - 4);
  const top = Math.max(2, r.top - 4);
  const right = Math.min(innerWidth - 2, r.left + r.width + 4);
  const bottom = Math.min(innerHeight - 2, r.top + r.height + 4);
  if (right <= left || bottom <= top) throw new Error("mark is outside the viewport");
  const box = document.createElement("div");
  box.dataset.loopMark = "";
  Object.assign(box.style, {
    position: "fixed", left: `${left}px`, top: `${top}px`,
    width: `${right - left}px`, height: `${bottom - top}px`, boxSizing: "border-box",
    border: "4px solid #e11d48", borderRadius: "8px",
    pointerEvents: "none", zIndex: "2147483647",
  });
  if (label) {
    const tag = document.createElement("span");
    tag.textContent = label;
    Object.assign(tag.style, {
      position: "absolute", left: "-4px", top: top >= 30 ? "-30px" : "0",
      padding: "3px 10px", background: "#e11d48", color: "#fff",
      font: "bold 15px sans-serif", borderRadius: "4px", whiteSpace: "nowrap",
    });
    box.append(tag);
  }
  document.body.append(box);
})("SELECTOR", "LABEL");
```

- 撮った後は `document.querySelectorAll("[data-loop-mark]").forEach((n) => n.remove())` で消してから操作を続ける。
- 要素を選べないとき（canvas の上の位置など）は、セレクタの代わりに `{ left: 900, top: 0, width: 380, height: 800 }` のような画面上の位置（px）を渡す。
- 枠は1枚に1〜3個。それ以上なら画像を分ける。

### 変えた時の画面イメージを作る

上から順に、作れるものを選ぶ。案が複数あれば、案ごとに1枚ずつ作る。

1. **ローカルの画面を書き換えて撮る。** ページの JavaScript で DOM を直接書き換え、変える前と同じ条件・同じ枠で撮る。コードは変えない。
2. **HTML のモックを撮る。** 作業用ディレクトリ（リポジトリの外）に、[DESIGN.md](../../DESIGN.md) の色と文字に寄せた HTML を1枚書き、リポジトリのルートで `npx playwright screenshot --viewport-size=1280,800 file:///<パス>/mock.html <作業用ディレクトリ>/after-a.png` で撮る。
3. 動き・タイミング・複数人の同期など静止画で示せないものは、作れない理由と、画面の変化を1〜2行で書く。

## 画像の添付

`gh issue` / `gh pr` の `create`・`edit`・`comment` の `--attach` で添付する。

- 本文は一時ファイル（リポジトリの外）に書き、画像を相対パスで `![…](./before.png)` と参照する。`--body-file body.md --attach ./before.png` と渡すと、`gh` が参照をアップロード先の URL に置き換える。参照していない画像は末尾に足される。
- 既存の本文に足すときは、直前に最新の本文を取得し、追記を残す。
- 投稿後に本文を読み、参照が `https://github.com/user-attachments/assets/` で始まる URL になっていることを確かめる。

### 添付できなかったとき

`--attach` は一部の画像だけ失敗しても Issue・PR を作り、終了コードを 0 以外にする。同じ Issue・PR を作り直さず、作られた本文を読んでから次のとおりにする。

- **1回だけやり直す。** 欠けた画像の所にローカルの参照を残した本文ファイルを `--body-file` で渡し、欠けた画像だけを `--attach` する。
- **Issue** は、付かなければ画像の所を消して文章だけで残す。
- **PR** は、画面の前後の画像がそろうまで auto-merge を予約せず、理由を PR にコメントする。次の build が[止まっている PR](prompts/build.md#止まっている-pr-を流すとき)として拾って足す。
- 画像をリポジトリにコミットして代わりにしない。
