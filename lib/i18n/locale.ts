import {
  type AppLocale,
  DEFAULT_APP_LOCALE,
  resolveAppLocale,
} from "@/contracts/app-locale";

export type { AppLocale } from "@/contracts/app-locale";

/** 対応する言語が見つからないときに使う既定の表示言語。 */
export const DEFAULT_LOCALE: AppLocale = DEFAULT_APP_LOCALE;

/** Accept-Language から、最も優先度の高い対応言語を選ぶ。 */
export const resolveLocale: (acceptLanguage: string | null) => AppLocale =
  resolveAppLocale;
