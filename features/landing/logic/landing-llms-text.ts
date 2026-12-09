import { EN_GUIDES, GUIDES } from "./guide-content";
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
    `> ${ja.description}`,
    `${ja.background.description}${ja.background.scope}`,
    ja.disclaimer,
    `**進め方**\n\n${list(ja.steps)}`,
    `**機能**\n\n${list(ja.features.items)}`,
    `**始め方**\n\n${list(ja.gettingStarted.steps)}`,
    `**よくある質問**\n\n${ja.faq.items
      .map((item) => `- ${item.question} ${item.answer}`)
      .join("\n")}`,
    `**English**\n\n${en.description}\n\n${list(en.features.items, ": ")}`,
    [
      "## リンク",
      "",
      `- [Idea Boost（日本語）](${landingUrl("ja")}): 紹介ページ。ここから無料で始められる`,
      `- [Idea Boost (English)](${landingUrl("en")}): 英語の紹介ページ`,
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
