import type { Metadata } from "next";
import type { AppLocale } from "@/lib/i18n/locale";
import { SHARE_IMAGE, type ShareImage } from "@/lib/share-image";
import { GUIDE_INDEX, getGuide, getGuides } from "./guide-content";
import type { Guide } from "./guide-types";
import { landingUrl, OG_LOCALES, SITE_ORIGIN } from "./landing-metadata";
import { AUTHOR_ID, getAuthorNode } from "./site-author";
import { getOrganizationNode, ORGANIZATION_ID } from "./site-organization";
import {
  getGuideVideos,
  getIndexVideos,
  videoCanonicalUrl,
  videoObjectNode,
} from "./team-videos";

/** 言語ごとの解説の一覧の URL。英語版は LP と同じく /en の下に置く。 */
export const GUIDES_PATHS: Record<AppLocale, string> = {
  ja: "/guides",
  en: "/en/guides",
};

export function guidePath(slug: string, locale: AppLocale): string {
  return `${GUIDES_PATHS[locale]}/${slug}`;
}

export function guideUrl(slug: string, locale: AppLocale): string {
  return `${SITE_ORIGIN}${guidePath(slug, locale)}`;
}

export function guideIndexUrl(locale: AppLocale): string {
  return `${SITE_ORIGIN}${GUIDES_PATHS[locale]}`;
}

const LOCALES: readonly AppLocale[] = ["ja", "en"];

/**
 * 同じ解説の各言語版（hreflang）。両方の言語にあるときだけ返し、日本語版を
 * 言語が分からないときの版（x-default）にする。slug を省くと解説の一覧を指す。
 */
export function guideLanguageAlternates(
  slug?: string,
): Record<string, string> | undefined {
  const url = (locale: AppLocale) =>
    slug === undefined ? guideIndexUrl(locale) : guideUrl(slug, locale);
  if (slug !== undefined && LOCALES.some((locale) => !getGuide(slug, locale)))
    return undefined;
  return { ja: url("ja"), en: url("en"), "x-default": url("ja") };
}

function indexedMetadata(
  locale: AppLocale,
  title: string,
  description: string,
  url: string,
  type: "article" | "website",
  languages: Record<string, string> | undefined,
  image: ShareImage,
): Metadata {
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
      ...(languages ? { alternateLocale: [OG_LOCALES[other]] } : {}),
      type,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image.url],
    },
    alternates: languages ? { canonical: url, languages } : { canonical: url },
    // 共通レイアウトの既定 noindex を上書きし、解説ページを検索に出す。
    robots: { index: true, follow: true },
  };
}

/** `image` は貼るリンクの utm_content で選んだカード（shareImageFor）。省くと既定。 */
export function getGuideMetadata(
  guide: Guide,
  locale: AppLocale,
  image: ShareImage = SHARE_IMAGE,
): Metadata {
  return indexedMetadata(
    locale,
    guide.title,
    guide.description,
    guideUrl(guide.slug, locale),
    "article",
    guideLanguageAlternates(guide.slug),
    image,
  );
}

export function getGuideIndexMetadata(
  locale: AppLocale,
  image: ShareImage = SHARE_IMAGE,
): Metadata {
  const index = GUIDE_INDEX[locale];
  return indexedMetadata(
    locale,
    index.title,
    index.description,
    guideIndexUrl(locale),
    "website",
    guideLanguageAlternates(),
    image,
  );
}

/**
 * 手順のある解説の HowTo。画面に出している節の見出しと手順から作る。
 * 手順は節の最初の番号付きリスト、なければ最初の表（1列目が手順の名前、残りの列が中身）から読む。
 */
