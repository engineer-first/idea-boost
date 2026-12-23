import { type AppLocale, resolveAppLocale } from "@/contracts/app-locale";

export type { AppLocale } from "@/contracts/app-locale";

/** Accept-Language から、最も優先度の高い対応言語を選ぶ。 */
export const resolveLocale: (acceptLanguage: string | null) => AppLocale =
  resolveAppLocale;
