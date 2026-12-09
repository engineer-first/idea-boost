import type { AppLocale } from "@/lib/i18n/locale";
import { brainstormingGuide } from "./guide-brainstorming";
import { brainstormingGuideEn } from "./guide-brainstorming.en";
import { brainstormingAloneGuide } from "./guide-brainstorming-alone";
import { brainstormingAloneGuideEn } from "./guide-brainstorming-alone.en";
import { brainstormingParticipationGuide } from "./guide-brainstorming-participation";
import { brainstormingParticipationGuideEn } from "./guide-brainstorming-participation.en";
import { brainstormingRulesGuide } from "./guide-brainstorming-rules";
import { brainstormingRulesGuideEn } from "./guide-brainstorming-rules.en";
import { classroomBrainstormingGuide } from "./guide-classroom-brainstorming";
import { classroomBrainstormingGuideEn } from "./guide-classroom-brainstorming.en";
import { crazy8sGuide } from "./guide-crazy-8s";
import { crazy8sGuideEn } from "./guide-crazy-8s.en";
import { designSprintGuide } from "./guide-design-sprint";
import { designSprintGuideEn } from "./guide-design-sprint.en";
import { designSprintAiGuide } from "./guide-design-sprint-ai";
import { designSprintAiGuideEn } from "./guide-design-sprint-ai.en";
import { designSprintHackathonGuide } from "./guide-design-sprint-hackathon";
import { designSprintHackathonGuideEn } from "./guide-design-sprint-hackathon.en";
import { designSprintOneDayGuide } from "./guide-design-sprint-one-day";
import { designSprintOneDayGuideEn } from "./guide-design-sprint-one-day.en";
import { hackathonIdeaGuide } from "./guide-hackathon-idea";
import { hackathonIdeaGuideEn } from "./guide-hackathon-idea.en";
import { hackathonThemeExamplesGuide } from "./guide-hackathon-theme-examples";
import { hackathonThemeExamplesGuideEn } from "./guide-hackathon-theme-examples.en";
import { howMightWeGuide } from "./guide-how-might-we";
import { howMightWeGuideEn } from "./guide-how-might-we.en";
import { howMightWeExamplesGuide } from "./guide-how-might-we-examples";
import { howMightWeExamplesGuideEn } from "./guide-how-might-we-examples.en";
import { ideaBoostVsMiroFigjamGuide } from "./guide-idea-boost-vs-miro-figjam";
import { ideaBoostVsMiroFigjamGuideEn } from "./guide-idea-boost-vs-miro-figjam.en";
import { ideaEvaluationGuide } from "./guide-idea-evaluation";
import { ideaEvaluationGuideEn } from "./guide-idea-evaluation.en";
import { ideaThemeExamplesGuide } from "./guide-idea-theme-examples";
import { ideaThemeExamplesGuideEn } from "./guide-idea-theme-examples.en";
import { ideaVotingGuide } from "./guide-idea-voting";
import { ideaVotingGuideEn } from "./guide-idea-voting.en";
import { kjMethodOnlineGuide } from "./guide-kj-method-online";
import { kjMethodOnlineGuideEn } from "./guide-kj-method-online.en";
import { lightningDecisionJamGuide } from "./guide-lightning-decision-jam";
import { lightningDecisionJamGuideEn } from "./guide-lightning-decision-jam.en";
import { brainstormingToolsGuide } from "./guide-online-brainstorming-tools";
import { brainstormingToolsGuideEn } from "./guide-online-brainstorming-tools.en";
import { onlineIcebreakerGuide } from "./guide-online-icebreaker";
import { onlineIcebreakerGuideEn } from "./guide-online-icebreaker.en";
import { onlineWhiteboardComparisonGuide } from "./guide-online-whiteboard-comparison";
import { onlineWhiteboardComparisonGuideEn } from "./guide-online-whiteboard-comparison.en";
import type { Guide } from "./guide-types";

/** 公開している解説ページ。一覧・サイトマップ・llms.txt はこの順に並べる。 */
export const GUIDES: readonly Guide[] = [
  hackathonIdeaGuide,
  howMightWeGuide,
  designSprintGuide,
  brainstormingGuide,
  ideaVotingGuide,
  brainstormingToolsGuide,
  hackathonThemeExamplesGuide,
  ideaThemeExamplesGuide,
  onlineIcebreakerGuide,
  howMightWeExamplesGuide,
  brainstormingRulesGuide,
  lightningDecisionJamGuide,
  crazy8sGuide,
  designSprintOneDayGuide,
  kjMethodOnlineGuide,
  ideaEvaluationGuide,
  onlineWhiteboardComparisonGuide,
  brainstormingAloneGuide,
  designSprintHackathonGuide,
  classroomBrainstormingGuide,
  designSprintAiGuide,
  brainstormingParticipationGuide,
  ideaBoostVsMiroFigjamGuide,
];

/**
 * 英語版の解説（/en/guides）。日本語版と同じ slug にし、hreflang で互いに結ぶ。
 * 直訳ではなく、英語圏で探される言葉で書く。
 */
