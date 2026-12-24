// 公開ページのブラウザの JS と入口の Worker も読むので、zod を読まない（スキーマは app-locale-schema.ts）。
export const APP_LOCALES = ["ja", "en"] as const;
export type AppLocale = (typeof APP_LOCALES)[number];
export const DEFAULT_APP_LOCALE: AppLocale = "ja";

/**
 * Accept-Language から、最も優先度の高い対応言語を選ぶ。画面（Next.js）と
 * アプリの Worker（公開ページのキャッシュのキー）で同じ判定を使う。
 */
export function resolveAppLocale(acceptLanguage: string | null): AppLocale {
  const preferred = (acceptLanguage ?? "")
    .split(",")
    .map((item, index) => {
      const [rawLanguage, ...parameters] = item.split(";");
      const language = rawLanguage.trim().toLowerCase();
      const qualityParameter = parameters.find((part) =>
        part.trim().startsWith("q="),
      );
      const quality = qualityParameter
        ? Number(qualityParameter.trim().slice(2))
        : 1;
      return { language, quality, index };
    })
    .filter(
      ({ language, quality }) =>
        language !== "" &&
        language !== "*" &&
        Number.isFinite(quality) &&
        quality > 0 &&
        quality <= 1,
    )
    .sort((a, b) => b.quality - a.quality || a.index - b.index);

  for (const { language } of preferred) {
    if (language === "ja" || language.startsWith("ja-")) return "ja";
    if (language === "en" || language.startsWith("en-")) return "en";
  }
  return DEFAULT_APP_LOCALE;
}
