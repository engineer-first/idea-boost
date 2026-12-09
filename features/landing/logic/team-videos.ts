/**
 * 運営チーム（ギリ学生）の YouTube チャンネルの動画と、どの解説に載せるか（2026-12-09 オーナー依頼）。
 * 動画を足すときは TEAM_VIDEOS に1件足し、合う解説の GUIDE_VIDEOS に ID を足す（足し方は docs/operations/guide-videos.md）。
 * 題・説明・公開日時・長さは YouTube の動画ページの値をそのまま写す。説明欄のクレジットや人の名前は写さない。
 * 他人のチャンネルの動画は載せない。
 */

import { TEAM_CHANNELS } from "./team-channels";

export type TeamVideo = {
  /** YouTube の動画 ID（11 文字）。 */
  id: string;
  /** short は縦長の Shorts、video は横長の解説動画。 */
  format: "short" | "video";
  title: string;
  /** 説明欄の冒頭（クレジット・ハッシュタグ・外部リンクの前まで）。 */
  description: string;
  /** 公開日時（ISO 8601、JST）。 */
  uploadDate: string;
  /** 長さ（ISO 8601 の期間）。 */
  duration: string;
};

/** チャンネルの URL。発信先の一覧（TEAM_CHANNELS）の YouTube と同じものを引く。 */
export const TEAM_YOUTUBE_CHANNEL_URL: string =
  TEAM_CHANNELS.find((channel) => channel.name === "YouTube")?.url ?? "";