export const EN_GUIDES: readonly Guide[] = [
  hackathonIdeaGuideEn,
  howMightWeGuideEn,
  designSprintGuideEn,
  brainstormingGuideEn,
  ideaVotingGuideEn,
  howMightWeExamplesGuideEn,
  brainstormingRulesGuideEn,
  lightningDecisionJamGuideEn,
  crazy8sGuideEn,
  designSprintOneDayGuideEn,
  kjMethodOnlineGuideEn,
  brainstormingToolsGuideEn,
  hackathonThemeExamplesGuideEn,
  ideaThemeExamplesGuideEn,
  onlineIcebreakerGuideEn,
  ideaEvaluationGuideEn,
  onlineWhiteboardComparisonGuideEn,
  brainstormingAloneGuideEn,
  designSprintHackathonGuideEn,
  classroomBrainstormingGuideEn,
  designSprintAiGuideEn,
  brainstormingParticipationGuideEn,
  ideaBoostVsMiroFigjamGuideEn,
];

export function getGuides(locale: AppLocale): readonly Guide[] {
  return locale === "ja" ? GUIDES : EN_GUIDES;
}

export function getGuide(slug: string, locale: AppLocale): Guide | undefined {
  return getGuides(locale).find((guide) => guide.slug === slug);
}

/** 解説ページの記事の外側の固定文言。 */
export const GUIDE_UI = {
  ja: {
    breadcrumb: "パンくずリスト",
    toc: "目次",
    faq: "よくある質問",
    related: "関連するガイド",
    sources: "出典",
    published: "公開",
    modified: "更新",
    author: "書き手",
    /** 横にスクロールする表の枠の名前。表の名前は節の見出しと同じことがあるので、表であることを足す。 */
    tableRegion: (caption: string) => `${caption}の表`,
    start: {
      heading: "この進め方を、Idea Boostで試す",
      description:
        "Idea Boostは、課題・問い・案の順にチームのアイデアを決めるWebアプリです。画面のガイドとタイマーに沿って進めるので、進行役がいなくても使えます。無料です。",
      about: "Idea Boostについて",
    },
    language: "Read in English",
    videos: {
      heading: "関連する動画",
      indexHeading: "動画で見る",
      indexDescription:
        "運営チームのYouTubeチャンネルで、ブレスト・HMW・デザインスプリントなどの進め方を動画で説明しています。押すとこのページで再生します。",
      longRow: "解説動画",
      shortsRow: "ショート動画",
      play: (title: string) => `「${title}」を再生`,
      open: (title: string) => `「${title}」を YouTube で開く`,
      openLabel: "YouTube で開く",
      channel: "YouTube チャンネルでほかの動画を見る",
      language: undefined,
    },
  },
  en: {
    breadcrumb: "Breadcrumb",
    toc: "Contents",
    faq: "FAQ",
    related: "Related guides",
    sources: "Sources",
    published: "Published",
    modified: "Updated",
    author: "Written by",
    tableRegion: (caption: string) => `${caption} table`,
    start: {
      heading: "Try this process in Idea Boost",
      description:
        "Idea Boost is a free web app that takes a team from problems to a question to one idea. On-screen guides and timers walk you through each step, so you can run it without a facilitator.",
      about: "About Idea Boost",
    },
    language: "日本語で読む",
    videos: {
      heading: "Related videos",
      indexHeading: "Watch videos",
      indexDescription:
        "Our team explains brainstorming, HMW, and design sprints in short videos on YouTube. The videos are in Japanese (Japanese audio and subtitles). Press one to play it on this page.",
      longRow: "Explainer videos",
      shortsRow: "Shorts",
      play: (title: string) => `Play "${title}"`,
      open: (title: string) => `Open "${title}" on YouTube`,
      openLabel: "Open on YouTube",
      channel: "See more videos on our YouTube channel",
      /** 動画の言語。英語のページでだけ添える。 */
      language: "Japanese audio",
    },
  },
} as const;

/** 記事の外側の節が使う id。記事の節の id に使わない。 */
export const GUIDE_RESERVED_IDS = [
  "faq",
  "start",
  "related",
  "sources",
  "videos",
];

/** 解説の一覧ページの見出しと説明。 */
export const GUIDE_INDEX = {
  ja: {
    title: "アイデア出しのガイド | Idea Boost",
    heading: "アイデア出しのガイド",
    description:
      "ハッカソン・ビジコン・チーム制作で、チームのアイデアを決める進め方の解説。困りごとの出し方、「どうしたら〜できる？」の問いの作り方、票の入れ方、テーマ・お題の例やアイスブレイクまで。",
  },
  en: {
    title: "Brainstorming and ideation guides for teams | Idea Boost",
    heading: "Ideation guides for teams",
    description:
      "Guides for hackathons, student projects, and team workshops: run a brainstorm, write How Might We questions, pick one idea, compare free tools, and find themes.",
  },
} as const;
