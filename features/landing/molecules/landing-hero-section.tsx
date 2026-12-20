import Link from "next/link";
import { Fragment } from "react";
import { getLoginPath } from "@/features/auth";
import { DEMO_PATH } from "@/lib/analytics/demo-session";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { type LandingEntry, landingLinkPrefetch } from "../logic/landing-entry";
import { landingCtaClass } from "../logic/landing-styles";
import type { LandingHeroCopy } from "../logic/landing-variants";
import styles from "./landing.module.css";
import { LandingHeroBoard } from "./landing-hero-board";
import { LandingIssueStart } from "./landing-issue-start";
import { VideoEntryActions } from "./video-entry-actions";

/**
 * 1 画面目。ページの地をそのままボードにし、見出しの下の付箋に困りごとを書いて始める。
 * 横では、アプリの盤面で困りごとが問い・案・票を経て 1 つに決まるまでを一度だけ実演する（飾り。読み上げない）。
 */
export function LandingHeroSection({
  entry,
  locale = "ja",
  heroCopy,
  videoEntry = false,
}: {
  entry: LandingEntry;
  locale?: AppLocale;
  /** A/B テストの変種の見出し。無ければ今の文言。 */
  heroCopy?: LandingHeroCopy;
  /** YouTube から来た、ログインしていない人に、付箋の代わりに 2 つの道を出す。 */
  videoEntry?: boolean;
}) {
  const copy: LandingHeroCopy =
    heroCopy ?? getLandingContent(locale).landingCopy;
  return (
    <section
      className={`${styles.theme} ${styles.hero}`}
      aria-labelledby="landing-heading"
    >
      <div className={styles.heroInner}>
        <div className={styles.heroCopy}>
          <h1 id="landing-heading" className={styles.heroHeading}>
            {copy.heading.map((phrase, index) => (
              <Fragment key={phrase}>
                {locale === "en" && index > 0 ? " " : null}
                <span className="block">
                  {phrase.includes(copy.headingAccent) ? (
                    <>
                      <span className={`${styles.marker} ${styles.heroMarker}`}>
                        {copy.headingAccent}
                      </span>
                      {phrase.slice(copy.headingAccent.length)}
                    </>
                  ) : (
                    phrase
                  )}
                </span>
              </Fragment>
            ))}
          </h1>
          <p className={styles.heroSubheading}>
            {copy.subheading.map((phrase, index) => (
              <Fragment key={phrase}>
                {locale === "en" && index > 0 ? " " : null}
                <span className="inline-block">{phrase}</span>
              </Fragment>
            ))}
          </p>
          {/* 招待・戻り先の文脈では行き先が決まっているので、付箋ではなくその行き先のボタンを出す。 */}
          {videoEntry ? (
            <div className="mt-10 max-sm:mt-7">
              <VideoEntryActions
                startHref={entry.href}
                demoHref={getLoginPath(DEMO_PATH)}
                ctaPrefix="video-"
              />
            </div>
          ) : entry.showCodeEntry ? (
            <LandingIssueStart entry={entry} locale={locale} />
          ) : (
            <Link
              href={entry.href}
              prefetch={landingLinkPrefetch(entry.href)}
              className={`${landingCtaClass} mt-10`}
              data-analytics-cta="hero"
            >
              {entry.label}
            </Link>
          )}
        </div>
        <LandingHeroBoard locale={locale} />
      </div>
    </section>
  );
}