/** チャンネルの動画。並び順は問わない（一覧ページでは公開日時で並べ直す）。 */
export const TEAM_VIDEOS: readonly TeamVideo[] = [
  {
    id: "favo9UnHD0M",
    format: "short",
    title: "ブレストの案を、マップで整理する",
    description:
      "マインドマップは、ブレインストーミングと組み合わせて使えます。ブレインストーミングでたくさんの案を出したあと、その案をマインドマップに並べると、似た内容を分類したり、案同士の関係を確認したりできます。そこから、新しい発想が生まれることもあります。",
    uploadDate: "2026-12-09T10:21:15+09:00",
    duration: "PT18S",
  },
  {
    id: "1WsFGXkXOS0",
    format: "short",
    title: "一つの枝には、一つの短い言葉",
    description:
      "マインドマップは、ひとつの枝に、ひとつの短い言葉。「メニュー」からコーヒー・ケーキ・軽食・季節限定、「店舗」から勉強スペース・内装・立地のように短いキーワードを足していきます。長い文章で埋めないから、あとで増やせる。コーヒーの横にカップ、集客の横にメガホンのような簡単な絵や記号を添えてもOKです。",
    uploadDate: "2026-12-09T10:19:15+09:00",
    duration: "PT24S",
  },
  {
    id: "ABL7Fj_rdpg",
    format: "short",
    title: "マインドマップは「書けば案が出る」？",
    description:
      "マインドマップを書くだけで、自動的にアイデアが出るわけではありません。見える形にした情報を「連想」「掘り下げ」「組み合わせ」の3つの考え方で広げることが大切です。決まった順番の手順ではなく、発想を広げるときの考え方として使ってみよう。",
    uploadDate: "2026-12-09T10:17:25+09:00",
    duration: "PT25S",
  },
  {
    id: "9BAczbwPfWk",
    format: "short",
    title: "離れた枝をつなぐと、企画になる",
    description:
      "マインドマップは、中心のテーマから関連する言葉を枝にして、つながりを図にする方法。書き出したら、離れた枝同士の関係を探してみよう。「学生」と「勉強スペース」、さらに「手頃な軽食」をつなぐと、勉強の合間に気軽に利用できるカフェの姿が見えてきます。見つけた関係は、元の枝とは別の矢印や線で残しておこう。",
    uploadDate: "2026-12-09T10:15:32+09:00",
    duration: "PT26S",
  },
  {
    id: "D6kesW8tHYc",
    format: "short",
    title: "6-3-5法のやり方を30秒で",
    description:
      "ブレインライティングの代表的な手法「6-3-5法」。基本的な進め方を紹介します。",
    uploadDate: "2026-12-09T10:03:45+09:00",
    duration: "PT27S",
  },
  {
    id: "Zd7yOnTtdlk",
    format: "short",
    title: "書いて終わりじゃない。「読んでから書く」",
    description:
      "ブレインライティングの特徴は、人の案を読んでからアイデアを書き足すこと。受け取ったシートに書かれた案を読み、それを発展させたり、そこから連想した別の案を書いたりします。ブレインストーミングでも付せんに書いてアイデアを出す方法があります。ブレインライティングでは、同じシートを回しながら、人の案を読んで書き足していきます。",
    uploadDate: "2026-12-09T10:01:35+09:00",
    duration: "PT24S",
  },
  {
    id: "l2VPUMv74xk",
    format: "short",
    title: "6人で108枠？ 6-3-5法の計算",
    description:
      "ブレインライティングの6-3-5法では、参加者がそれぞれ1枚のシートを持ち、1回に3つのアイデアを書きます。最初の記入と5回の追記で、1枚のシートには6行。3案×6行＝18枠。それが6人分あるので、18枠×6枚＝108枠になります。",
    uploadDate: "2026-12-09T09:58:38+09:00",
    duration: "PT31S",
  },
  {
    id: "HgBsCSk3p-k",
    format: "short",
    title: "6-3-5法の「5」は5分じゃない!?",
    description:
      "ブレインライティングの6-3-5法。6は参加者、3は一度に書くアイデアの数。では「5」は何を表しているのでしょうか？2024年の文献調査では、名前の「5」はアイデアを発展させる回数を指していたとされています。一方、1回の発想時間は課題に応じて3〜5分です。",
    uploadDate: "2026-12-08T21:11:00+09:00",
    duration: "PT34S",
  },
  {
    id: "Yc__CdOQe3g",
    format: "short",
    title: "アイデアが出ないときは、人の案に「問い」を1つ足してみよう",
    description:
      "ブレインストーミング（ブレスト）では、自分で一からアイデアを考える必要はありません。誰かの案に「どんなときに使うと便利だろう？」と問いを足すだけでも、新しいアイデアにつながることがあります。",
    uploadDate: "2026-12-08T11:09:47+09:00",
    duration: "PT27S",
  },
  {
    id: "UkF57dRsPi4",
    format: "short",
    title: "ブレストはありきたりな案から始めていい！アイデアを広げるコツ",
    description:
      "ブレインストーミング（ブレスト）では、最初から斬新なアイデアを出そうとしなくても大丈夫です。一見ありきたりな案でも、そこから考えを広げていくことで、別のアイデアにつながることがあります。",
    uploadDate: "2026-12-08T10:58:49+09:00",
    duration: "PT25S",
  },
  {
    id: "RglXLY27KiY",
    format: "short",
    title: "みんなで話すほどアイデアは減る？ブレストの意外な落とし穴",
    description:
      "ブレインストーミング（ブレスト）は、みんなで話し合えばアイデアが増えるとは限りません。口頭で順番に話す方法では、誰かが話している間にほかの人は待つことになります。先に一人でアイデアを書き出し、そのあと共有する方法も試してみましょう。",
    uploadDate: "2026-12-08T10:32:29+09:00",
    duration: "PT37S",
  },
  {
    id: "DQ63ZJBtnn4",
    format: "short",
    title: "ブレスト中に「それ無理」は言わない！アイデア出しで大切なこと",
    description:
      "ブレインストーミング（ブレスト）では、アイデアを出している段階で批判や評価をしないことが大切です。実現できるかどうかを判断するのは、アイデアを出し終わってから。まずは自由に案を出してみましょう。",
    uploadDate: "2026-12-08T10:27:28+09:00",
    duration: "PT25S",
  },
  {
    id: "ScB5rZzV-ts",
    format: "short",
    title: "折りたたみ傘から7つのアイデア！SCAMPER法を実演",
    description:
      "折りたたみ傘をもっと持ち運びやすくするには？ SCAMPER法の7つの視点を使って、アイデアを広げてみます。置き換える、組み合わせる、応用する、変更する、別の用途に使う、取り除く、並べ替える。ひとつのものから、さまざまな発想が生まれます。",
    uploadDate: "2026-12-07T00:14:33+09:00",
    duration: "PT33S",
  },
  {
    id: "uAjT7vMw0hA",
    format: "short",
    title: "アイデアを出すとき、最初から実現できるか考えない｜SCAMPER法",
    description:
      "アイデアを出す段階で、最初から実現できるかどうかを判断すると、発想が狭くなりやすくなります。まずは思いついた案を書き出して広げる。そのあとで、価値や実現可能性を確かめるのがポイントです。",
    uploadDate: "2026-12-06T23:44:45+09:00",
    duration: "PT24S",
  },
  {
    id: "sUeTq2HhnbI",
    format: "short",
    title: "アイデアは「引く」ことでも生まれる｜SCAMPER法",
    description:
      "何かを良くしようとするとき、つい機能や装飾を足していませんか？SCAMPER法のEは「取り除く」という視点。不要なものを減らすことも、使いやすさにつながるアイデアになります。",
    uploadDate: "2026-12-06T23:25:16+09:00",
    duration: "PT24S",
  },
  {
    id: "y95C8FND5EQ",
    format: "short",
    title: "SCAMPER法とは？アイデアを広げる7つの視点",
    description:
      "SCAMPER法は、今あるものに7つの視点から問いかけて、アイデアを広げる発想法です。ゼロから考えるのではなく、今あるものを出発点にするのがポイント。7つの視点をすべて使う必要はありません。",
    uploadDate: "2026-12-06T23:19:31+09:00",
    duration: "PT27S",
  },
  {
    id: "lE7YnEn1qNQ",
    format: "short",
    title: "P&Gの石けん開発に学ぶ、問いの見直し方",
    description:
      "P&Gの石けん開発事例では、チームが問題の捉え方を見直し、新しい商品アイデアにつなげました。問いを見直すことが、解決策を考えるきっかけになる事例です。",
    uploadDate: "2026-12-05T20:09:46+09:00",
    duration: "PT25S",
  },
  {
    id: "YLOFaCzA1aA",
    format: "short",
    title: "HMWの問いに解決策を入れてはいけない理由",
    description:
      "HMWで問いを作るときは、最初から解決策を決めないことが大切です。問いに具体的な手段を入れてしまうと、ほかの解決方法を見落としてしまうかもしれません。",
    uploadDate: "2026-12-05T20:06:48+09:00",
    duration: "PT22S",
  },
  {
    id: "D-nHzYaKJ3g",
    format: "short",
    title: "課題を問いに変えると、アイデアが広がる",
    description:
      "課題をそのまま考えるのではなく、「どうすれば〜できるだろう？」という問いに変えると、解決策の方向を広げられます。ひとつの課題から、さまざまなアイデアを考えるための方法です。",
    uploadDate: "2026-12-05T20:02:36+09:00",
    duration: "PT23S",
  },
  {
    id: "pH8clgBo98Q",
    format: "short",
    title: "HMWとは？アイデアを広げる問いの立て方",
    description:
      "HMW（How Might We?）は、「どうすれば〜できるだろう？」という問いの立て方です。How・Might・Weの3つの言葉には、アイデアを考えるためのヒントが込められています。",
    uploadDate: "2026-12-05T19:58:38+09:00",
    duration: "PT22S",
  },
  {
    id: "ZWnk0uqAs2E",
    format: "short",
    title: "デザイン思考とデザインスプリントの違いは？",
    description:
      "デザイン思考とデザインスプリントは、どう違うのでしょうか？デザイン思考は課題を理解して解決策を考えるための「考え方」、デザインスプリントはアイデアを短期間で形にして検証する「進め方」です。",
    uploadDate: "2026-12-05T19:47:10+09:00",
    duration: "PT20S",
  },
  {
    id: "2m1bTxVrMBo",
    format: "short",
    title: "5日間で完成品は作らない？試作品を作る理由",
    description:
      "デザインスプリントで作るのは、完成品ではなく「試作品」です。実際に使う人に試してもらい、反応を確かめることで、本格的に開発する価値があるかを判断する材料を得られます。",
    uploadDate: "2026-12-05T19:46:24+09:00",
    duration: "PT23S",
  },
  {
    id: "-QTjdIsk0es",
    format: "short",
    title: "デザインスプリントの5日間、何をする？",
    description:
      "デザインスプリントでは、月曜日から金曜日までの5日間でアイデアを検証します。課題を整理し、解決策を考え、アイデアを選び、試作品を作り、実際に使う人に試してもらいます。",
    uploadDate: "2026-12-04T11:58:57+09:00",
    duration: "PT21S",
  },
  {
    id: "8i1-kL171Jg",
    format: "short",
    title: "デザインスプリントとは？作る前にアイデアを試す方法",
    description:
      "デザインスプリントは、アイデアを短期間で試作品にし、実際に使う人の反応を確かめるための手法です。完成品を作る前に、小さく試して判断材料を得ることがポイントです。",
    uploadDate: "2026-12-04T11:48:25+09:00",
    duration: "PT21S",
  },
  {
    id: "r3zAfr1O8VQ",
    format: "video",
    title:
      "頭の中の考えを1枚で整理｜マインドマップの基本構造と5ステップの書き方",
    description:
      "考えが頭の中で散らばるとき、何から手を付ければいいか分からなくなることはありませんか？この動画では、中心にテーマを置いて関連する言葉や情報を枝分かれさせる「マインドマップ」について、カフェの企画を例に、意味・発想が生まれる3つの考え方（連想・掘り下げ・組み合わせ）・白紙からの書き方・ほかの発想法との違いまで解説します。",
    uploadDate: "2026-12-09T10:11:59+09:00",
    duration: "PT8M6S",
  },
  {
    id: "XxKP4kFnKQE",
    format: "video",
    title:
      "ブレインライティング（ブレライ）とは？ブレストとの違い・6-3-5法のやり方を解説",
    description:
      "会議でアイデアを出そうとしても、発言する人が偏ったり、ほかの人の意見に引っ張られたりすることはありませんか？そんなときに役立つのが、紙やシートにアイデアを書き出して共有する「ブレインライティング」です。",
    uploadDate: "2026-12-09T09:54:35+09:00",
    duration: "PT10M34S",
  },
  {
    id: "qrJYo4d7SLQ",
    format: "video",
    title:
      "ブレインストーミング（ブレスト）とは？4つの原則・進め方・アイデアを広げるコツ",
    description:
      "ブレインストーミング（ブレスト）は、自由な発想でできるだけ多くのアイデアを出すための方法です。しかし、ただ思いついたことを出し合うだけでは、うまくアイデアが広がらないこともあります。この動画では、ブレインストーミングの意味や生まれた経緯から、4つの原則、具体的な進め方まで解説します。",
    uploadDate: "2026-12-08T10:01:54+09:00",
    duration: "PT10M52S",
  },
  {
    id: "0dwQNqTb8HY",
    format: "video",
    title: "SCAMPER法とは？7つの視点でアイデアを広げる方法を解説",
    description:
      "アイデアが思いつかないとき、今あるものを別の角度から見直す「SCAMPER法」。代用・組み合わせ・応用・変更・別の用途・取り除く・並べ替えるという7つの視点から、アイデアを広げる方法を解説します。",
    uploadDate: "2026-12-06T21:26:59+09:00",
    duration: "PT12M49S",
  },
  {
    id: "rlwY8vwSvxY",
    format: "video",
    title: "HMWとは？意味・使い方・企業事例から学ぶアイデアの広げ方",
    description:
      "HMW（How Might We?）は、「どうすれば〜できるだろう？」という問いを使って、課題の捉え方を見直し、アイデアを広げるための手法です。この動画では、HMWの意味や問いの作り方、企業での活用事例、よくある失敗例を紹介します。実際に問いを作る6つのステップや、デザインスプリントでの活用方法も解説します。",
    uploadDate: "2026-12-05T20:53:17+09:00",
    duration: "PT14M21S",
  },
  {
    id: "MT2904cwAj0",
    format: "video",
    title:
      "Googleでも実際に使われていた「デザインスプリント」とは？5日間でアイデアを検証する方法",
    description:
      "デザインスプリントは、アイデアを短期間で試作品にして、実際に使う人の反応を確かめるための手法です。この動画では、初めて聞く方にも分かるように、デザインスプリントの基本から5日間の進め方まで解説します。",
    uploadDate: "2026-12-04T11:24:52+09:00",
    duration: "PT17M37S",
  },
];

