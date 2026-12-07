import { Star } from "lucide-react";
import { Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";

import {
  landingHeadingClass,
  landingLinkClass,
  landingPaperStyle,
  landingSectionClass,
} from "../logic/landing-styles";
import styles from "./landing.module.css";

export function LandingFlowSection({ locale = "ja" }: { locale?: AppLocale }) {
  const copy = getLandingContent(locale).landingCopy;
  return (
    <section
      style={landingPaperStyle}
      className={`${styles.theme} ${landingSectionClass}`}
      aria-labelledby="landing-steps"
    >
      <h2 id="landing-steps" className={landingHeadingClass}>
        {copy.stepsHeading.map((phrase, index) => (
          <Fragment key={phrase}>
            {locale === "en" && index > 0 ? " " : null}
            <span className={`inline-block ${styles.marker}`}>{phrase}</span>
          </Fragment>
        ))}
      </h2>
      <p className="mt-6 max-w-3xl text-base sm:text-lg leading-8">
        {copy.flow.intro}
      </p>
      <figure className={styles.phaseDiagram}>
        <ol className={styles.phaseJourney}>
          <li className={styles.issueStage}>
            <h3>
              <span>01</span>
              {copy.steps[0].title}
            </h3>
            <p className={styles.phaseIssueNote}>{copy.flow.issue}</p>
          </li>
          <li className={styles.questionStage}>
            <div className={styles.phaseBridge}>
              <span aria-hidden="true">→</span>
              <ul>
                {copy.flow.prompts.map((prompt) => (
                  <li key={prompt.viewpoint}>
                    <strong>{prompt.viewpoint}</strong>
                    <span>
                      {prompt.detail.map((phrase, index) => (
                        <Fragment key={phrase}>
                          {locale === "en" && index > 0 ? " " : null}
                          <span className={styles.flowPhrase}>{phrase}</span>
                        </Fragment>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className={styles.questionContent}>
              <h3>
                <span>02</span>
                {copy.steps[1].title}
              </h3>
              <p className={styles.phaseQuestionNote}>
                {copy.flow.question.map((phrase, index) => (
                  <Fragment key={phrase}>
                    {locale === "en" && index > 0 ? " " : null}
                    <span className={styles.flowPhrase}>{phrase}</span>
                  </Fragment>
                ))}
              </p>
            </div>
          </li>
          <li className={styles.ideaStage}>
            <span className={styles.ideaArrow} aria-hidden="true">
              →
            </span>
            <h3>
              <span>03</span>
              {copy.steps[2].title}
            </h3>
            <p className={styles.fanLabel}>{copy.flow.alternatives}</p>
            <div className={styles.ideaFan}>
              {copy.flow.ideas.map((idea) => (
                <p key={idea.join("")}>
                  {idea.map((phrase, index) => (
                    <Fragment key={phrase}>
                      {locale === "en" && index > 0 ? " " : null}
                      <span className={styles.flowPhrase}>{phrase}</span>
                    </Fragment>
                  ))}
                </p>
              ))}
            </div>
            <div className={styles.selectedIdea}>
              <span className={styles.selectionLabel}>
                <Star aria-hidden="true" />
                {copy.flow.selected}
              </span>
              <p>
                {copy.flow.chosenIdea.map((phrase, index) => (
                  <Fragment key={phrase}>
                    {locale === "en" && index > 0 ? " " : null}
                    <span className={styles.flowPhrase}>{phrase}</span>
                  </Fragment>
                ))}
              </p>
            </div>
          </li>
        </ol>
        <figcaption>{copy.flow.example}</figcaption>
      </figure>
      <div className={styles.diagramSources}>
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
      </div>
    </section>
  );
}
