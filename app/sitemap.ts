import type { MetadataRoute } from "next";
import {
  getGuides,
  guideIndexUrl,
  guideLanguageAlternates,
  guideUrl,
  landingLanguageAlternates,
  landingUrl,
  SITE_ORIGIN,
} from "@/features/landing";
import type { AppLocale } from "@/lib/i18n/locale";
import { SECURITY_UPDATED_AT } from "./security/security-content";
import { TERMS_UPDATED_AT } from "./terms/terms-updated-at";

// 検索に出すのは LP と解説ページ（#993）と利用規約とセキュリティ。各言語の LP と解説を、互いの言語版つきで載せる。
// 利用規約は導入を検討する企業が探して読むため載せる。日本語だけなので言語版は付けない。
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = landingLanguageAlternates();
  const landing = (["ja", "en"] as const).map((locale) => ({
    url: landingUrl(locale),
    changeFrequency: "weekly" as const,
    priority: locale === "ja" ? 1 : 0.8,
    alternates: { languages },
  }));
  const guides = (locale: AppLocale): MetadataRoute.Sitemap => {
    const items = getGuides(locale);
    const latest = items
      .map((guide) => guide.dateModified)
      .sort()
      .at(-1);
    const withLanguages = (alternates: Record<string, string> | undefined) =>
      alternates ? { alternates: { languages: alternates } } : {};
    return [
      {
        url: guideIndexUrl(locale),
        lastModified: latest,
        changeFrequency: "weekly",
        priority: 0.7,
        ...withLanguages(guideLanguageAlternates()),
      },
      ...items.map((guide) => ({
        url: guideUrl(guide.slug, locale),
        lastModified: guide.dateModified,
        changeFrequency: "monthly" as const,
        priority: 0.7,
        ...withLanguages(guideLanguageAlternates(guide.slug)),
      })),
    ];
  };
  const terms: MetadataRoute.Sitemap = [
    {
      url: `${SITE_ORIGIN}/terms`,
      lastModified: TERMS_UPDATED_AT,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    // 導入を検討する企業が「データの保存先」などを探して読むため載せる。日本語だけ。
    {
      url: `${SITE_ORIGIN}/security`,
      lastModified: SECURITY_UPDATED_AT,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];
  return [...landing, ...guides("ja"), ...guides("en"), ...terms];
}