/**
 * 解説の slug ごとに載せる動画の ID。横長の解説動画を先に、Shorts を後に、関係の強い順に並べる。
 * 題がぴったりでなくても中身が関係する動画は載せ、まったく関係ない動画は載せない。
 * 英語版（/en/guides）も同じ slug の対応で載せる（2026-12-09 オーナー依頼）。動画は日本語なので、英語のページでは言語を添える。
 */
export const GUIDE_VIDEOS: Readonly<Record<string, readonly string[]>> = {
  "hackathon-idea": [
    "rlwY8vwSvxY",
    "MT2904cwAj0",
    "pH8clgBo98Q",
    "RglXLY27KiY",
  ],
  "how-might-we": [
    "rlwY8vwSvxY",
    "pH8clgBo98Q",
    "D-nHzYaKJ3g",
    "YLOFaCzA1aA",
    "lE7YnEn1qNQ",
  ],
  "design-sprint": [
    "MT2904cwAj0",
    "8i1-kL171Jg",
    "-QTjdIsk0es",
    "2m1bTxVrMBo",
    "ZWnk0uqAs2E",
  ],
  brainstorming: [
    "qrJYo4d7SLQ",
    "XxKP4kFnKQE",
    "RglXLY27KiY",
    "Yc__CdOQe3g",
    "UkF57dRsPi4",
    "Zd7yOnTtdlk",
  ],
  "idea-voting": ["qrJYo4d7SLQ", "uAjT7vMw0hA", "-QTjdIsk0es"],
  "online-brainstorming-tools": ["XxKP4kFnKQE", "RglXLY27KiY"],
  "hackathon-theme-examples": ["D-nHzYaKJ3g", "pH8clgBo98Q"],
  "idea-theme-examples": ["D-nHzYaKJ3g", "pH8clgBo98Q", "ScB5rZzV-ts"],
  "online-icebreaker": ["UkF57dRsPi4", "DQ63ZJBtnn4"],
  "how-might-we-examples": [
    "rlwY8vwSvxY",
    "YLOFaCzA1aA",
    "D-nHzYaKJ3g",
    "lE7YnEn1qNQ",
  ],
  "brainstorming-rules": [
    "qrJYo4d7SLQ",
    "DQ63ZJBtnn4",
    "UkF57dRsPi4",
    "uAjT7vMw0hA",
  ],
  "lightning-decision-jam": ["pH8clgBo98Q", "D-nHzYaKJ3g", "YLOFaCzA1aA"],
  "crazy-8s": ["MT2904cwAj0", "-QTjdIsk0es", "DQ63ZJBtnn4"],
  "design-sprint-one-day": ["MT2904cwAj0", "-QTjdIsk0es", "2m1bTxVrMBo"],
  "kj-method-online": ["r3zAfr1O8VQ", "favo9UnHD0M", "1WsFGXkXOS0"],
  "idea-evaluation": ["qrJYo4d7SLQ", "uAjT7vMw0hA", "2m1bTxVrMBo"],
  "online-whiteboard-comparison": ["r3zAfr1O8VQ", "RglXLY27KiY"],
  "brainstorming-alone": [
    "0dwQNqTb8HY",
    "r3zAfr1O8VQ",
    "y95C8FND5EQ",
    "ScB5rZzV-ts",
    "sUeTq2HhnbI",
    "ABL7Fj_rdpg",
    "9BAczbwPfWk",
  ],
  "design-sprint-hackathon": ["MT2904cwAj0", "2m1bTxVrMBo", "ZWnk0uqAs2E"],
  "classroom-brainstorming": [
    "XxKP4kFnKQE",
    "D6kesW8tHYc",
    "l2VPUMv74xk",
    "HgBsCSk3p-k",
    "qrJYo4d7SLQ",
  ],
  "design-sprint-ai": ["MT2904cwAj0", "2m1bTxVrMBo", "ZWnk0uqAs2E"],
  "brainstorming-participation": [
    "XxKP4kFnKQE",
    "RglXLY27KiY",
    "Zd7yOnTtdlk",
    "Yc__CdOQe3g",
  ],
  "idea-boost-vs-miro-figjam": ["MT2904cwAj0", "rlwY8vwSvxY", "RglXLY27KiY"],
};

