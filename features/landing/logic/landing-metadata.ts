import type { Metadata } from "next";
import type { AppLocale } from "@/lib/i18n/locale";
import { SHARE_IMAGE } from "@/lib/share-image";
import { getLandingContent } from "./landing-content";

/** LP の言語ごとの URL。日本語の / を言語が分からないときの版（x-default）にする。 */
export const LANDING_PATHS: Record<AppLocale, string> = { ja: "/", en: "/en" };
/** 運営者のページ。ログイン中も開ける（ログイン中の LANDING_PATHS はホームへ転送される）。 */
export const ABOUT_PATHS: Record<AppLocale, string> = {
  ja: "/about",
  en: "/en/about",
};

/** LP の中身（文言・よくある質問）を最後に変えた日（YYYY-MM-DD）。サイトマップの lastmod に使う。 */
export const LANDING_UPDATED_AT = "2026-12-10";

/** 本番の origin。検索エンジン・SNS・AI へ渡す絶対 URL の基準にする。 */
export const SITE_ORIGIN = "https://ideaboost.dev";
export const OG_LOCALES: Record<AppLocale, string> = {
  ja: "ja_JP",
  en: "en_US",
};

/**
 * 言語ごとの LP の絶対 URL。Next.js はメタデータの URL からトップの末尾 / を落とすので、
 * canonical・hreflang・サイトマップ・JSON-LD がそろうよう、トップは末尾 / なしの形にする。
 */
export function landingUrl(locale: AppLocale): string {
  return locale === "ja"
    ? SITE_ORIGIN
    : `${SITE_ORIGIN}${LANDING_PATHS[locale]}`;
}

/** 各言語の LP と、言語が分からないときの版（hreflang）。 */
export function landingLanguageAlternates(): Record<string, string> {
  return {
    ja: landingUrl("ja"),
    en: landingUrl("en"),
    "x-default": landingUrl("ja"),
  };
}

export function getLandingMetadata(locale: AppLocale): Metadata {
  const { title, description } = getLandingContent(locale).landingCopy;
  const other: AppLocale = locale === "ja" ? "en" : "ja";
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: landingUrl(locale),
      siteName: "Idea Boost",
      locale: OG_LOCALES[locale],
      alternateLocale: [OG_LOCALES[other]],
      type: "website",
      images: [SHARE_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [SHARE_IMAGE.url],
    },
    // 各言語の LP を正とし、互いの言語版を hreflang で示す。
    alternates: {
      canonical: landingUrl(locale),
      languages: landingLanguageAlternates(),
    },
    // 共通レイアウトの既定 noindex を上書きし、LP だけを検索に出す。
    robots: { index: true, follow: true },
  };
}

export const landingMetadata: Metadata = getLandingMetadata("ja");
