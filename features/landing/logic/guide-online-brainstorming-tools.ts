import type { Guide } from "./guide-types";

/** 他社の料金・機能を各社の公式ページで確かめた日。表と本文はこの日の内容。 */
const CHECKED_ON = "2026年11月28日";

export const brainstormingToolsGuide: Guide = {
  slug: "online-brainstorming-tools",
  title: "無料で使えるオンラインのブレストツール比較 | Idea Boost",
  heading:
    "オンラインのブレスト・アイデア出しツールの比較：FigJam・Miro・Canva・Excalidraw・Idea Boost",
  description:
    "チームでオンラインのブレストに使える無料ツールを比較。FigJam、Miro、Canvaのホワイトボード、Excalidraw、Idea Boostの無料の範囲・料金・投票とタイマー、場面ごとの選び方をまとめました。",
  summary: `チームでオンラインのブレストをするとき、無料で始められる主なツールはFigJam、Miro、Canvaのホワイトボード、Excalidraw、Idea Boostです。図や画面の案まで自由に描き込むならFigJamかMiro、発表資料づくりと一緒に進めるならCanva、手描き風の図をすぐ一緒に描くならExcalidraw、進行役なしで課題から一案を決めるまで進めたいならIdea Boostが向きます。他社の料金と機能は${CHECKED_ON}に各社の公式ページで確かめた内容です。`,
  keywords: [
    "ブレスト ツール 無料",
    "アイデア出し ツール",
    "オンライン ブレスト ツール",
  ],
  datePublished: "2026-11-28",
  dateModified: "2026-12-28",
  sections: [
    {
      id: "summary",
      heading: "結論：何をしたいかで選ぶ",
      blocks: [
        {
          kind: "list",
          items: [
            "ブレストのあと、そのまま画面やUIの案を描きたい：FigJam",
            "ブレストから図・計画・振り返りまで、1つのボードで続けたい：Miro",
            "出た案を、そのまま発表資料やスライドにまとめたい：Canvaのホワイトボード",
            "手描き風の図を、すぐ一緒に描いて共有したい：Excalidraw",
            "進行役がいなくても、課題から問い、問いから案の順に一案を決めたい：Idea Boost",
          ],
        },
        {
          kind: "paragraph",
          text: "FigJam・Miro・Canva・Excalidrawは、何でも描ける自由なキャンバスです。進め方はチームで決めます。Idea Boostは、困りごと・問い・案の用意された順番に沿って、使われるアイデアを探すWebアプリです。目的が違うため、組み合わせて使うこともできます。",
        },
      ],
    },
    {
      id: "comparison",
      heading: "比較表：無料の範囲・料金・投票とタイマー",
      blocks: [
        {
          kind: "paragraph",
          text: `他社の内容は${CHECKED_ON}に各社の公式ページで確かめたものです。料金はページの表示どおりで、FigJam・Miro・Excalidrawは米ドル、Canvaは日本円です。月払い・年払いなどの条件や最新の内容は、各社の公式ページで確かめてください。`,
        },
        {
          kind: "table",
          caption: "無料の範囲と有料プランの料金",
          head: ["ツール", "無料で使える範囲", "有料の最安（1人あたり）"],
          rows: [
            [
              "FigJam",
              "無料のスタータープランで、共同編集できるファイルは3つまで（Figma全体の上限）。共同編集する人数は無制限",
              "月3ドル（プロフェッショナルのコラボシート）",
            ],
            [
              "Miro",
              "無料プランで編集できるボードは最新の3つまで。チームメンバーの数は無制限",
              "月8ドル（Starter・年払い）",
            ],
            [
              "Canva ホワイトボード",
              "ホワイトボードは無料で使える",
              "月1,180円（Canva Pro・月払い）",
            ],
            [
              "Excalidraw",
              "無料版があり、ソースコードも公開されている（MITライセンス）",
              "月6ドル（Excalidraw+）",
            ],
            ["Idea Boost", "現在は無料", "現在は有料プランなし"],
          ],
        },
        {
          kind: "table",
          caption: "得意なことと、投票・タイマーの機能",
          head: ["ツール", "得意なこと", "投票・タイマー"],
          rows: [
            [
              "FigJam",
              "付箋・図形・テンプレートでの共同編集。Figmaでの画面づくりにつなげやすい",
              "投票とタイマーの機能がある（使えるプランは公式ページで確認）",
            ],
            [
              "Miro",
              "付箋・図・テンプレート・外部連携。ブレストから計画・振り返りまで幅広く使える",
              "投票・タイマーはStarter以上。無料プランでは使えない",
            ],
            [
              "Canva ホワイトボード",
              "ホワイトボードの内容を、Canvaの資料やスライドづくりにつなげられる",
              "音楽付きのタイマーと、付箋へのリアクションがある。票を数える投票機能の説明は公式ページにない（2026年12月3日に確認）",
            ],
            [
              "Excalidraw",
              "手描き風の図を、同じ画面で一緒に描ける。エンドツーエンド暗号化の機能がある",
              "公式の機能一覧に、投票・タイマーの機能はない",
            ],
            [
              "Idea Boost",
              "課題・問い・案の順に、画面のガイドに沿ってチームの一案を決める",
              "ステップごとのタイマーと、ほかの人の票を見ずに入れる2種類の投票がある",
            ],
          ],
        },
      ],
    },
    {
      id: "tools",
      heading: "ツールごとの特徴",
      blocks: [
        {
          kind: "example",
          label: "それぞれのツールでできること",
          items: [
            {
              label: "FigJam",
              text: "Figmaのオンラインホワイトボードです。付箋や図形、テンプレートで共同編集でき、AIで付箋を要約したり並べ替えたりもできます。ブレストのあと、同じFigmaの中で画面の案を描き始められます。",
            },
            {
              label: "Miro",
              text: "付箋・図・テンプレート・外部連携をそろえたオンラインホワイトボードです。ブレストのほか、計画や振り返りなど多くの共同作業を1つのボードで行えます。Starter以上のプランでは、ログインしていないビジターもボードを編集できます。",
            },
            {
              label: "Canva ホワイトボード",
              text: "Canvaの中で使えるオンラインホワイトボードです。付箋・リアクション・タイマーがあり、複数人でリアルタイムに編集できます。出た案を、Canvaで作る資料やスライドに使えます。",
            },
            {
              label: "Excalidraw",
              text: "手描き風の図を描けるオンラインホワイトボードです。同じ画面を一緒に描ける共同編集と、エンドツーエンド暗号化の機能があります。ソースコードは公開されています。",
            },
            {
              label: "Idea Boost",
              text: "ハッカソン・ビジコン・チーム制作の最初に、使われるアイデアを探すWebアプリです。身近な困りごとを出し、「どうしたら〜できる？」の問いに変え、案を広げて、ほかの人の票を見ずに選びます。デザインスプリントの考え方を取り入れ、各ステップのガイドとタイマーで進め方を案内します。",
            },
          ],
        },
      ],
    },
    {
      id: "scenes",
      heading: "場面ごとの選び方",
      blocks: [
        {
          kind: "table",
          caption: "場面ごとに向くツール",
          head: ["場面", "向くツール", "理由"],
          rows: [
            [
              "ハッカソン・ビジコンの開始直後に、何を作るかを決める",
              "Idea Boost",
              "進め方を考えなくても、画面の案内に沿って課題から一案まで進められる",
            ],
            [
              "決めた案から、アプリの画面を描き始める",
              "FigJam",
              "同じFigmaの中で、ホワイトボードから画面のデザインへつなげられる",
            ],
            [
              "社内のワークショップや振り返りを、型を作って進める",
              "Miro",
              "テンプレートと外部連携が多く、進行役が場を自由に設計できる",
            ],
            [
              "ブレストの結果を、すぐ発表資料にする",
              "Canva ホワイトボード",
              "ホワイトボードの内容を、そのままCanvaの資料づくりに使える",
            ],
            [
              "仕組みや流れの図を、手早く一緒に描く",
              "Excalidraw",
              "手描き風の図をすぐ描けて、同じ画面を一緒に描ける",
            ],
          ],
        },
      ],
    },
    {
      id: "idea-boost-fit",
      heading: "Idea Boostが向く場面・向かない場面",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boostは、何でも描けるホワイトボードを目指していません。チームのアイデアを決めるまでの進め方を絞り、画面で案内することに集中しています。",
        },
        { kind: "paragraph", text: "向く場面：" },
        {
          kind: "list",
          items: [
            "進行役がいない、またはアイデア出しに慣れていないチームで、一案を決めたい",
            "ハッカソン・ビジコン・チーム制作の最初に、何を作るかを決めたい",
            "声の大きい人やほかの人の票に引っ張られずに選びたい",
            "Googleアカウントがない人も、ゲストとして名前を入れるだけで参加してほしい",
          ],
        },
        { kind: "paragraph", text: "向かない場面：" },
        {
          kind: "list",
          items: [
            "細かい図・画面の案・資料を描き込みたい（フリーボードで使えるのは、付箋・ペン・簡単な図形など）",
            "進め方を一から組み立てたい（ステップは始める前に足す・外す・並べ替えができるが、種類は用意されたものだけ）",
            "決めた案の試作やユーザーの検証まで行いたい（範囲は一案を決めるまで）",
            "成果をずっと残しておきたい（見返せるのは初回の完了から180日間。コピーするか、テキストかPNG画像で保存して持ち帰る）",
          ],
        },
        {
          kind: "paragraph",
          text: "たとえば、Idea Boostで課題・問い・案を決めてから、FigJamやExcalidrawで画面や仕組みの図を描くと、決めることと描くことを分けて進められます。",
        },
      ],
    },
  ],
  faq: [
    {
      question: "チームでオンラインのブレストをするのに使える無料ツールは？",
      answer: `FigJam、Miro、Canvaのホワイトボード、Excalidraw、Idea Boostは、どれも無料で始められます。FigJamとMiroは、無料プランで編集できるファイルやボードの数に上限があります（${CHECKED_ON}に各社の公式ページで確認）。図を自由に描くならFigJamかMiro、進行役なしで課題から一案まで決めたいなら、手順とタイマーが最初から入っているIdea Boostが向いています。`,
    },
    {
      question: "進行役がいなくても使えるブレストツールはありますか？",
      answer:
        "Idea Boostは、画面のガイドとタイマーで各ステップの進め方を案内するので、進行役がいなくても使えます。ホワイトボード型のツールでは、テンプレートを選んで進め方をチームで決めます。",
    },
    {
      question: "FigJamとMiroはどう違いますか？",
      answer:
        "どちらも付箋や図形で共同編集できるオンラインホワイトボードです。FigJamはFigmaでの画面づくりにつなげやすく、Miroは外部連携やテンプレートが多く、計画や振り返りまで幅広く使えます。",
    },
    {
      question: "料金や機能はいつの情報ですか？",
      answer: `${CHECKED_ON}に各社の公式ページで確かめた内容です。料金やプランは変わることがあるため、使う前に各社の公式ページで確かめてください。`,
    },
  ],
  sources: [
    {
      label: "Figma — プランと料金",
      url: "https://www.figma.com/ja-jp/pricing/",
    },
    {
      label: "Figma — 料金に関するよくある質問",
      url: "https://www.figma.com/ja-jp/pricing-faq/",
    },
    {
      label: "Miro — 料金プラン",
      url: "https://miro.com/ja/pricing/",
    },
    {
      label: "Canva — 料金プラン",
      url: "https://www.canva.com/ja_jp/pricing/",
    },
    {
      label: "Canva — オンラインホワイトボード",
      url: "https://www.canva.com/ja_jp/online-whiteboard/",
    },
    {
      label: "Excalidraw+ — Pricing（英語）",
      url: "https://plus.excalidraw.com/pricing",
    },
    {
      label: "Excalidraw — GitHub（英語）",
      url: "https://github.com/excalidraw/excalidraw",
    },
  ],
  related: [
    "brainstorming",
    "idea-voting",
    "hackathon-idea",
    "kj-method-online",
    "online-whiteboard-comparison",
    "idea-boost-vs-miro-figjam",
  ],
};