const BY_ID = new Map(TEAM_VIDEOS.map((video) => [video.id, video]));

/** 解説に載せる動画。載せる動画が無い解説は空。 */
export function getGuideVideos(slug: string): readonly TeamVideo[] {
  return (GUIDE_VIDEOS[slug] ?? []).flatMap((id) => BY_ID.get(id) ?? []);
}

/** 解説の一覧に並べる数。残りはチャンネルへのリンクで見てもらう。 */
const INDEX_SHORTS = 8;

/** 解説の一覧（/guides）の「動画で見る」に並べる動画。解説動画はすべて、Shorts は新しいものから。 */
export function getIndexVideos(): {
  videos: readonly TeamVideo[];
  shorts: readonly TeamVideo[];
} {
  const newest = [...TEAM_VIDEOS].sort((a, b) =>
    b.uploadDate.localeCompare(a.uploadDate),
  );
  return {
    videos: newest.filter((video) => video.format === "video"),
    shorts: newest
      .filter((video) => video.format === "short")
      .slice(0, INDEX_SHORTS),
  };
}

/** 構造化データで動画を指す URL（YouTube の動画ページ）。 */
export function videoCanonicalUrl(video: TeamVideo): string {
  return `https://www.youtube.com/watch?v=${video.id}`;
}

