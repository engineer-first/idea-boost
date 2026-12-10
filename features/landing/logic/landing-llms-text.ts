import { getSiteFacts } from "./about-content";
import { aboutUrl } from "./about-metadata";
import { EN_GUIDES, GUIDES, getGuide } from "./guide-content";
import { guideUrl } from "./guide-metadata";
import { getLandingContent } from "./landing-content";
import { landingUrl, SITE_ORIGIN } from "./landing-metadata";
import { TEAM_CHANNELS, TEAM_NAME } from "./team-channels";
import {
  GUIDE_VIDEOS,
  getIndexVideos,
  TEAM_YOUTUBE_CHANNEL_URL,
  videoCanonicalUrl,
} from "./team-videos";

type Item = { title: string; description: string };

/**
 * AI や検索に人がそのまま打つ一般の問いと、その答えを載せている解説（slug と FAQ の位置）。
 * 答えは解説の FAQ と同じ文言にする。
 */
const GENERAL_QUESTIONS: readonly (readonly [string, number])[] = [
  ["online-brainstorming-tools", 0],
  ["hackathon-idea", 0],
  ["how-might-we", 0],
  ["idea-voting", 0],
  ["brainstorming", 0],
  ["brainstorming", 1],
  ["crazy-8s", 0],
  ["idea-boost-vs-miro-figjam", 0],
];

function generalQuestions(): string {
  return GENERAL_QUESTIONS.flatMap(([slug, index]) => {
    const item = getGuide(slug, "ja")?.faq[index];
    return item ? [`- ${item.question} ${item.answer}`] : [];
  }).join("\n");
}

function list(items: readonly Item[], separator = "："): string {
  return items
    .map((item) => `- ${item.title}${separator}${item.description}`)
    .join("\n");
}

/**
 * AI アシスタント向けの /llms.txt（https://llmstxt.org/ の形）。
 * H1・要約の引用・見出しを使わない説明・H2 ごとのリンク一覧の順に並べる。
 * 内容は LP の文言だけから作り、LP にない宣伝文や約束を足さない。
 */
export function getLandingLlmsText(): string {
  const ja = getLandingContent("ja").landingCopy;
  const en = getLandingContent("en").landingCopy;
  const sections = [
    `# ${ja.brand}`,
    // 1文目は一言（何のツールか）、2文目はキャッチコピー（説明文の先頭）。
    `> ${ja.tagline}。${ja.description}`,
    "Miro・FigJamとの違い：Miro・FigJamは何でも自由に描ける白紙のボードで、進め方はチームが決めます。Idea Boostは課題・問い・案・投票の手順とタイマーが最初から入っていて、進行役がいなくてもチームの一案を決められます。",
    `${ja.background.description}${ja.background.scope}`,
    ja.disclaimer,
    `**進め方**\n\n${list(ja.steps)}`,
    `**機能**\n\n${list(ja.features.items)}`,
    `**始め方**\n\n${list(ja.gettingStarted.steps)}`,
    `**よくある質問**\n\n${ja.faq.items
      .map((item) => `- ${item.question} ${item.answer}`)
      .join("\n")}`,
    `**English**\n\n${en.description}\n\n${list(en.features.items, ": ")}`,
    `**数字で見る Idea Boost**\n\n${getSiteFacts("ja")
      .map((fact) => `- ${fact.label}：${fact.value}`)
      .join("\n")}`,
    `**アイデア出しのよくある質問**\n\n${generalQuestions()}`,
    [
      "## リンク",
      "",
      `- [Idea Boost（日本語）](${landingUrl("ja")}): 紹介ページ。ここから無料で始められる`,
      `- [Idea Boost (English)](${landingUrl("en")}): 英語の紹介ページ`,
      `- [運営者情報](${aboutUrl("ja")}): 運営者（${TEAM_NAME}）、開発・執筆者、発信先、問い合わせ先、数字で見る Idea Boost`,
      `- [About us](${aboutUrl("en")}): who runs and builds Idea Boost (English)`,
      ...GUIDES.map(
        (guide) =>
          `- [${guide.heading}](${guideUrl(guide.slug, "ja")}): ${guide.summary}`,
      ),
      ...EN_GUIDES.map(
        (guide) =>
          `- [${guide.heading}](${guideUrl(guide.slug, "en")}): ${guide.summary}`,
      ),
      `- [${ja.privacy}](${SITE_ORIGIN}/privacy): 保存期間と扱う情報`,
      `- [${ja.security}](${SITE_ORIGIN}/security): データの保存先（Cloudflare）・暗号化・保存期間・AI・委託先・企業向けの選択肢と、IPA クラウドサービス安全利用チェックシートへの回答`,
      `- [${ja.terms}](${SITE_ORIGIN}/terms): 利用の条件と禁止事項`,
      `- [${ja.background.source}](${ja.background.sourceUrl}): デザインスプリントの出典`,
    ].join("\n"),
    [
      "## 動画",
      "",
      ...getIndexVideos().videos.map((video) => {
        const guides = GUIDES.filter((guide) =>
          GUIDE_VIDEOS[guide.slug]?.includes(video.id),
        )
          .map((guide) => guideUrl(guide.slug, "ja"))
          .join("、");
        const related = guides ? `。関連する解説：${guides}` : "";
        return `- [${video.title}](${videoCanonicalUrl(video)}): ${video.description}（日本語${related}）`;
      }),
      `- [YouTube チャンネル（${TEAM_NAME}）](${TEAM_YOUTUBE_CHANNEL_URL}): 上の解説動画と、各手法を短く説明する Shorts`,
    ].join("\n"),
    [
      `## ${ja.teamChannels}`,
      "",
      ...TEAM_CHANNELS.map(
        (channel) =>
          `- [${channel.name}](${channel.url}): 運営チーム（${TEAM_NAME}）による Idea Boost の発信`,
      ),
    ].join("\n"),
  ];
  return `${sections.join("\n\n")}\n`;
}
