import { DEFAULT_OUTCOME_RETENTION_DAYS } from "@/contracts/access-controls";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import { INVITE_CODE_LENGTH } from "@/contracts/invite-code";
import { PHASE_NUMBERS } from "@/contracts/room-flow";
import {
  getRoomRecipe,
  roomRecipeFlowSteps,
  roomRecipeTotalMinutes,
} from "@/contracts/room-recipes";
import type { AppLocale } from "@/lib/i18n/locale";
import { EN_GUIDES, GUIDES } from "./guide-content";
import { getLandingContent } from "./landing-content";

/** 運営者のページの中身を最後に変えた日（YYYY-MM-DD）。サイトマップの lastmod にも使う。 */
export const ABOUT_UPDATED_AT = "2026-12-15";

/**
 * ホームで最初に選ばれている流れ（課題からアイデアまで）。ステップの数とタイマーの合計は、
 * この見本から数える（問いのフェーズのグループ化を含む 15 ステップ・84 分）。
 */
const DEFAULT_RECIPE = getRoomRecipe("thorough");
const DEFAULT_STEP_COUNT = (
  roomRecipeFlowSteps(DEFAULT_RECIPE) ??
  defaultFlowSteps(DEFAULT_RECIPE.skippedSteps, 1)
).length;
const DEFAULT_TIMER_TOTAL_MINUTES = roomRecipeTotalMinutes(DEFAULT_RECIPE);

export type SiteFact = { label: string; value: string };

/** 環境ごとに変わる事実。専用環境では wrangler の vars で変わる。既定は ideaboost.dev の値。 */
export type SiteFactsEnvironment = {
  outcomeRetentionDays: number;
  /** ゲスト（名前だけ）で始められるか。メールのドメインを絞った環境では使えない。 */
  allowGuest: boolean;
};

const IDEABOOST_ENVIRONMENT: SiteFactsEnvironment = {
  outcomeRetentionDays: DEFAULT_OUTCOME_RETENTION_DAYS,
  allowGuest: true,
};

/**
 * 数字で見る Idea Boost。コードと設定から確かめられる事実だけを置き、
 * 利用者数・満足度など今は無い実績は書かない（2026-12-10 オーナー依頼）。
 */
export function getSiteFacts(
  locale: AppLocale,
  environment: SiteFactsEnvironment = IDEABOOST_ENVIRONMENT,
): SiteFact[] {
  const phases = PHASE_NUMBERS.length;
  const steps = DEFAULT_STEP_COUNT;
  const days = environment.outcomeRetentionDays;
  const keep = (fact: SiteFact | false): fact is SiteFact => fact !== false;
  if (locale === "en")
    return [
      {
        label: "Process",
        value: `${phases} stages (problem, question, ideas), ${steps} steps`,
      },
      {
        label: "Total timer",
        value: `${DEFAULT_TIMER_TOTAL_MINUTES} min (default for all steps)`,
      },
      { label: "Price", value: "Free (0 yen)" },
      environment.allowGuest && {
        label: "Guests",
        value: "Start by entering just a name",
      },
      { label: "Invite code", value: `${INVITE_CODE_LENGTH} characters` },
      {
        label: "Outcomes kept",
        // 0 は会が終わってから 24 時間（contracts/access-controls.ts）。
        value: days === 0 ? "24 hours after the session" : `${days} days`,
      },
      {
        label: "Guides",
        value: `${EN_GUIDES.length} in English, ${GUIDES.length} in Japanese`,
      },
      { label: "Languages", value: "Japanese and English" },
    ].filter(keep);
  return [
    {
      label: "手順",
      value: `${phases}つの段階（課題・問い・アイデア）、${steps}ステップ`,
    },
    {
      label: "タイマーの合計",
      value: `${DEFAULT_TIMER_TOTAL_MINUTES}分（全ステップの既定の時間）`,
    },
    { label: "料金", value: "0円（現在は無料）" },
    environment.allowGuest && {
      label: "ゲスト",
      value: "名前を入れるだけで始められる",
    },
    { label: "招待コード", value: `${INVITE_CODE_LENGTH}文字` },
    {
      label: "成果の保存",
      value: days === 0 ? "会が終わってから24時間" : `${days}日`,
    },
    {
      label: "解説ページ",
      value: `日本語${GUIDES.length}本・英語${EN_GUIDES.length}本`,
    },
    { label: "対応言語", value: "日本語・英語" },
  ].filter(keep);
}

/**
 * 冒頭の「Idea Boost は何か」。LP と同じ一言（何のツールか）とキャッチコピーで書く（2026-12-10 オーナー決定）。
 */
export function getAboutIntro(locale: AppLocale): {
  lead: string;
  axis: string;
  axisDetail: string;
} {
  const { tagline, slogan, axis, axisDetail } =
    getLandingContent(locale).landingCopy;
  return {
    lead:
      locale === "ja"
        ? `Idea Boostは、${tagline}です。${slogan}`
        : `Idea Boost is ${tagline.replace(/^The/, "the")}. ${slogan}`,
    axis,
    axisDetail,
  };
}

/** 運営者のページの固定文言。 */
export const ABOUT_COPY = {
  ja: {
    title: "運営者情報 | Idea Boost",
    heading: "運営者情報",
    description:
      "Idea Boostの運営者と開発者・書き手、発信先、問い合わせ先。手順・タイマー・料金・保存期間など、数字で見るIdea Boostも。",
    facts: "数字で見る Idea Boost",
    operator: "運営",
    author: "開発・執筆",
    channels: "発信先",
    contact: "問い合わせ",
    defaultContactLabel: "お問い合わせ（Googleフォーム）",
  },
  en: {
    title: "About Us | Idea Boost",
    heading: "About us",
    description:
      "Who runs and builds Idea Boost, where we publish, and how to contact us. Plus Idea Boost in numbers: steps, timers, price, and how long outcomes are kept.",
    facts: "Idea Boost in numbers",
    operator: "Operated by",
    author: "Built and written by",
    channels: "Where we publish",
    contact: "Contact",
    /** 既定の窓口（Google フォーム）の英語の名前。LP のフッターと同じ。 */
    defaultContactLabel: "Contact us (Google Form)",
  },
} as const satisfies Record<
  AppLocale,
  {
    title: string;
    heading: string;
    description: string;
    facts: string;
    operator: string;
    author: string;
    channels: string;
    contact: string;
    defaultContactLabel: string;
  }
>;
