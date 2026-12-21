import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import styles from "./landing-demo.module.css";
import { LandingDemoCard } from "./landing-demo-card";
import { LandingPhrases } from "./landing-phrases";
import { LandingRoomMessages } from "./landing-room-messages";

/** 文言（why.items）と同じ順番。 */
const KINDS = ["question", "deadline", "decide"] as const;

/** いいアイデアが出る理由を、進め方の実演と研究の裏づけで説明する。 */
export function LandingWhySection({ locale = "ja" }: { locale?: AppLocale }) {
  const { why } = getLandingContent(locale).landingCopy;
  return (
    <section
      className={styles.whyBand}
      aria-labelledby="landing-why"
      data-analytics-section="why"
    >
      <div className={styles.inner}>
        <h2 id="landing-why" className={styles.sectionHeading}>
          <LandingPhrases phrases={why.heading} locale={locale} />
        </h2>
        <LandingRoomMessages locale={locale}>
          <ul className={styles.whyGrid}>
            {why.items.map((item, index) => (
              <LandingDemoCard
                key={item.title}
                kind={KINDS[index]}
                item={item}
              />
            ))}
          </ul>
        </LandingRoomMessages>
      </div>
    </section>
  );
}
