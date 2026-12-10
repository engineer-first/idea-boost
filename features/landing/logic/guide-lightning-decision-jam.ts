import type { Guide } from "./guide-types";

export const lightningDecisionJamGuide: Guide = {
  slug: "lightning-decision-jam",
  title: "Lightning Decision Jam（LDJ）のやり方 | Idea Boost",
  heading:
    "Lightning Decision Jam（LDJ）のやり方：課題出しからやることを決めるまでの9ステップと時間配分",
  description:
    "Lightning Decision Jam（LDJ）のやり方を解説。課題を書く・発表する・投票する・問いに直す・解決策を出す・投票する・効果と手間で選ぶ・タスクにする、の9ステップの時間配分とオンラインでの進め方。",
  summary:
    "Lightning Decision Jam（LDJ）は、ドイツのデザイン会社AJ&Smartが作った、チームの困りごとから「次にやること」までを約1時間で決めるワークショップです。①課題を黙って書く（7分）、②1人ずつ発表（1人4分）、③投票で課題を選ぶ（6分）、④課題を問いに書き直す（6分）、⑤解決策を黙って書く（7分）、⑥解決策に投票（10分）、⑦票の少ない案を外す（30秒）、⑧効果と手間で選ぶ（10分）、⑨タスクにする（5分）、の順に進めます。話し合いを減らし、書く・投票するで決めるのが特徴です。",
  keywords: [
    "Lightning Decision Jam",
    "LDJ やり方",
    "ライトニング・ディシジョン・ジャム",
  ],
  datePublished: "2026-12-03",
  dateModified: "2026-12-10",
  howTo: { sectionId: "steps", totalTime: "PT1H10M" },
  sections: [
    {
      id: "what",
      heading: "Lightning Decision Jam（LDJ）とは",
      blocks: [
        {
          kind: "paragraph",
          text: "Lightning Decision Jam（ライトニング・ディシジョン・ジャム、LDJ）は、デザインスプリントの運営で知られるドイツ・ベルリンのAJ&Smartが作った、短い意思決定のワークショップです。共同創業者のMichael Smartは、Miroのブログで、話し合いに時間を使うかわりに、書く・投票するで課題と解決策を決めていく手順として紹介しています。",
        },
        {
          kind: "paragraph",
          text: "チームの定例や振り返りで「問題は分かっているのに、何をするか決まらない」ときに向いています。全員が同時に黙って書くので、声の大きい人の意見に寄りにくく、1回の会議で「次にやること」まで決まります。",
        },
        {
          kind: "table",
          caption: "LDJが向く場面と向かない場面",
          head: ["向く場面", "向かない場面"],
          rows: [
            [
              "チームの困りごとが多く、どれから手をつけるか決まらない",
              "利用者への調査がまだで、何が問題かが分からない",
            ],
            [
              "振り返りで「次にやること」を決めたい",
              "新しいサービスの案を幅広く出したい（ブレストのほうが向く）",
            ],
            [
              "話し合いが長引き、毎回結論が出ない",
              "決める権限を持つ人が参加できない",
            ],
          ],
        },
      ],
    },
    {
      id: "prepare",
      heading: "用意するもの",
      blocks: [
        {
          kind: "list",
          items: [
            "参加者：3〜8人程度と、時間を計って進める進行役1人（進行役も参加してよい）",
            "付箋：課題用と解決策用で色を分ける",
            "投票用のシール（ドット）：課題の投票用に1人2つ、解決策の投票用に1人6つ",
            "タイマー",
            "壁かホワイトボード（オンラインなら付箋を共有できるツール）",
          ],
        },
      ],
    },
    {
      id: "steps",
      heading: "LDJの9ステップと時間配分",
      blocks: [
        {
          kind: "paragraph",
          text: "時間はAJ&Smartの手順の目安です。4人なら合計で約70分になります。",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "課題を書く（7分）：話さずに、仕事やプロジェクトでうまくいっていないこと・困っていることを、付箋1枚に1つずつ書く。",
            "課題を発表する（1人4分）：1人ずつ自分の付箋を貼りながら読み上げる。ほかの人は口をはさまない。",
            "解決する課題を選ぶ（6分）：1人2票で、解決したい課題に投票する。自分の付箋に入れても、2票とも同じ課題に入れてもよい。",
            "課題を問いに書き直す（6分）：票の多かった課題から順に、進行役が「どうしたら〜できる？」の形に書き直す。",
            "解決策を書く（7分）：話さずに、問いに答える解決策を付箋に書く。質より量で出す。",
            "解決策に投票する（10分）：1人6票で、良いと思う解決策に投票する。",
            "解決策を絞る（30秒）：票が2つ未満の解決策は外す。",
            "効果と手間で選ぶ（10分）：残った解決策を、縦軸を効果、横軸を手間にした図に置き、効果が大きく手間の小さいものから実行する案を選ぶ。",
            "タスクにする（5分）：選んだ案を、誰が・いつまでに・何をするかの具体的なタスクにする。",
          ],
        },
      ],
    },
    {
      id: "hmw",
      heading: "ステップ4：課題を「どうしたら〜できる？」に直す例",
      blocks: [
        {
          kind: "paragraph",
          text: "AJ&Smartの手順では、選んだ課題を解決策を出しやすい決まった形（standardized challenges）に書き直します。日本語では、HMW（How Might We）の「どうしたら〜できる？」の形にすると書きやすくなります。",
        },
        {
          kind: "table",
          caption: "LDJの課題を問いに直す例",
          head: ["課題の付箋", "書き直した問い"],
          rows: [
            [
              "会議で毎回結論が出ない",
              "どうしたら定例の30分で、決めることを決め切れる？",
            ],
            [
              "仕様の変更が開発に伝わるのが遅い",
              "どうしたら仕様の変更を、その日のうちに担当者へ伝えられる？",
            ],
            [
              "新人が何を聞けばよいか分からず止まっている",
              "どうしたら新人が、困ったときにすぐ聞ける？",
            ],
          ],
        },
      ],
    },
    {
      id: "matrix",
      heading: "ステップ8：効果と手間の図の使い方",
      blocks: [
        {
          kind: "table",
          caption: "効果と手間の4つの区分",
          head: ["区分", "扱い方"],
          rows: [
            ["効果が大きく、手間が小さい", "すぐやる。LDJで選ぶのは主にここ"],
            [
              "効果が大きく、手間が大きい",
              "計画を立ててやる。分けられないか考える",
            ],
            ["効果が小さく、手間が小さい", "余裕があればやる"],
            ["効果が小さく、手間が大きい", "やらない"],
          ],
        },
        {
          kind: "paragraph",
          text: "LDJは長い話し合いを避ける進め方なので、置く位置で意見が割れたときの決め方（たとえば決める権限のある人が決める）を、始める前に決めておくと進みます。",
        },
      ],
    },
    {
      id: "online",
      heading: "オンラインでLDJをするときのコツ",
      blocks: [
        {
          kind: "list",
          items: [
            "ビデオ会議と、付箋・投票ができるツールを使う。付箋の色を課題用と解決策用で分けておく。",
            "書く時間は全員カメラをオンのまま黙って書き、話すのは発表の時間だけにする。",
            "投票は、ほかの人の票が見えない状態で入れる。先に入った票に引っぱられにくくなる。",
            "タイマーを全員の画面に出す。オンラインは時間が延びやすいので、進行役が区切る。",
            "最後のタスクは、会議の後に見る場所（チームのタスク管理ツールなど）に書き写す。",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "Lightning Decision Jam（LDJ）のやり方は？",
      answer:
        "課題を黙って書く → 発表する → 投票で課題を選ぶ → 課題を問いに書き直す → 解決策を黙って書く → 解決策に投票する → 票の少ない案を外す → 効果と手間で選ぶ → タスクにする、の9ステップを約1時間で進めます。話し合いを減らし、書くことと投票で決めるのが特徴です。",
    },
    {
      question: "Lightning Decision Jamは誰が作った方法ですか？",
      answer:
        "ドイツ・ベルリンのデザイン会社AJ&Smartが作りました。共同創業者のMichael SmartがMiroのブログで、手順と時間配分を紹介しています。",
    },
    {
      question: "LDJは何分かかりますか？",
      answer:
        "AJ&Smartの手順の時間を足すと、発表を除いて約50分、発表は1人4分です。4人なら約70分になります。人数が多いときは、発表を1人2分に縮めるなどして調整します。",
    },
    {
      question: "LDJとブレインストーミングの違いは何ですか？",
      answer:
        "ブレインストーミングは案を広く出すことが中心です。LDJは課題を選ぶ・問いに直す・解決策を出す・選ぶ・タスクにするまでを1回の会議で行い、「次にやること」を決めるところまで進めます。",
    },
    {
      question: "LDJの投票は何票ずつですか？",
      answer:
        "AJ&Smartの手順では、課題の投票は1人2票、解決策の投票は1人6票です。解決策は、票が2つ未満のものを外してから効果と手間で選びます。",
    },
  ],
  sources: [
    {
      label:
        "Miro Blog — Running a remote Lightning Decision Jam（Michael Smart, AJ&Smart・英語）",
      url: "https://miro.com/blog/lightning-decision-jam-remote-teams/",
    },
    {
      label:
        "Nielsen Norman Group — Using Prioritization Matrices to Inform UX Decisions（英語）",
      url: "https://www.nngroup.com/articles/prioritization-matrices/",
    },
    {
      label:
        "Nielsen Norman Group — Using “How Might We” Questions to Ideate on the Right Problems（英語）",
      url: "https://www.nngroup.com/articles/how-might-we-questions/",
    },
  ],
  related: [
    "how-might-we-examples",
    "idea-voting",
    "how-might-we",
    "brainstorming-rules",
    "design-sprint",
    "idea-evaluation",
  ],
};
