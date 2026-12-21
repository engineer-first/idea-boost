import { ArrowRight } from "lucide-react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { LandingDemo } from "./landing-demo";
import styles from "./landing-demo.module.css";
import { LandingPhrases } from "./landing-phrases";
import { LandingRoomMessages } from "./landing-room-messages";

/** 付箋を近くに寄せるだけでグループになることを、ふつうのツールの手順と比べて見せる。 */
export function LandingGroupingSection({
  locale = "ja",
}: {
  locale?: AppLocale;
}) {
  const { grouping } = getLandingContent(locale).landingCopy;
  return (
    <section
      className={styles.groupingBand}
      aria-labelledby="landing-grouping"
      data-analytics-section="grouping"
    >
      <div className={styles.groupingInner}>
        <div>
          <h2 id="landing-grouping" className={styles.sectionHeading}>
            <LandingPhrases phrases={grouping.heading} locale={locale} />
          </h2>
          <dl className={styles.steps}>
            {[grouping.usual, grouping.here].map(({ label, steps }, side) => (
              <div key={label} data-side={side === 0 ? "usual" : "here"}>
                <dt>{label}</dt>
                <dd>
                  {steps.map((step, index) => (
                    <span key={step} className={styles.step}>
                      {index > 0 ? (
                        <ArrowRight aria-hidden="true" size={16} />
                      ) : null}
                      <span>{step}</span>
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <LandingRoomMessages locale={locale}>
          <LandingDemo kind="group" label={grouping.heading.join("")} />
        </LandingRoomMessages>
      </div>
    </section>
  );
}
