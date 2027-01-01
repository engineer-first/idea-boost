import Link from "next/link";
import { Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import type { LandingEntry } from "../logic/landing-entry";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { landingCtaClass } from "../logic/landing-styles";
import type { LandingHeroCopy } from "../logic/landing-variants";
import styles from "./landing.module.css";
import { LandingIssueStart } from "./landing-issue-start";
import journey from "./landing-journey.module.css";
import { JourneyNote } from "./landing-journey-note";
import { VideoEntryActions } from "./video-entry-actions";

/**
 * 1 画面目。盤面の始まりで、見出しの下の付箋に困りごとを書いて始める。
 * 横に問いと決まった案の付箋を並べ、困りごとが 1 つの決定になるアプリだと、読まずに分かるようにする（飾り。読み上げない）。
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
  const { landingCopy } = getLandingContent(locale);
  const copy: LandingHeroCopy = heroCopy ?? landingCopy;
  const { art } = landingCopy.flowStory;
  // 書いて始める付箋があるときは、それが困りごとの 1 枚目を兼ねる。
  const writes = !videoEntry && entry.showCodeEntry;
  return (
    <section
      className={`${styles.theme} ${journey.hero}`}
      aria-labelledby="landing-heading"
      data-analytics-section="hero"
    >
      <div className={journey.heroInner} data-notes={writes ? 2 : 3}>
        <div className={journey.heroCopy}>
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
          <div className={journey.heroStart}>
            {videoEntry ? (
              <VideoEntryActions startHref={entry.href} ctaPrefix="video-" />
            ) : entry.showCodeEntry ? (
              <LandingIssueStart entry={entry} locale={locale} />
            ) : (
              <Link
                href={entry.href}
                prefetch={landingLinkPrefetch(entry.href)}
                className={landingCtaClass}
                data-analytics-cta="hero"
              >
                {entry.label}
              </Link>
            )}
          </div>
        </div>
        <div aria-hidden="true" className={journey.heroNotes}>
          {writes ? null : (
            <div className={`${journey.heroNote} ${journey.heroIssue}`}>
              <JourneyNote
                id="journey-hero-issue"
                kind="issue"
                phrases={art.issues[2]}
                locale={locale}
              />
            </div>
          )}
          <div className={`${journey.heroNote} ${journey.heroQuestion}`}>
            <JourneyNote
              id="journey-hero-question"
              kind="question"
              phrases={landingCopy.flow.question}
              locale={locale}
            />
          </div>
          <div className={`${journey.heroNote} ${journey.heroDecided}`}>
            <JourneyNote
              id="journey-hero-decided"
              kind="idea"
              phrases={art.ideas[2]}
              locale={locale}
              decided="stamp"
              largeStamp
            />
          </div>
        </div>
      </div>
    </section>
  );
}
