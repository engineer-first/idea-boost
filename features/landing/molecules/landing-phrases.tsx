import { Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";

/** 見出しを句の切れ目でだけ折り返す。英語は句の間に空白を入れる。 */
export function LandingPhrases({
  phrases,
  locale,
}: {
  phrases: readonly string[];
  locale: AppLocale;
}) {
  return phrases.map((phrase, index) => (
    <Fragment key={phrase}>
      {locale === "en" && index > 0 ? " " : null}
      <span className="inline-block">{phrase}</span>
    </Fragment>
  ));
}
