import type { Metadata } from "next";
import type { AppLocale } from "@/lib/i18n/locale";
import { SHARE_IMAGE } from "@/lib/share-image";
import { ABOUT_COPY } from "./about-content";
import { ABOUT_PATHS, OG_LOCALES, SITE_ORIGIN } from "./landing-metadata";
import { AUTHOR_ID, getAuthorNode } from "./site-author";
import { getOrganizationNode, ORGANIZATION_ID } from "./site-organization";

export function aboutUrl(locale: AppLocale): string {
  return `${SITE_ORIGIN}${ABOUT_PATHS[locale]}`;
}

/** 各言語の運営者のページと、言語が分からないときの版（hreflang）。 */
export function aboutLanguageAlternates(): Record<string, string> {
  return {
    ja: aboutUrl("ja"),
    en: aboutUrl("en"),
    "x-default": aboutUrl("ja"),
  };
}

/** 運営者のページ。LP の写しにせず、専用の title と説明で検索に出す。 */
export function getAboutMetadata(locale: AppLocale): Metadata {
  const { title, description } = ABOUT_COPY[locale];
  const url = aboutUrl(locale);
  const other: AppLocale = locale === "ja" ? "en" : "ja";
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url,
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
    alternates: { canonical: url, languages: aboutLanguageAlternates() },
    // 共通レイアウトの既定 noindex を上書きし、運営者のページを検索に出す。
    robots: { index: true, follow: true },
  };
}

/**
 * 運営者のページを schema.org の JSON-LD で表す。ページ（AboutPage）が運営元（Organization）と
 * 書き手（Person）について述べていることを、LP・解説と同じ @id で示す。
 */
export function getAboutStructuredData(
  locale: AppLocale,
): Record<string, unknown> {
  const url = aboutUrl(locale);
  const copy = ABOUT_COPY[locale];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "AboutPage",
        "@id": `${url}#page`,
        url,
        name: copy.heading,
        description: copy.description,
        inLanguage: locale,
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
        about: { "@id": ORGANIZATION_ID },
        mainEntity: { "@id": ORGANIZATION_ID },
        mentions: { "@id": AUTHOR_ID },
        publisher: { "@id": ORGANIZATION_ID },
      },
      getOrganizationNode(locale),
      getAuthorNode(locale),
    ],
  };
}
