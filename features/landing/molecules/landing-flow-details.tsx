import Link from "next/link";
import { Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import type { LandingEntry } from "../logic/landing-entry";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { landingCtaClass, landingLinkClass } from "../logic/landing-styles";
import styles from "./landing.module.css";

/**
 * 5 場面の後に続く、始めるボタンと畳んだ説明。
 * 刷新前の「6ステップ」「機能」「問いの図」「始め方」の本文と出典は消さず、ここに畳んで残す。
 */
export function LandingFlowDetails({
  entry,
  locale = "ja",
}: {
  entry: LandingEntry;
  locale?: AppLocale;
}) {
  const copy = getLandingContent(locale).landingCopy;
  return (
    <div className={styles.flowAfter}>
      <div>
        <Link
          href={entry.href}
          prefetch={landingLinkPrefetch(entry.href)}
          className={landingCtaClass}
          data-analytics-cta="start"
        >
          {entry.label}
        </Link>
        {entry.showStartHelp && (
          <p className="mt-3 text-base leading-8 text-[var(--lp-body)]">
            {copy.gettingStarted.codeHelp}
          </p>
        )}
      </div>
      <details className={styles.flowDetails}>
        <summary>{copy.flowStory.more}</summary>
        <div className={styles.flowDetailsBody}>
          {/* 旧「進め方」の節の本文（説明と 3 ステップ） */}
          <div>
            <p className="max-w-3xl">{copy.flow.intro}</p>
            <ol className={styles.flowDetailsList}>
              {copy.steps.map((step, index) => (
                <li key={step.title}>
                  <h4>
                    <span className="tabular-nums">{index + 1}</span>{" "}
                    {step.title}
                  </h4>
                  <p>{step.description}</p>
                </li>
              ))}
            </ol>
          </div>
          <section aria-labelledby="landing-scenes">
            <h3 id="landing-scenes">
              {copy.scenes.heading.map((phrase, index) => (
                <Fragment key={phrase}>
                  {locale === "en" && index > 0 ? " " : null}
                  <span className="inline-block">{phrase}</span>
                </Fragment>
              ))}
            </h3>
            <ol className={styles.flowDetailsList}>
              {copy.scenes.items.map((item, index) => (
                <li key={item.title}>
                  <h4>
                    <span className="tabular-nums">{index + 1}</span>{" "}
                    {item.title}
                  </h4>
                  <p>{item.description}</p>
                  {"evidence" in item && item.evidence ? (
                    <>
                      <p>{item.evidence}</p>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={landingLinkClass}
                      >
                        {item.source}
                      </a>
                    </>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="landing-features">
            <h3 id="landing-features">{copy.features.heading}</h3>
            <ul className={styles.flowDetailsList}>
              {copy.features.items.map((item) => (
                <li key={item.title}>
                  <h4>{item.title}</h4>
                  <p>{item.description}</p>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="landing-start">
            <h3 id="landing-start">{copy.gettingStarted.heading}</h3>
            <ol className={styles.flowDetailsList}>
              {copy.gettingStarted.steps.map((step, index) => (
                <li key={step.title}>
                  <h4>
                    <span className="tabular-nums">{index + 1}</span>{" "}
                    {step.title}
                  </h4>
                  <p>{step.description}</p>
                </li>
              ))}
            </ol>
          </section>
          <p className="flex flex-wrap gap-x-6">
            <a
              href={copy.flow.url}
              target="_blank"
              rel="noopener noreferrer"
              className={landingLinkClass}
            >
              {copy.flow.source}
            </a>
            <a
              href={copy.flow.diamondUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={landingLinkClass}
            >
              {copy.flow.diamondSource}
            </a>
          </p>
        </div>
      </details>
    </div>
  );
}
