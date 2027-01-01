import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { landingPaperStyle } from "../logic/landing-styles";
import styles from "./landing.module.css";
import { LandingPhrases } from "./landing-phrases";

/** 盤面で決まった 1 枚（決定のはんこつき）。締めのボタンの横で、もう一度見せる。 */
export function LandingDecidedNote({
  className,
  locale = "ja",
}: {
  className: string;
  locale?: AppLocale;
}) {
  const art = getLandingContent(locale).landingCopy.flowStory.art;
  return (
    <p
      className={className}
      style={{ ...landingPaperStyle, background: "var(--lp-note-green)" }}
    >
      <LandingPhrases phrases={art.ideas[2]} locale={locale} />
      <span className={styles.decidedStamp}>{art.decided}</span>
    </p>
  );
}
