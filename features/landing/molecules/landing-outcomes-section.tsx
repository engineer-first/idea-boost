import { ArrowDown } from "lucide-react";
import Image from "next/image";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { landingOutcomes } from "../logic/landing-outcomes";
import { landingHeadingClass } from "../logic/landing-styles";
import styles from "./landing.module.css";

/**
 * 実際に使ったチームが持ち帰った「課題 → 問い → 案」。
 * 1 画面目のすぐ下で、うその無い実例として使う前と後の差を見せる（参考 LP の多くがロゴや実績をここに置く）。
 */
export function LandingOutcomesSection({
  locale = "ja",
}: {
  locale?: AppLocale;
}) {
  const copy = getLandingContent(locale).landingCopy;
  return (
    <section
      className={styles.outcomeBand}
      aria-labelledby="landing-outcomes"
      data-analytics-section="outcomes"
    >
      <div className={styles.outcomeHeading}>
        <h2 id="landing-outcomes" className={landingHeadingClass}>
          {copy.examples.heading}
        </h2>
        <Image
          src="/landing/mood-d.webp"
          width={90}
          height={90}
          alt=""
          aria-hidden="true"
          unoptimized
        />
      </div>
      <p className="mt-4 text-base leading-8 sm:text-lg text-[var(--lp-body)]">
        {copy.examples.description}
      </p>
      <div className={styles.outcomeGrid}>
        {landingOutcomes.map((outcome) => (
          <article key={outcome.issue} className={styles.outcomeNote}>
            <p className={styles.outcomeCount}>
              {copy.examples.countPrefix}{" "}
              <span className="font-semibold tabular-nums text-[var(--lp-ink)]">
                {outcome.noteCount}
              </span>
              {copy.examples.countSuffix}
            </p>
            {/* 参加者の回答は翻訳せず原文（日本語）で載せる。 */}
            <dl className="space-y-5">
              {[outcome.issue, outcome.question, outcome.idea].map(
                (text, index) => (
                  <div key={copy.examples.labels[index]}>
                    <dt className="text-base sm:text-lg font-semibold">
                      {copy.examples.labels[index]}
                    </dt>
                    <dd
                      lang="ja"
                      className={
                        index === 2
                          ? styles.outcomeIdea
                          : "mt-2 text-base leading-8 sm:text-lg"
                      }
                    >
                      {index === 2 ? (
                        <span className={styles.marker}>{text}</span>
                      ) : (
                        text
                      )}
                    </dd>
                    {index < 2 && (
                      <ArrowDown
                        className={styles.outcomeArrow}
                        size={18}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                ),
              )}
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}
