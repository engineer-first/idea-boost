---
version: alpha
name: IdeaBoost
description: 初学者チームが迷わずアイデアを出し、チームで選べるブレスト支援ツールの見た目の基準。白いボードと作者色の付箋が主役で、主色の青は「次にやること」だけを照らす。
colors:
  primary: "#035EDE"
  primary-strong: "#0049B4"
  primary-soft: "#E8F1FF"
  on-primary: "#FFFFFF"
  accent: "#FFCF4A"
  on-accent: "#121D2F"
  ink: "#121D2F"
  muted: "#516079"
  line: "#DDE5F1"
  line-strong: "#8391A6"
  surface: "#FFFFFF"
  surface-muted: "#EFF3F8"
  canvas: "#F8FBFE"
  state-select: "#0B93F5"
  state-focus: "#C2410C"
  state-decided: "#1E8E3E"
  state-decided-text: "#188038"
  state-excluded: "#5F6C81"
  warning: "#B45309"
  warning-soft: "#FEF3E2"
  danger: "#D92D4A"
  danger-soft: "#FDEEF1"
  danger-text: "#B42339"
  vote-subjective: "#C70036"
  vote-subjective-soft: "#FFE4E6"
  vote-subjective-text: "#4D0218"
  vote-objective: "#1447E6"
  vote-objective-soft: "#DBEAFE"
  vote-objective-text: "#162556"
  step-write: "#7C3AED"
  step-share: "#0E7C86"
  step-organize: "#A16207"
  step-vote: "#A21CAF"
  ai: "#7522B3"
  pen-black: "#121D2F"
  pen-gray: "#8391A6"
  pen-red: "#D92D4A"
  pen-orange: "#E8710A"
  pen-yellow: "#F2C200"
  pen-green: "#1E8E3E"
  pen-blue: "#035EDE"
  pen-purple: "#7C3AED"
typography:
  headline-display:
    fontFamily: Noto Sans JP
    fontSize: 30px
    fontWeight: 800
    lineHeight: 1.3
  headline-lg:
    fontFamily: Noto Sans JP
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.4
  headline-md:
    fontFamily: Noto Sans JP
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1.5
  headline-sm:
    fontFamily: Noto Sans JP
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.5
  body-md:
    fontFamily: Noto Sans JP
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.75
  body-sm:
    fontFamily: Noto Sans JP
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.7
  note-body:
    fontFamily: Noto Sans JP
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
  label-md:
    fontFamily: Noto Sans JP
    fontSize: 16px
    fontWeight: 700
    lineHeight: 1.4
  label-sm:
    fontFamily: Noto Sans JP
    fontSize: 14px
    fontWeight: 700
    lineHeight: 1.4
  label-xs:
    fontFamily: Noto Sans JP
    fontSize: 12px
    fontWeight: 700
    lineHeight: 1.4
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  note-width: 200px
  note-height: 150px
rounded:
  note: 2px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.lg}"
  button-primary-hover:
    backgroundColor: "{colors.primary-strong}"
    textColor: "{colors.on-primary}"
  button-waiting:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    rounded: "{rounded.lg}"
  button-ai:
    backgroundColor: "{colors.ai}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.lg}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.lg}"
  notice-warning:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
    rounded: "{rounded.lg}"
  marker-highlight:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  stamp-decided:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.state-decided-text}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
---

# IdeaBoost DESIGN.md

