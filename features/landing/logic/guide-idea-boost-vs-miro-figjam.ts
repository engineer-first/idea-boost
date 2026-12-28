import type { Guide } from "./guide-types";

/** 他社の機能・プランを各社の公式ページで確かめた日。本文と表はこの日の内容。 */
const CHECKED_ON = "2026年12月28日";

export const ideaBoostVsMiroFigjamGuide: Guide = {
  slug: "idea-boost-vs-miro-figjam",
  title: "MiroやFigJamの代わりに？Idea Boostとの違い | Idea Boost",
  heading:
    "Miro・FigJamとIdea Boostの違い：自由なホワイトボードか、進め方が決まったアイデア出しか",
  description:
    "Miro・FigJamとIdea Boostの違いを、無料の範囲・登録なしの参加・匿名の投票・タイマー・進め方で比較。簡単な代わりになる場面、Miro・FigJamが向く場面、組み合わせ方も紹介。",
  summary: `Miro・FigJamは、何でも自由に描けて、計画や画面づくりまで続けられるオンラインホワイトボードです。Idea Boostは、課題→問い→案→投票という用意された順番で、チームの一案を短時間で決めることを中心にしたWebアプリです。図や画面を描きたい、進め方を自分たちで組み立てたいならMiro・FigJam、進行役がいなくても迷わず一案を決めたいならIdea Boostが向いています。決めるところまでIdea Boost、そのあとの図や画面はMiro・FigJam、という組み合わせもできます。他社の内容は${CHECKED_ON}に各社の公式ページで確かめたものです。`,
  keywords: [
    "Miro FigJam Idea Boost 違い",
    "Miro 代わり アイデア出し",
    "FigJam 代わり ブレスト",
  ],
  datePublished: "2026-12-05",
  dateModified: "2026-12-28",
  sections: [
    {
      id: "difference",
      heading: "一番の違いは「自由に描く」か「決まった順に進む」か",
      blocks: [
        {
          kind: "table",
          caption: "Miro・FigJamとIdea Boostの違い",
          head: ["比べる点", "Miro", "FigJam", "Idea Boost"],
          rows: [
            [
              "どんな道具か",
              "自由に描けるホワイトボード。計画・図・振り返りまで幅広く使える",
              "自由に描けるホワイトボード。Figmaでの画面づくりにつなげやすい",
              "課題→問い→案→投票の順に一案を決めるWebアプリ",
            ],
            [
              "進め方",
              "チームが組み立てる（テンプレートあり）",
              "チームが組み立てる（テンプレートあり）",
              "用意されていて、画面のガイドとタイマーで進む。始める前にステップを変えられる",
            ],
            [
              "無料の範囲",
              "編集できるボード3つ。メンバーは無制限",
              "チームで使えるファイル3つ",
              "すべて無料（現在、有料プランはない）。1ルーム20人まで",
            ],
            [
              "アカウント登録なしの参加",
              "無料プランは閲覧のみ。編集はStarter以上",
              "有料・教育プランで、24時間のオープンセッションを開いたとき",
              "名前を入れるだけで、ルームを作ることも参加することもできる",
            ],
            [
              "投票",
              "Starter以上（無料プランは含まない）。匿名",
              "有料・教育プラン。投票中は隠れ、終わると誰がどう投票したかも見られる",
              "無料。投票中は票数も見えず、終わっても誰の票かは出ない",
            ],
            [
              "タイマー",
              "Starter以上（非公開モードも）",
              "全プラン",
              "無料。ステップごとに入っている",
            ],
            [
              "AI",
              "無料プランでもお試しの回数で、図・表・要約を作れる",
              "有料プランで、付箋をテーマごとに並べ替え・要約できる",
              "似た付箋のグループ分けと、決めた案を確かめる調査の手順づくり",
            ],
            [
              "図や画面を描く",
              "できる",
              "できる",
              "簡単な図だけ。フリーボードで、ペン・図形・線・矢印・文字を使える",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "MiroとFigJamは、付箋・図形・線・テンプレートを使って何でも描けるホワイトボードです。どの順番で何を考えるかは、使うチームが決めます。自由度が高いぶん、慣れた進行役がいると、ワークショップから設計や振り返りまで1つのボードで続けられます。",
        },
        {
          kind: "paragraph",
          text: "Idea Boostは、困りごとを出し、「どうしたら〜できる？」の問いにし、案を出して投票する、という順番が最初から用意されていて、画面のガイドとタイマーがその順番に沿って進めます。初めてのチームでも、進め方を決めずに始められます。ステップは、始める前に足す・外す・並べ替えることができます。付箋・ペン・簡単な図形を使えるフリーボードもありますが、できることはMiroやFigJamよりずっと少なめです。",
        },
      ],
    },
    {
      id: "when-miro-figjam",
      heading: "Miro・FigJamが向いている場面",
      blocks: [
        {
          kind: "list",
          items: [
            "図や画面、仕組みの絵を自由に描きたい。",
            "ワークショップの進め方を自分たちで組み立てたい。決まった手法ではなく、自分たちの型がある。",
            "アイデア出しのあとも、計画・ロードマップ・振り返りを同じボードで続けたい（Miro）。",
            "決めた案の画面を、そのままFigmaで描き始めたい（FigJam）。",
            "慣れた進行役がいて、テンプレートや外部連携を使いこなせる。",
          ],
        },
      ],
    },
    {
      id: "when-idea-boost",
      heading: "Idea Boostが向いている場面",
      blocks: [
        {
          kind: "list",
          items: [
            "ハッカソンの開始直後や授業など、限られた時間でチームの一案を決めたい。",
            "進行役がいない、または進行に慣れていない。",
            "発言する人が偏りがち。先に1人で書いてから共有し、ほかの人の票を見ずに投票したい（共有のときは発表する人の名前が出る）。",
            "初めて使う人が多く、ツールの使い方を覚える時間をとれない。",
          ],
        },
        {
          kind: "paragraph",
          text: "反対に、細かい図や画面を描きたい、用意されたステップ（書く・共有・整理・2軸で比べる・投票・決定）に収まらない進め方をしたい、試作や利用者の検証までツールの中で進めたい、という場合はIdea Boostでは足りません。",
        },
      ],
    },
    {
      id: "together",
      heading: "組み合わせて使う",
      blocks: [
        {
          kind: "paragraph",
          text: "どちらか1つを選ぶ必要はありません。たとえばハッカソンなら、最初の1〜2時間でIdea Boostを使って解く課題と作る案を決め、そのあとの画面や仕組みの図はFigJamやMiroで描く、という分け方ができます。Idea Boostの成果は、コピーするか、テキストかPNG画像で保存して持ち出せます。",
        },
      ],
    },
    {
      id: "checked",
      heading: "他社の内容について",
      blocks: [
        {
          kind: "paragraph",
          text: `Miro・FigJamの機能とプランは、${CHECKED_ON}に各社の公式ページ（料金ページとヘルプ）で確かめた内容です。料金やプランは変わることがあるため、使う前に各社の公式ページで確かめてください。料金の比較や、Canva・Mural・Lucidsparkを含めた比較は、オンラインホワイトボードの比較のガイドにまとめています。`,
        },
      ],
    },
  ],
  faq: [
    {
      question: "Idea BoostはMiroやFigJamと何が違いますか？",
      answer:
        "Miro・FigJamは何でも自由に描ける白紙のボード、Idea Boostは進行役のいらないアイデア出しツールです。Idea Boostには、課題 → 問い → 案 → 投票の手順とタイマーが最初から入っているので、進行役がいなくてもチームの一案を決められます。図や資料を自由に作るなら、Miro・FigJamが向いています。",
    },
    {
      question: "Idea BoostはMiroやFigJamの代わりになりますか？",
      answer:
        "チームで一案を決めるところまでなら代わりになります。フリーボードで簡単な図は描けますが、細かい図や画面を描く、計画や振り返りまで同じボードで続ける、といった使い方には向かないので、その部分はMiroやFigJamと組み合わせて使ってください。",
    },
    {
      question: "MiroやFigJamでも、Idea Boostと同じ進め方はできますか？",
      answer:
        "できます。テンプレートを用意し、進行役が時間を区切って、先に1人で書く・投票で決めるを進めれば同じ流れになります。投票やタイマーが使えるプランかどうかは、先に確かめてください。Idea Boostは、その進行をアプリが受け持つので、進行役がいなくても進められます。",
    },
    {
      question: "Idea Boostは無料ですか？",
      answer:
        "現在は無料で、有料プランはありません。投票とタイマーも無料で使えます。",
    },
  ],
  sources: [
    { label: "Miro — 料金プラン", url: "https://miro.com/ja/pricing/" },
    {
      label: "Figma — 料金プラン",
      url: "https://www.figma.com/ja-jp/pricing/",
    },
    {
      label: "Figma Learn — Stay on track with the timer in FigJam（英語）",
      url: "https://help.figma.com/hc/en-us/articles/4402269549591",
    },
    {
      label: "Figma Learn — Run voting sessions in FigJam（英語）",
      url: "https://help.figma.com/hc/en-us/articles/9359912208663",
    },
    {
      label: "Figma Learn — Use AI tools in FigJam（英語）",
      url: "https://help.figma.com/hc/en-us/articles/16822138920343",
    },
    {
      label: "Miro Help Center — Voting（英語）",
      url: "https://help.miro.com/hc/en-us/articles/360017572274-Voting",
    },
    {
      label: "Figma Learn — Compare Figma plans and features（英語）",
      url: "https://help.figma.com/hc/en-us/articles/360040328273",
    },
    {
      label: "Figma Learn — Invite visitors to an open session（英語）",
      url: "https://help.figma.com/hc/en-us/articles/4410786053911",
    },
  ],
  related: [
    "online-whiteboard-comparison",
    "online-brainstorming-tools",
    "hackathon-idea",
    "brainstorming-participation",
    "idea-voting",
  ],
};