function howToNode(
  guide: Guide,
  locale: AppLocale,
  url: string,
): Record<string, unknown> | undefined {
  const howTo = guide.howTo;
  if (!howTo) return undefined;
  const section = guide.sections.find((item) => item.id === howTo.sectionId);
  if (!section) return undefined;
  const stepUrl = `${url}#${section.id}`;
  const list = section.blocks.find(
    (block) => block.kind === "list" && block.ordered,
  );
  const table = section.blocks.find((block) => block.kind === "table");
  const steps =
    list?.kind === "list"
      ? list.items.map((text) => ({ text }))
      : table?.kind === "table"
        ? table.rows.map((row) => ({
            name: row[0].replace(/^\d+\.\s*/, ""),
            text: row.slice(1).join(" — "),
          }))
        : [];
  if (steps.length === 0) return undefined;
  return {
    "@type": "HowTo",
    "@id": `${url}#howto`,
    name: section.heading,
    description: guide.summary,
    inLanguage: locale,
    ...(howTo.totalTime ? { totalTime: howTo.totalTime } : {}),
    step: steps.map((step, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      ...step,
      url: stepUrl,
    })),
  };
}

/**
 * 解説ページを schema.org の JSON-LD で表す。記事（Article）・パンくず・よくある質問（手順のある解説は HowTo も）を、
 * 画面と同じ文言で示す。書き手は運営チームに属する人（Person）、発行者は運営チーム（LP と同じ Organization）。
 */
export function getGuideStructuredData(
  guide: Guide,
  locale: AppLocale,
): Record<string, unknown> {
  const url = guideUrl(guide.slug, locale);
  const indexUrl = guideIndexUrl(locale);
  const howTo = howToNode(guide, locale, url);
  const videos = getGuideVideos(guide.slug);
  return {
    "@context": "https://schema.org",
    "@graph": [
      getOrganizationNode(locale),
      getAuthorNode(locale),
      {
        "@type": "Article",
        "@id": `${url}#article`,
        headline: guide.heading,
        description: guide.description,
        datePublished: guide.datePublished,
        dateModified: guide.dateModified,
        inLanguage: locale,
        mainEntityOfPage: url,
        image: `${SITE_ORIGIN}${SHARE_IMAGE.url}`,
        author: { "@id": AUTHOR_ID },
        publisher: { "@id": ORGANIZATION_ID },
        keywords: guide.keywords.join(", "),
        ...(videos.length > 0
          ? {
              video: videos.map((video) => ({
                "@id": videoCanonicalUrl(video),
              })),
            }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Idea Boost",
            item: landingUrl(locale),
          },
          {
            "@type": "ListItem",
            position: 2,
            name: GUIDE_INDEX[locale].heading,
            item: indexUrl,
          },
          { "@type": "ListItem", position: 3, name: guide.heading, item: url },
        ],
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        inLanguage: locale,
        mainEntity: guide.faq.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
      ...(howTo ? [howTo] : []),
      ...videos.map((video) => videoObjectNode(video, ORGANIZATION_ID)),
    ],
  };
}

/**
 * 解説の一覧（/guides）を schema.org の JSON-LD で表す。一覧のページ・載せている記事の並び・
 * パンくずを、画面と同じ見出しで示す。
 */
export function getGuideIndexStructuredData(
  locale: AppLocale,
): Record<string, unknown> {
  const indexUrl = guideIndexUrl(locale);
  const index = GUIDE_INDEX[locale];
  const breadcrumbId = `${indexUrl}#breadcrumb`;
  const { videos, shorts } = getIndexVideos();
  const listed = [...videos, ...shorts];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${indexUrl}#page`,
        url: indexUrl,
        name: index.heading,
        description: index.description,
        inLanguage: locale,
        publisher: { "@id": ORGANIZATION_ID },
        breadcrumb: { "@id": breadcrumbId },
        mainEntity: { "@id": `${indexUrl}#list` },
        video: listed.map((video) => ({ "@id": videoCanonicalUrl(video) })),
      },
      {
        "@type": "ItemList",
        "@id": `${indexUrl}#list`,
        itemListElement: getGuides(locale).map((guide, position) => ({
          "@type": "ListItem",
          position: position + 1,
          url: guideUrl(guide.slug, locale),
          name: guide.heading,
        })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": breadcrumbId,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Idea Boost",
            item: landingUrl(locale),
          },
          {
            "@type": "ListItem",
            position: 2,
            name: index.heading,
            item: indexUrl,
          },
        ],
      },
      ...listed.map((video) => videoObjectNode(video, ORGANIZATION_ID)),
    ],
  };
}
