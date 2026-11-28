import type { MetadataRoute } from "next";
import {
  getGuides,
  guideIndexUrl,
  guideLanguageAlternates,
  guideUrl,
  landingLanguageAlternates,
  landingUrl,
} from "@/features/landing";
import type { AppLocale } from "@/lib/i18n/locale";

// 検索に出すのは LP と解説ページ（#993）。各言語の LP と解説を、互いの言語版つきで載せる。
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
  return [...landing, ...guides("ja"), ...guides("en")];
}
