import type { Guide } from "./guide-types";

/** 他社の料金・機能を各社の公式ページで確かめた日。表と本文はこの日の内容。 */
const CHECKED_ON = "2026年12月3日";

/** Miro の Education プランの受付の状態を確かめ直した日。 */
const MIRO_EDUCATION_CHECKED_ON = "2026年12月28日";

export const onlineWhiteboardComparisonGuide: Guide = {
  slug: "online-whiteboard-comparison",
  title: "MiroとFigJamの違いは？ホワイトボード6つ比較 | Idea Boost",
  heading:
    "MiroとFigJamの違いと、アイデア出しのオンラインホワイトボード比較：Miro・FigJam・Canva・Mural・Lucidspark・Idea Boost",
  description:
    "MiroとFigJamの違いを、アイデア出しのワークショップに要る機能（投票・タイマー・人の案を見せない書き方・ログインなしの参加）で比較。Canva・Mural・Lucidspark・Idea Boostも並べ、向き不向きをまとめました。",
  summary: `MiroとFigJamは、どちらも付箋で共同編集できるオンラインホワイトボードですが、Miroは計画や振り返りまで1つのボードで続ける幅の広さ、FigJamはFigmaでの画面づくりへのつなぎやすさが強みです。アイデア出しのワークショップで差が出るのは、投票・タイマー・ほかの人の案を見せずに書くモード・アカウントなしの参加が、どのプランで使えるかです。たとえばMiroの投票・タイマー・非公開モードは有料のStarter以上、Muralはこれらを無料プランでも使え、FigJamのタイマーは全プラン、投票は有料プランです。他社の料金と機能は${CHECKED_ON}に各社の公式ページで確かめた内容です。`,
  keywords: [
    "Miro FigJam 違い",
    "オンラインホワイトボード 比較 アイデア出し",
    "Mural Lucidspark 比較",
  ],
  datePublished: "2026-12-03",
  dateModified: "2026-12-28",
  sections: [
    {
      id: "miro-vs-figjam",
      heading: "MiroとFigJamの違い",
      blocks: [
        {
          kind: "table",
          caption: "MiroとFigJamの違い",
          head: ["比べる点", "Miro", "FigJam"],
          rows: [
            [
              "得意なこと",
              "ブレストから計画・振り返り・図まで、1つのボードで幅広く続ける",
              "ブレストのあと、同じFigmaの中で画面やUIの案を描き始める",
            ],
            [
              "無料で使える範囲",
              "編集できるボードは3つまで",
              "無料のスタータープランがある（使える範囲は公式ページで確認）",
            ],
            [
              "有料の最安（1人あたり）",
              "Starter：月1,160円（年払い）",
              "プロフェッショナルのコラボシート：月450円（年払いの表示）",
            ],
            [
              "投票・タイマー",
              "投票・タイマー・非公開モードはStarter以上",
              "タイマーは全プラン、投票（投票セッション）は有料プラン",
            ],
            [
              "アカウントなしの参加",
              "Starter以上で、ビジターがアカウントなしでボードを編集できる。無料は閲覧のみ",
              "有料プランと教育プランで、24時間の「オープンセッション」を開くとアカウントなしで編集できる",
            ],
            [
              "学生・教員",
              `無料のEducationプランは、新しい申し込みを受け付けていない（${MIRO_EDUCATION_CHECKED_ON}に確認）`,
              "認証された学生・教員は無料で使える",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "ブレストの次に画面のデザインに進むチームや、すでにFigmaを使っているチームはFigJam、ブレストのあとも計画やロードマップ、振り返りを同じボードで続けたいチームはMiroが合いやすい、というのが大きな違いです。",
        },
      ],
    },
    {
      id: "comparison",
      heading: "アイデア出しに使う6つのツールの比較表",
      blocks: [
        {
          kind: "paragraph",
          text: `他社の内容は${CHECKED_ON}に各社の公式ページ（料金ページとヘルプ）で確かめたものです。料金は日本向けのページの表示で、MuralだけはドルのみのためUSドルで書いています。税の扱いや月払い・年払いの条件、最新の内容は各社の公式ページで確かめてください。`,
        },
        {
          kind: "table",
          caption: "無料の範囲と有料の最安",
          head: ["ツール", "無料で使える範囲", "有料の最安（1人あたり）"],
          rows: [
            [
              "Miro",
              "編集できるボード3つ。メンバーは無制限",
              "月1,160円（Starter・年払い）",
            ],
            [
              "FigJam",
              "スタータープランあり",
              "月450円（プロフェッショナルのコラボシート・年払いの表示）",
            ],
            [
              "Canva ホワイトボード",
              "ホワイトボードは無料で使える",
              "月1,180円（Canva Pro）",
            ],
            [
              "Mural",
              "同時に編集できるmuralは3つ。メンバーは無制限",
              "月9.99ドル（年払い）・月12ドル（月払い）",
            ],
            [
              "Lucidspark",
              "編集できるボード3つ",
              "月1,300円（Individual・年払い・税別）",
            ],
            ["Idea Boost", "現在は無料", "現在は有料プランなし"],
          ],
        },
        {
          kind: "table",
          caption: "ワークショップの進行に要る機能と、使えるプラン",
          head: [
            "ツール",
            "投票",
            "タイマー",
            "人の案を見せずに書く",
            "アカウントなしの参加",
          ],
          rows: [
            [
              "Miro",
              "Starter以上",
              "Starter以上",
              "非公開モード：Starter以上",
              "Starter以上で編集可",
            ],
            [
              "FigJam",
              "有料プラン",
              "全プラン",
              "公式ページで確認できず",
              "オープンセッション（有料・教育、24時間）",
            ],
            [
              "Canva ホワイトボード",
              "票を数える投票機能の説明なし（付箋へのリアクションで意見を示せる）",
              "音楽付きのタイマー",
              "公式ページで確認できず",
              "公式ページで確認できず",
            ],
            [
              "Mural",
              "匿名の投票：全プラン",
              "全プラン",
              "非公開モード：全プラン",
              "無料は閲覧のみ、Team+以上で編集可",
            ],
            [
              "Lucidspark",
              "Team以上",
              "Team以上",
              "公式ページで確認できず",
              "ゲストの共同編集：Team以上",
            ],
            [
              "Idea Boost",
              "標準（ほかの人の票を見ずに入れる）",
              "標準（ステップごと）",
              "標準（共有するまで自分にだけ見える）",
              "Googleアカウントなしでも名前だけで参加",
            ],
          ],
        },
      ],
    },
    {
      id: "tools",
      heading: "ツールごとの向き・不向き",
      blocks: [
        {
          kind: "table",
          caption: "6つのツールの向き・不向き",
          head: ["ツール", "向く", "向かない"],
          rows: [
            [
              "Miro",
              "ブレストから計画・振り返りまで1つのボードで続ける。テンプレートや外部連携を使いたい",
              "無料のまま投票やタイマーを使いたい",
            ],
            [
              "FigJam",
              "Figmaで画面を作るチーム。学生・教員として無料で使いたい",
              "無料のまま投票したい。Figmaを使わない人が多い",
            ],
            [
              "Canva ホワイトボード",
              "出た案をそのまま発表資料やスライドにまとめたい",
              "ワークショップの進行を細かく管理したい",
            ],
            [
              "Mural",
              "無料プランでも、タイマー・匿名の投票・非公開モードを使ってワークショップを進行したい",
              "日本語の料金表示で比べたい（料金ページはドル表示）",
            ],
            [
              "Lucidspark",
              "図を描くLucidchartと一緒に使いたい。Teamでの投票・タイマー・呼び寄せを使いたい",
              "無料で投票やタイマーを使いたい",
            ],
            [
              "Idea Boost",
              "進行役なしで、課題→問い→案→投票の順にチームの一案を決めたい",
              "細かい図や画面を描きたい。用意されたステップに収まらない進め方をしたい",
            ],
          ],
        },
      ],
    },
    {
      id: "choose",
      heading: "場面ごとの選び方",
      blocks: [
        {
          kind: "list",
          items: [
            `授業で使う：学生・教員が無料で使えるFigJam、小中高ならCanvaの教育向けも候補。Miroにも無料のEducationプランがあるが、新しい申し込みは受け付けていない（${MIRO_EDUCATION_CHECKED_ON}に確認）。生徒がアカウントを作れない場合は、アカウントなしで参加できる方法があるかを先に確かめる`,
            "社外の人を招いたワークショップ：アカウントなしで編集できるMiro（Starter以上）・Mural（Team+以上）・FigJam（オープンセッション）",
            "無料で、進行の機能（タイマー・投票・非公開モード）まで使いたい：Mural",
            "進行役がいない、慣れていないチームで一案を決めたい：Idea Boost。決めたあとの図や画面はFigJamやMiroで描く",
          ],
        },
      ],
    },
    {
      id: "idea-boost-fit",
      heading: "Idea Boostについて正直に",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boostは、何でも描けるホワイトボードの代わりになるものではありません。困りごとを出し、「どうしたら〜できる？」の問いにし、案を出して、ほかの人の票を見ずに投票する、という用意された順番を画面のガイドとタイマーで進めるWebアプリです。ステップは、始める前に足す・外す・並べ替えることができます。付箋・ペン・簡単な図形を使えるフリーボードもあります。",
        },
        {
          kind: "list",
          items: [
            "足りないこと：細かい図や画面を描く、用意されたステップ（書く・共有・整理・2軸で比べる・投票・決定）に収まらない進め方をする、試作やユーザーの検証まで行う",
            "成果を見返せる期間：初回の完了から180日間。コピーするか、テキストかPNG画像で保存して持ち帰る",
            "組み合わせ方の例：Idea Boostで一案を決め、その案の画面や仕組みの図はFigJamやMiroで描く",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "MiroとFigJamの違いは？",
      answer: `どちらも付箋で共同編集できるオンラインホワイトボードですが、Miroは計画や振り返りまで1つのボードで続ける幅の広さ、FigJamはFigmaでの画面づくりへのつなぎやすさが強みです。アイデア出しでは、投票・タイマー・人の案を見せずに書くモードがどのプランで使えるかに差があります（${CHECKED_ON}に各社の公式ページで確認）。`,
    },
    {
      question: "MiroとFigJamは、どちらがアイデア出しに向いていますか？",
      answer:
        "どちらもアイデア出しに使えます。次に画面のデザインへ進むならFigJam、ブレストのあとも計画や振り返りを同じボードで続けるならMiroが合いやすいです。無料のままでは、Miroは投票・タイマーが使えず、FigJamはタイマーは使えますが投票は有料プランです。",
    },
    {
      question:
        "無料プランで、投票とタイマーを両方使えるホワイトボードはどれですか？",
      answer: `${CHECKED_ON}時点の公式ページでは、Muralがタイマー・匿名の投票・非公開モードなどの進行の機能を全プランに含めています。Idea Boostも、投票とタイマーを無料で使えます。`,
    },
    {
      question: "アカウントを持っていない人も参加できますか？",
      answer:
        "Miroは有料のStarter以上でビジターが編集でき、Muralは有料のTeam+以上でビジターが編集できます（無料は閲覧のみ）。FigJamは有料・教育プランで24時間のオープンセッションを開くと、アカウントなしで編集できます。Idea Boostは、Googleアカウントがない人も名前を入れるだけで参加できます。",
    },
    {
      question: "料金や機能はいつの情報ですか？",
      answer: `${CHECKED_ON}に各社の公式ページで確かめた内容です。料金やプランは変わることがあるため、使う前に各社の公式ページで確かめてください。`,
    },
  ],
  sources: [
    { label: "Miro — 料金プラン", url: "https://miro.com/ja/pricing/" },
    {
      label: "Miro Help Center — Education plan（英語）",
      url: "https://help.miro.com/hc/en-us/articles/360017730473-Education-plan",
    },
    {
      label: "Miro — Educationプランの申し込みページ（英語）",
      url: "https://miro.com/contact/education/",
    },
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
      label: "Figma Learn — Invite visitors to an open session（英語）",
      url: "https://help.figma.com/hc/en-us/articles/4410786053911",
    },
    {
      label: "Figma — 教育向け（英語）",
      url: "https://www.figma.com/education/",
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
      label: "Canva — 教育機関向け（英語）",
      url: "https://www.canva.com/education/",
    },
    { label: "Mural — Pricing（英語）", url: "https://www.mural.co/pricing" },
    {
      label: "Lucidspark — Pricing（英語）",
      url: "https://lucid.app/pricing/lucidspark",
    },
    {
      label: "Lucid Help — Sign up for a free Educational account（英語）",
      url: "https://help.lucid.co/hc/en-us/articles/360049831771-Sign-up-for-a-free-Educational-account",
    },
  ],
  related: [
    "online-brainstorming-tools",
    "brainstorming-rules",
    "idea-voting",
    "kj-method-online",
    "crazy-8s",
    "idea-boost-vs-miro-figjam",
  ],
};