IdeaBoost の画面を、人も AI エージェントも同じ基準で作るための文書です。本文が意図と使い方、先頭の YAML がその値です。
形式は [Google Labs の DESIGN.md](https://github.com/google-labs-code/design.md)（alpha）に合わせ、`npx @google/design.md lint DESIGN.md` で検査できます。
まだ実装に入っていない項目は、末尾の「決まり具合」にまとめています。

色などの値は、固定した `@google/design.md` から `npm run gen:design-tokens` で [app/design-tokens.css](app/design-tokens.css) に生成します。生成物は直接編集せず、YAMLを変更して再生成します。`npm run check:design-tokens` が生成物との一致を、`npm run lint:design` がこの文書の形式を検査し、CIでも実行します。[app/globals.css](app/globals.css) はshadcnの名前を生成変数へ対応させます。角丸はこの対応層を通じて用途ごとに適用します。生成された余白は、対応付けるまで画面へ適用されません。

## Overview

**ひらめきが次々に出て、チームで選び切れる。** 見た目はこの体験を支えるためにあります。
対象はアイデア出しに慣れていない初学者のチームで、自由なホワイトボードではなく「道案内」を提供します（[PRD](docs/prd.md)）。

- **主役は付箋と人。** 白いボードの上で、作者色の付箋がいちばん目立つようにします。付箋は現実の付箋と同じく、枠や飾りを付けません。ボタンやパネルなどの操作部品は白と灰色を基本にし、付箋より目立たせません。

- **主色は「次にやること」を照らす。** 青は主ボタン・現在のステップ・投票など、今触る場所だけに使います。面積が小さいほど道案内として効きます。

- **基本はシンプルに、ワクワクは角の丸さで出す。** 色や飾りは足さず、丸みのある部品で硬すぎない印象にします。LP ではヒーローの見出しを太くするなど、表現を足してよいです。

- **言葉は足さない。** ボタンの文言で分かることは説明しません。説明による安心感より、少なさを取ります。

LP・成果画面は表現を豊かにしてよく、作業ボードは付箋と次の行動を主役にして装飾を控えます。テーマはライトだけです（PRD §9）。

## Colors

色は役割で選びます。同じ値でも意味が違えば別のトークンにし、後から片方だけ変えられるようにします。

- **主色（`primary` `#035EDE`）：** 色相 260° の青。主ボタン、現在のステップ、投票、リンクに使います。選択枠には使いません（下の「状態」）。「とっつきやすく、目に優しい」という理由で、紫寄りの案から選びました（[#841](https://github.com/engineer-first/idea-boost/issues/841)）。

- **濃い色・淡い色（`primary-strong` / `primary-soft`）：** ホバーと淡い面の文字、現在のステップなど小さな面の背景に使います。

- **アクセントの黄（`accent`）：** 基本は使いません。LP の見出しのマーカーや、依頼文の雛形の「埋める所」（欄の中の印と、それを選ぶ札）など、必要なときだけ小さな面に使い、文字は濃い色（`on-accent`）を乗せます。

- **文字と面：** 本文（`ink`）は主色の色相を少し含んだ濃紺、補足は `muted`。パネルは白（`surface`）、ボードはわずかに青みのある白（`canvas`）です。

- **淡い操作面（`surface-muted`）：** 通常の補助ボタン・ホバー・メニューの淡い背景に使います。例外として、個人ステップのマイ付箋の欄（自分だけに見える作業面）にも使い、白いボードと別の面だと示します。開始待ちの「AI に相談」の欄も、枠を足さずに説明パネルの中で一まとまりと示すためにこの面にします。これらの欄の上のボタン・入力欄・カードは白（`surface`）にして、面に溶けないようにします。shadcn の `muted`・`secondary`・`accent` を対応させ、補足文字の `muted` や装飾の黄の `accent` とは区別します。

- **強い線（`line-strong`）：** 押せないボタンの破線枠など、白地の上で 3:1 を確保したい線に使います。普段の区切りは `line` です。

- **注意の淡い面（`warning-soft`）：** ダイアログで気を付けてほしいこと（未完了のメンバーなど）を示すカードの背景です。文字は `warning` を乗せます。

- **危険の淡い面（`danger-soft` / `danger-text`）：** エラー表示や削除の確認など、取り消せないことを伝える小さな面です。`danger` の文字は小さいと 4.5:1 に届かないため、文字は 1 段濃い `danger-text` にします。例外として、マイクが開いている間（声で書くボタンの「聞いています」）は、録音中の慣習に合わせてボタンの面・枠・点に `danger` の系統を使います。このとき文は普通の文字色にし、赤い文字は失敗の知らせだけに残します。

- **ドット投票のシール（`vote-subjective` / `vote-objective`）：** 投票の種類を見分ける色です。「イチオシ！」（内部名 `subjective`）は赤みのローズ、「需要ありそう」（内部名 `objective`。課題・問いのフェーズでは同じシールを「いいね」と呼ぶ）は青で、`danger` や `primary` とは役割が違うため別に持ちます。種類ごとに3段あり、濃い色はシールの枠と線のアイコン（「イチオシ！」は星、「需要ありそう」は人々）、パレットの種類のタグ（「主観」「客観」、白字）・タイルの枠（選んでいなくても種類の色で示す）・残票の点、`-soft` はシールの面とパレットの選択中・ホバーの面、`-text` は票数バッジと選択中のパレットの文字です（白と `-soft` の上で 4.5:1）。ほかの段は、この3つに透明度（`/40` など）を付けて作ります。2種類のシールは同じ描き方（薄い面・種類の色の枠・同じ太さの線のアイコン）にそろえ、形と色で見分けます。「イチオシ！」は丸、「需要ありそう」は角丸四角です。パレットの残票の点も同じ形で、残りは塗り、使った票は中抜きの枠にします。付箋の上のシールはアイコンだけにし、合わせたときに「イチオシ！（主観）」のような1行のツールチップで名前を示します。トークン名はコードの種類名に合わせ、画面の言葉（「イチオシ！」「需要ありそう」）には合わせません。

- **ステップの種類（`step-write` / `step-share` / `step-organize` / `step-vote`）：** 開始待ちの「全体の流れ」、ボード中央上部のステップバー、ステップバーのフェーズ名から開く手順の一覧、ルームを作成の流れの見本（流れの絵）だけで使い、ステップのアイコンを役割ごとに塗り分けて、フェーズが変わっても同じ種類だと分かるようにします。個人で書くは紫、共有は青緑、整理（グループ化・2軸マップ）は黄土、投票は赤紫、決定は `state-decided` の緑です。状態色ではなく、操作を促す色でもないので、ほかの画面やボタンには広げません。主色の青、注目のオレンジ、危険の赤、投票シールの色（`vote-*`）とは色相を離します。黄土は `warning` と近いため、同じ画面に注意の表示を並べません。アイコンの線に濃い色、丸い面にその色を 14% 混ぜた淡い面を使い、面の上で 3:1 を確保します。種類は色だけでなくアイコンの形でも見分けます。文字には使いません。

- **AI の操作（`ai`）：** 押すと AI が手伝う操作（整理の「AI でグループ分け」など）だけに使い、ボタンの面を `ai` の紫から主色の青へ、左から右へのグラデーションにして、白い文字を乗せます（`button-ai`）。白い文字は両端で 4.5:1 を超えます。1 画面に 1 つまでにし、説明文・枠・アイコンだけの飾りには広げません。色相は OKLCH で 305° とし、`step-write`（293°）・`step-vote`（324°）の紫から離します。ステップの色は淡い丸とアイコンの線にだけ使い、濃い色で面を塗らないので、塗った面とアイコンの Sparkles でも見分けられます。

- **ペンの線（`pen-black` / `pen-gray` / `pen-red` / `pen-orange` / `pen-yellow` / `pen-green` / `pen-blue` / `pen-purple`）：** フリーボードのペンと蛍光ペンで描く線の色です。8 色は暗い色・暖色・寒色の順に並べ、隣どうしで明るさか色みが大きく違うようにして、赤と緑のように色みが近く見える組も明るさや並びの位置で見分けられるようにします。黒・灰・赤・緑・青・紫は `ink`・`line-strong`・`danger`・`state-decided`・`primary`・`step-write` と同じ値で、盤面の色の数を増やしません。橙と黄は蛍光ペンで字の上に引いても下が読める明るい色です。黄はペンでも選べますが白地では薄い（コントラスト約 1.7:1）ので、色を選ぶ丸には `line-strong` の細い枠を付けて見分けられるようにします。役割が違うので名前は分け、ほかの画面やボタンには使いません。

- **ページ背景：** `surface` の白を使います。ボード用の `canvas` と役割を分けます。

- **キーボードフォーカス：** リングは `primary` を使います。操作対象を示し、注目の `state-focus` とは区別します。

### 状態

状態色は役割ごとに1色にします。鮮やかな色が同時にいくつも出ると、やかましく見えるためです。小さな文字に使うときだけ、同じ色相の1段濃い色で 4.5:1 を確保します。

| 状態         | 色                                       | 理由                                                                                                                    |
| ------------ | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 選択（操作） | 明るい青 `#0B93F5`                       | 多くのツールの選択色に合わせ、主ボタンと見分ける。付箋との間に白い 1px の隙間を挟み、どの作者色の上でも見えるようにする |
| 注目         | オレンジ `#C2410C`                       | いま目を向けてほしいもの（採用候補の付箋、待っているメンバー）に使う。注意を向ける色として一般的で、黄より好まれた      |
| 決定         | 緑 `#1E8E3E`（はんこの文字は `#188038`） | 成功・完了は緑、という多くの人の共通認識に合わせる。値は Google の緑に合わせ、16px の文字だけ 1 段濃くする              |
| 候補外       | 青みの灰 `#5F6C81`                       | 作者色を薄く残し、消えたようには見せない                                                                                |

### 作者色（付箋）

付箋の色は、誰が書いたかを示します。表示色の正本は `features/room-members/logic/note-color.ts`、割り当て順は `contracts/room-protocol.ts` で、ここには値を写しません。

- **付箋には名前を出さない。** 誰の意見かより中身で「いいな」と思えるように、付箋は色だけで書き手を示します。誰がどこにいるかを知りたいカーソルや参加者一覧には名前を出します。
- **割り当ての順は案E の表のとおり。** 黄色・青・薄い赤・濃い青緑・緑の順で、少人数ほど明るさと色相の離れた色から使います。
- **明るく楽しい色にする。** 地は Miro の付箋の 14 色に、足りない 6 色を同じ明るさ・鮮やかさで足した 20 色です（[#1682](https://github.com/engineer-first/idea-boost/issues/1682) の案E）。保存・通信用の色 ID は変えず、割り当ての順に 1〜20 番の色を当てているので、ID の名前と見た目の色は一致しません。画面に出す色の名前は `NOTE_COLOR_NAMES` と `boardMemberRemoval.colors` を使います。
- 付箋に入力した文字は、どの色でも同じ濃い色（`note-color.ts` の `FOREGROUND_COLOR`）にし、全色で 7:1 以上を保ちます。
- 付箋には、作者色の濃い枠は付けません。選択・注目・決定の輪や枠と混ざらないよう、付箋の作者色は地の色だけで示します。
- 例外として、フリーボードの「ふきだし」型は紙ではなく話した言葉なので、紙の影もしっぽも付けず、作者色の濃い色（`accentColor` を地に寄せた色）の 2px の枠と太字で形を示します（hidane のふきだしを手本にした）。大きさは文字の長さに合わせ、1 文字なら小さく、長い文は付箋の幅（200px）で折り返します（`features/notes/logic/bubble-note-size.ts`）。
- 参加者の一覧（共有する順番・右上の参加者）では、各行に付箋と同じ色の四角（色見本、`MemberColorChip`）を出し、アイコンの外側に同じ系統の濃い輪を付けて、「この色の付箋はこの人」と結びます。色見本は読み上げで色の名前を伝えます。自分の行は「あなた」の青い輪を優先し、作者色の輪は付けません。ボードの上に並ぶアイコンには輪を付けません。
- 淡い地の色は白い面に溶けるため、見ている画面の枠やその表示の縁など、地の色を線で示す所だけは同じ系統の濃い色（`accentColor`、白と 3:1 以上）を使います。縮小した配置図・成果の盤面の付箋には、作者色ではなく灰色の細い縁（`border`）を付けて形を示します。

### 値を直接書かない

色と角丸は値ではなく名前で書きます。Tailwind では `bg-primary`・`rounded-lg`、CSS では `var(--ib-color-*)` を使い、淡い面は `color-mix(in oklab, …)` で名前から作ります（`oklch` は色相がずれる）。名前と値の一覧は Storybook の `Design/Tokens` で見られます。

`npm run lint` が CSS の hex と Tailwind の既定パレットをエラーにします。Biome は `class` / `className` 属性と `cn()` などの引数だけを見るため、定数の文字列に書いた既定パレットはレビューで確認します。値を残すときは `biome-ignore lint/style/noHexColors: <理由>` を書き、ファイル全体なら `biome.json` の `overrides` に入れます。今の `overrides` はテスト・stories（見本の色）、LP の配色、ガイドのイラストです。`room-board-canvas.tsx`・`room-board-header.tsx` は Biome の不具合でパレットの検査だけ外しています（[biome#11342](https://github.com/biomejs/biome/issues/11342)）。

## Typography

日本語の読みやすさを最優先にします。

- **すべての画面を Noto Sans JP の1書体にする。** 可変フォントを `display: swap` で配信します。太さ（400・700）とサイズだけで差をつけます。例外として、LP のヒーローの見出し（h1）だけ 800 を使います。技術的な等幅表示には Geist Mono を残します。
- **標準は 16px。** 本文・ボタン・入力欄に使います（デジタル庁・SmartHR・Miro と同じ）。付箋の文字も 16px で、利用者は変えません（`contracts/board.ts` の `NOTE_DEFAULT_FONT_SIZE`）。大きい字の付箋だけが目立たないよう、どの付箋も同じ大きさにそろえます。入力欄は、スマホで画面が拡大されないよう 16px 未満にしません。
- **場所が足りない部品は 14px、最小は 12px。** ボード上のツールバーや HUD は 14px、補足やバッジは 12px です。
- **段階は 12・14・16・18・20・24px**（Tailwind の `text-xs`〜`text-2xl`）。LP の大見出しは表示用途の既存サイズを使います。足りなければ、用途と一緒にここへ追加します。
- **最小サイズは拡大・縮小前の値です。** ボードのズームや成果の盤面プレビューは縮小できます。例外として、2軸マップ（3-2〜3-5）の付箋の本文は、全体表示で縮小しても画面上 12px 以上を保ち、枠に入りきらない分は「…」で省きます（軸の名前・高低の言葉と同じ考え方）。

## Layout

4px を最小単位にして余白を取ります。付箋は幅 200px で、高さは 150px から文字量に合わせて伸びます（`contracts/board.ts`）。
作業ボードは画面いっぱいに広げ、操作部品（HUD）は四隅に浮かべて、付箋と重ならないよう端に余白を取ります。
20人の参加、長文の付箋、縮小表示、狭い画面幅でも崩れないことを確かめます。

## Elevation & Depth（影と重なり）

奥行きは「紙」と「浮いた道具」の2種類だけにします。

- **付箋＝机に貼った紙。** 下辺からだけ影が出て、端がわずかに浮いて見えます（`features/notes/logic/note-shadow.ts` から、ドメインに依存しない紙の影の計算 `lib/paper-shadow.ts` を利用）。
- **HUD・メニュー・ダイアログ＝ボードの上に浮いた道具。** 柔らかく広い影を1種類だけ使います。
- **候補外の付箋** は影を消し、点線の縁にします。

道具の影の値の正本は [app/globals.css](app/globals.css) の `--elevation-tool` です。`@google/design.md` CLI v0.4.0 は影のスキーマと CSS export に対応していないため、YAML へ未対応キーを追加せず、ここだけ CSS に定義します。CLI が対応したら YAML へ移します。Tailwind は `shadow-tool`、CSS Modules は `var(--elevation-tool)` で共用します。通常の入力・ボタン・ページ内パネルは浮遊影を付けません。選択リング・発光・はんこ・押し込みは状態表現として別に維持します。

## Shapes

付箋は角をほぼ立て（2px）、UI の部品は丸くします。付箋は「紙」、部品は「道具」として見分けがつくようにするためです。
入力欄は 8px、ボタン・パネルは 12px、HUD・ダイアログは 16px、バッジ・チップは丸にします。

## Components

### 付箋の状態

付箋は普段は枠を付けず、選択・注目・決定・候補外のときだけ見た目を足します。具体的な見た目と動きは付箋の部品（`features/notes/molecules/`）が正本です。別の画面で同じ状態を出すときは、それを使うか真似てください。

- **決定は、ボードの中でいちばん目立たせる。** チームで選び切った結果なので、離れて見ても分かるようにします。今は付箋の浮き上がりと「決定」のはんこで示しています。上部の「決定した課題」など狭い欄では、見切れないように拡大せず、はんこを付箋の内側の右下に置きます。
- **押せば決定できる付箋は、はんこと同じ緑で予告する。** 決定ステップで自分がポインターやフォーカスを合わせた候補にだけ、白地に緑の枠と文字の「決定する」を付箋の中に出し、押した結果（緑のはんこ）とつなげます。枠は参加者と同じ注目のオレンジ点線のままにし、下端の投票結果を隠さない高さに置きます。
- **動きは短く。** 次々に押し替えても待たされない速さにし、外れるときは静かにします。
- **枠が重なるときは、選択がいちばん内側。**
- **状態は色だけで伝えない。** 線の種類や文字も組にして、色の見え方に差がある人にも伝わるようにします。

### ボタン

利用者はボタンの文言を見て操作を決めます。何が起きるかを文言で言い切り、押せるかどうかは形と線でひと目で分かるようにします（[#896](https://github.com/engineer-first/idea-boost/issues/896)）。

| 種類   | 使う場面                          |
| ------ | --------------------------------- |
| 主     | 次にやること（1画面に1つが基本）  |
| 補助   | キャンセル・並ぶ操作              |
| 控えめ | HUD・メニューの道具               |
| 危険   | 削除・戻せない操作の確定          |
| AI     | AI が手伝う操作（1画面に1つまで） |

- **押せない状態は、種類にかかわらず面を外し、破線の枠で示す。** 淡い面に濃い文字だと押せるように見えるためです。アイコンだけの小さいボタンは破線が騒がしくなるので、薄くするだけにします。投票パレットの使い切ったタイルも同じ破線と灰色で示しますが、押すとその種類の自分の票をすべて取り消せます。選択中は種類の色の薄い面だけで示し、チェックは付けません。
- **AI の操作は、主ボタンと並んでも「次にやること」にはしない。** 主色の青だけの面は次へ進む操作に残し、AI の操作は紫から青のグラデーションと Sparkles で「頼むと手伝ってくれる」操作だと見分けます。押せない間はほかと同じく面を外して破線の枠にします。
- **HUD の道具欄に置く AI の操作は、ほかの道具と同じ控えめなボタンに、`ai` の色の Sparkles を置く。** フリーボードの左の道具欄（「AI でグループ分け」）のように、44px 角の道具が縦に並ぶ所でだけ使います。グラデーションの面は道具欄では重く、ほかの道具と大きさがそろわないためです。名前はほかの道具と同じツールチップで出し、1 画面に 1 つまでの決まりは同じです。
- **開いた欄の中で補助として置く AI の操作は、補助のボタン（`outline`）に `ai` の色の Sparkles を置く。** 依頼文の雛形の「AI に例を出してもらう」のように、欄の主ボタンが別にあり、AI の操作が手伝いにとどまる所で使います。「1 画面に 1 つまで」はグラデーションの面（`button-ai`）に対する決まりで、この形と道具欄の形は数えません。
- **最後の完了（3-5 の「完了して成果を表示」）だけは、決定の緑（`state-decided-text`）の面に旗と「完了」で示す。** ほかのステップの「次のステップへ」（主色の青い矢印）と同じ場所に置くため、次へ進むのではなく終わる操作だと形と色で見分けられるようにします。押せない間は、ほかと同じく面を外して破線の枠にします。
- **待てば押せるときは、禁止ではなく、あと少しで進めることを伝える。** 待つものを言い切れるなら文言と進み具合を出し、言い切れなければ文言は変えません。文言が変わっても周りの操作を動かしません。具体的な見た目と動きは `features/room/molecules/next-phase-confirm-dialog.tsx` が正本です。ただし上部中央の帯の「次のステップへ」は、投票・採用を待つ間も理由の文を出さず、押せない形だけで示します（2026-12-04 のオーナーの指摘）。

### ダイアログ

確認には `AlertDialog`、入力には `Dialog` を使います。

- **タイトル・メインのコンテンツ・二者択一のボタンの3つで構成する。** コンテンツは入力などの操作箇所か、未完了メンバーなどの今の状態です。帯・区切り線・種類のアイコンは付けません。何のダイアログかはタイトルの言葉で、どれだけ重いかは主ボタンの色で伝えます。
- **説明は書かない。** 例外は、説明そのものが目的の画面（オンボーディング）、操作の失敗など今の状態、取り違えると取り返しがつかない操作の短い一文です。
- **ボタンは横幅いっぱいに大きく並べ、主ボタンを右に置く。** 利用者はボタンを見て決めるため、次の行動をいちばん大きく見せます。
- **注意点は `warning-soft` のカード1つにまとめる。**

## Do's and Don'ts（やること・避けること）

- 入力の制約は常に書かず、違反したときに初めて伝える。

- 短い通信待ちで「処理中…」などの中間表示へ切り替えて画面をチラつかせない。元の表示のまま二重操作だけを防ぎ、完了後に次の状態へ切り替える。

- 主色は「次にやること」が分かる場所に絞る。広い面に色を付けたくなったら、`primary-soft` か白にする。

- フェーズが変わっても、主ボタンと選択の色は変えない。フェーズの違いはステップの番号や見出しで示す。

- 付箋には常時の枠線を付けず、作者色と影で見分ける（PRD §9）。枠は状態を示すときだけに使う。

- 文字は背景に対して 4.5:1 以上、状態を示す枠線は 3:1 以上のコントラストにする。

## 決まり具合

この文書のうち、まだ実装に入っていないものです。実装したら行を消します。今は該当する項目はありません。
