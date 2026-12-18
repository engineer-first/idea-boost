import {
  Copy,
  Download,
  EyeOff,
  LockKeyhole,
  MousePointer2,
  Star,
} from "lucide-react";
import { type CSSProperties, Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { landingPaperStyle } from "../logic/landing-styles";
import styles from "./landing.module.css";

const noteColors = ["yellow", "blue", "pink"] as const;

/** 案の中で、参加者がつないだ AI の席が書いた付箋（ADR 0055）。1 画面目の実演と同じ 1 枚。 */
const AI_IDEA = 4;

/** 場面に入ったとき、物を順に出すための番号（CSS の --i）。動きを止める設定では使われない。 */
function order(index: number): CSSProperties {
  return { "--i": index } as CSSProperties;
}

/** 行ごとの語句を、日本語は詰めて・英語は空白で区切って、語句の途中で折り返さずに並べる。 */
function Phrases({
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

/** B で決まった 1 枚（決定のはんこつき）。場面 5 の絵と、締めのボタンの横で同じ物を出す。 */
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
      style={{ ...landingPaperStyle, background: "var(--lp-note-pink)" }}
    >
      <Phrases phrases={art.ideas[2]} locale={locale} />
      <span className={styles.flowStamp}>{art.decided}</span>
    </p>
  );
}

/**
 * 80 分の流れの 1 場面の絵。読むための文は横に置くので、ここは読み上げない。
 * 困りごと → 問い → 案 → 票 → 決定と、同じ付箋が形を変えて 1 つにまとまっていく。
 */
export function LandingFlowArt({
  scene,
  locale = "ja",
}: {
  scene: number;
  locale?: AppLocale;
}) {
  const copy = getLandingContent(locale).landingCopy;
  const art = copy.flowStory.art;
  const demo = copy.features.demo;
  return (
    <div
      aria-hidden="true"
      data-testid="landing-flow-art"
      className={styles.flowArt}
      style={landingPaperStyle}
    >
      <div className={styles.flowArtInner}>
        {scene === 0 ? (
          <>
            <span className={styles.flowChip}>
              <LockKeyhole />
              {demo.private}
            </span>
            <span className={`${styles.flowChip} ${styles.flowTimerChip}`}>
              <i className={styles.flowTimer} />
              {demo.timer}
            </span>
            {art.issues.map((issue, index) => (
              <p
                key={issue.join("")}
                className={`${styles.flowNote} ${styles.flowPop} ${styles[`flowIssue${index}`]}`}
                style={{
                  ...order(index),
                  background: `var(--lp-note-${noteColors[index]})`,
                }}
              >
                <Phrases phrases={issue} locale={locale} />
                {/* 最後の 1 枚は、いま書いているところ */}
                {index === art.issues.length - 1 ? (
                  <i className={styles.flowCaret} />
                ) : null}
              </p>
            ))}
            {/* みんなが同じボードで書いている。カーソルは名前を出さず色だけ */}
            {[0, 1].map((index) => (
              <MousePointer2
                key={index}
                fill="currentColor"
                className={`${styles.flowCursor} ${styles.flowPop} ${styles[`flowCursor${index}`]}`}
                style={order(index + 1)}
              />
            ))}
          </>
        ) : scene === 1 ? (
          <>
            <p
              className={`${styles.flowNote} ${styles.flowFrom}`}
              style={{ background: "var(--lp-note-pink)" }}
            >
              <Phrases phrases={art.issues[2]} locale={locale} />
            </p>
            <span
              className={`${styles.flowArrow} ${styles.flowPop}`}
              style={order(1)}
            >
              →
            </span>
            <p
              className={`${styles.flowQuestion} ${styles.flowQuestionLarge} ${styles.flowPop}`}
              style={order(2)}
            >
              <Phrases phrases={copy.flow.question} locale={locale} />
            </p>
            <ul className={styles.flowViewpoints}>
              {copy.flow.prompts.map((prompt, index) => (
                <li
                  key={prompt.viewpoint}
                  className={styles.flowPop}
                  style={order(index + 3)}
                >
                  {prompt.viewpoint}
                </li>
              ))}
            </ul>
          </>
        ) : scene === 2 || scene === 3 ? (
          <>
            <p className={styles.flowQuestion}>
              <Phrases phrases={copy.flow.question} locale={locale} />
            </p>
            <div className={styles.flowIdeas}>
              {art.ideas.map((idea, index) => (
                <p
                  key={idea.join("")}
                  className={`${styles.flowNote} ${scene === 2 ? styles.flowPop : ""} ${index === AI_IDEA ? styles.aiNote : ""}`}
                  style={{
                    ...order(index),
                    ...(index === AI_IDEA
                      ? {}
                      : {
                          background: `var(--lp-note-${noteColors[index % 3]})`,
                        }),
                  }}
                >
                  <Phrases phrases={idea} locale={locale} />
                  {scene === 3 && (index === 2 || index === 4) ? (
                    <span
                      className={`${styles.flowSeal} ${styles.flowStampIn}`}
                      style={order(index === 2 ? 0 : 1)}
                    >
                      <Star />
                    </span>
                  ) : null}
                </p>
              ))}
            </div>
            {scene === 2 ? (
              <span
                className={`${styles.flowHint} ${styles.flowPop}`}
                style={order(6)}
              >
                {demo.hint}
              </span>
            ) : (
              <span
                className={`${styles.flowStatus} ${styles.flowPop}`}
                style={order(3)}
              >
                <EyeOff />
                {demo.voting}
              </span>
            )}
          </>
        ) : (
          <>
            <LandingDecidedNote
              className={`${styles.flowNote} ${styles.flowChosen}`}
              locale={locale}
            />
            <div
              className={`${styles.flowActions} ${styles.flowPop}`}
              style={order(3)}
            >
              <span className={styles.flowAction}>
                <Copy />
                {art.copy}
              </span>
              <span className={styles.flowAction}>
                <Download />
                {demo.save}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
