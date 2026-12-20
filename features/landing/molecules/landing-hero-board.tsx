import { MousePointer2 } from "lucide-react";
import { type CSSProperties, Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { landingPaperStyle } from "../logic/landing-styles";
import styles from "./landing.module.css";
import { LandingReplay } from "./landing-replay";

const NOTE_COLORS = ["yellow", "blue", "pink"] as const;

/** ステップの色。下の「80分の流れ」の場面と同じ（アプリのステップの種類の色）。 */
const STEP_COLORS = [
  "var(--ib-color-step-write)",
  "var(--ib-color-step-share)",
  "var(--ib-color-step-organize)",
  "var(--ib-color-step-vote)",
  "var(--ib-color-state-decided)",
] as const;

/**
 * 実演の進み（秒）。ステップ i は STEP_AT[i] に始まり、次のステップの始まりで済む。
 * 最後の「決定」で 4 秒ほど止め、最初へ戻って繰り返す（LOOP_MS）。
 */
const STEP_AT = [0, 2.4, 3.2, 5.2, 6.8] as const;
const LOOP_MS = 11_200;
const ISSUE_AT = [0.3, 0.8, 1.3] as const;
const QUESTION_AT = 2.6;
const IDEA_AT = 3.4;
const IDEA_STEP = 0.22;
/** 案の中で、AI の席が書いた付箋（ADR 0055）。下の流れの場面 3・4 と同じ 1 枚。名前や「AI」の文言は付箋に入れず、形で見分ける。 */
const AI_IDEA = 4;
/** 決まる案。締めの「決まった 1 枚」（LandingDecidedNote）と同じ。 */
const CHOSEN_IDEA = 2;
/** 案ごとの票（人の色、または AI の席）。 */
const VOTES: Record<number, readonly ("yellow" | "blue" | "pink" | "ai")[]> = {
  0: ["blue"],
  2: ["yellow", "pink", "ai"],
  4: ["yellow"],
};
const VOTE_AT = 5.4;
const VOTE_STEP = 0.18;

function timing(at: number, out?: number): CSSProperties {
  return {
    "--at": `${at}s`,
    ...(out === undefined ? {} : { "--out": `${out}s` }),
  } as CSSProperties;
}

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

/**
 * 1 画面目の実演。アプリの盤面で、仲間と AI が書いた困りごとが問い・案・票を経て 1 つに決まるまでを繰り返す。
 * 何のアプリで、使うと何が手に入るか（決まった 1 案）を、読まずに見て分かるようにする（2026-12-19、手本は Paco・Linear の 1 画面目の製品画面）。
 * 付箋に名前は入れない（カーソルにだけ名前を出す）。動きは CSS だけで、reduced-motion では最後の形（決定）を見せる。読み上げない。
 */
export function LandingHeroBoard({ locale = "ja" }: { locale?: AppLocale }) {
  const { landingCopy, landingMembers } = getLandingContent(locale);
  const art = landingCopy.flowStory.art;
  const demo = landingCopy.heroDemo;
  let voteOrder = 0;
  return (
    <LandingReplay
      periodMs={LOOP_MS}
      style={landingPaperStyle}
      className={styles.heroBoard}
      aria-hidden="true"
      data-testid="landing-hero-board"
    >
      <div className={styles.demoWindow}>
        <div className={styles.demoBar}>
          <ol className={styles.demoSteps}>
            {demo.steps.map((step, index) => (
              <li
                key={step}
                className={styles.demoStep}
                data-last={index === demo.steps.length - 1 ? "" : undefined}
                style={
                  {
                    ...timing(STEP_AT[index], STEP_AT[index + 1]),
                    "--demo-step": STEP_COLORS[index],
                  } as CSSProperties
                }
              >
                {step}
              </li>
            ))}
          </ol>
          <div className={styles.demoSeats}>
            {landingMembers.map((member) => (
              <span
                key={member.name}
                className={styles.demoSeat}
                style={{ background: `var(--lp-note-${member.color})` }}
              >
                {member.initial}
              </span>
            ))}
            <span className={styles.demoAiSeat}>{demo.ai}</span>
          </div>
        </div>
        <div className={styles.demoBoard}>
          {art.issues.map((issue, index) => (
            <p
              key={issue.join("")}
              className={`${styles.demoNote} ${styles.demoIssue} ${styles[`demoIssue${index}`]}`}
              style={{
                ...timing(ISSUE_AT[index], STEP_AT[1]),
                background: `var(--lp-note-${NOTE_COLORS[index]})`,
              }}
            >
              <Phrases phrases={issue} locale={locale} />
            </p>
          ))}
          <p
            className={`${styles.demoQuestion} ${styles.demoIn}`}
            style={timing(QUESTION_AT)}
          >
            <Phrases phrases={landingCopy.flow.question} locale={locale} />
          </p>
          <div className={styles.demoIdeas}>
            {art.ideas.map((idea, index) => (
              <div key={idea.join("")} className={styles.demoIdea}>
                <div
                  className={index === CHOSEN_IDEA ? undefined : styles.demoDim}
                  style={timing(STEP_AT[4])}
                >
                  <p
                    className={`${styles.demoNote} ${styles.demoIn} ${index === AI_IDEA ? styles.aiNote : ""}`}
                    style={{
                      ...timing(IDEA_AT + index * IDEA_STEP),
                      ...(index === AI_IDEA
                        ? {}
                        : {
                            background: `var(--lp-note-${NOTE_COLORS[index % NOTE_COLORS.length]})`,
                          }),
                    }}
                  >
                    <Phrases phrases={idea} locale={locale} />
                    {VOTES[index] ? (
                      <span className={styles.demoVotes}>
                        {VOTES[index].map((voter) => {
                          const at = VOTE_AT + voteOrder++ * VOTE_STEP;
                          return (
                            <i
                              key={voter}
                              className={
                                voter === "ai"
                                  ? `${styles.demoVote} ${styles.demoAiVote}`
                                  : styles.demoVote
                              }
                              style={{
                                ...timing(at),
                                ...(voter === "ai"
                                  ? {}
                                  : { background: `var(--lp-note-${voter})` }),
                              }}
                            />
                          );
                        })}
                      </span>
                    ) : null}
                    {index === CHOSEN_IDEA ? (
                      <span
                        className={`${styles.flowStamp} ${styles.demoStamp}`}
                        style={timing(STEP_AT[4] + 0.2)}
                      >
                        {art.decided}
                      </span>
                    ) : null}
                  </p>
                </div>
                {/* 人のカーソルの名札と同じく、書いた AI の札は付箋の外に置く */}
                {index === AI_IDEA ? (
                  <span
                    className={`${styles.demoAiTag} ${styles.demoIn}`}
                    style={timing(IDEA_AT + index * IDEA_STEP + 0.15)}
                  >
                    {demo.ai}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
          {landingMembers.slice(0, 2).map((member, index) => (
            <span
              key={member.name}
              style={
                {
                  "--member-color": `var(--lp-note-${member.color})`,
                } as CSSProperties
              }
              className={`${styles.demoCursor} ${styles[`demoCursor${index}`]}`}
            >
              <MousePointer2 fill="currentColor" />
              <span className={styles.demoCursorName}>{member.name}</span>
            </span>
          ))}
        </div>
      </div>
    </LandingReplay>
  );
}