/** YouTube で開く URL。Shorts は Shorts の画面で開く。 */
export function videoWatchUrl(video: TeamVideo): string {
  return video.format === "short"
    ? `https://www.youtube.com/shorts/${video.id}`
    : `https://www.youtube.com/watch?v=${video.id}`;
}

/** 構造化データの embedUrl。YouTube の標準の埋め込み URL。 */
export function videoStandardEmbedUrl(video: TeamVideo): string {
  return `https://www.youtube.com/embed/${video.id}`;
}

/** その場で再生するときの埋め込み。Cookie を置かない youtube-nocookie.com を使う。 */
export function videoEmbedUrl(video: TeamVideo): string {
  return `https://www.youtube-nocookie.com/embed/${video.id}`;
}

/** YouTube が出しているサムネイル（480×360。縦長・横長とも、枠に合わせて切り取って見せる）。 */
export function videoThumbnailUrl(video: TeamVideo): string {
  return `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
}

/**
 * 動画を schema.org の VideoObject で表す。値は YouTube の動画ページから写したものだけを使う。
 * 英語のページでも name・description は訳さず YouTube の題・説明のままにし、inLanguage は動画の言語（ja）にする。
 * 訳した題を入れると、検索エンジンが YouTube の動画と同じものだと結び付けにくくなり、英語の動画だと誤って伝えるため。
 */
export function videoObjectNode(
  video: TeamVideo,
  publisherId: string,
): Record<string, unknown> {
  return {
    "@type": "VideoObject",
    "@id": videoCanonicalUrl(video),
    name: video.title,
    description: video.description,
    thumbnailUrl: videoThumbnailUrl(video),
    uploadDate: video.uploadDate,
    duration: video.duration,
    embedUrl: videoStandardEmbedUrl(video),
    url: videoCanonicalUrl(video),
    inLanguage: "ja",
    publisher: { "@id": publisherId },
  };
}
