"use client";

import { type CSSProperties, type ReactNode, useContext } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import styles from "./landing-journey.module.css";
import { JourneyNote, JourneyPartsContext } from "./landing-journey-note";
import { LandingPhrases } from "./landing-phrases";

type Point = readonly [x: number, y: number];

/** 決まる案。1 画面目の付箋と、締めの「決まった 1 枚」と同じ。 */
export const CHOSEN_IDEA = 2;
/** AI の席が書いた案（ADR 0055）。 */
const AI_IDEA = 4;
const VOTES: Record<number, { subjective: number; objective: number }> = {
  0: { subjective: 0, objective: 1 },
  2: { subjective: 2, objective: 1 },
  4: { subjective: 1, objective: 0 },
};

/** 区画の左上からの置き場所。横長の画面と縦長の画面で別に持ち、どちらを使うかは CSS が選ぶ。 */
function at(wide: Point, tall: Point): CSSProperties {
  return {
    "--wx": `${wide[0]}px`,
    "--wy": `${wide[1]}px`,
    "--tx": `${tall[0]}px`,
    "--ty": `${tall[1]}px`,
  } as CSSProperties;
}

function Placed({
  wide,
  tall,
  shown = true,
  order = 0,
  dim,
  chosen,
  className = "",
  children,
}: {
  wide: Point;
  tall: Point;
  shown?: boolean;
  /** 出す順番。1 枚ずつ書かれたように見せる。 */
  order?: number;
  dim?: boolean;
  chosen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`${styles.placed} ${className}`}
      data-in={shown || undefined}
      data-dim={dim || undefined}
      data-chosen={chosen || undefined}
      style={{ ...at(wide, tall), "--order": order } as CSSProperties}
    >
      {children}
    </div>
  );
}

export type JourneyArtProps = {
  locale: AppLocale;
  /** 付箋を出したか。盤面を旅する形では、その区画に着いてから出す。 */
  shown?: boolean;
};

/** 困りごとを出す。付箋を寄せるとグループになる。 */
export function JourneyIssueArt({
  locale,
  shown = true,
  grouped,
}: JourneyArtProps & { grouped: boolean }) {
  const parts = useContext(JourneyPartsContext);
  const { landingCopy: copy, landingMembers } = getLandingContent(locale);
  const { issues } = copy.flowStory.art;
  const notes: readonly {
    phrases: readonly string[];
    wide: Point;
    tall: Point;
  }[] = [
    { phrases: issues[0], wide: [70, 290], tall: [22, 184] },
    {
      phrases: [copy.flow.issue],
      wide: grouped ? [355, 290] : [750, 540],
      tall: grouped ? [186, 184] : [96, 432],
    },
    { phrases: issues[1], wide: [700, 262], tall: [22, 308] },
    { phrases: issues[2], wide: [1080, 380], tall: [186, 308] },
  ];
  return (
    <div aria-hidden="true" className={styles.art}>
      {/* 枠の大きさは部品が px で受け取るので、画面の形ごとに 1 つずつ置き、CSS で片方だけ見せる。 */}
      {parts && grouped ? (
        <>
          <div
            className={`${styles.group} ${styles.onlyWide}`}
            style={{ left: 50, top: 270 }}
          >
            <parts.BoardPictureGroup width={575} height={210} />
          </div>
          <div
            className={`${styles.group} ${styles.onlyTall}`}
            style={{ left: 12, top: 174 }}
          >
            <parts.BoardPictureGroup width={336} height={124} />
          </div>
        </>
      ) : null}
      {notes.map((note, index) => (
        <Placed
          key={note.phrases.join("")}
          wide={note.wide}
          tall={note.tall}
          shown={shown}
          order={index}
        >
          <JourneyNote
            id={`journey-issue-${index}`}
            kind="issue"
            phrases={note.phrases}
            locale={locale}
          />
        </Placed>
      ))}
      <p className={styles.aside} data-in={grouped || undefined}>
        <LandingPhrases phrases={copy.grouping.heading} locale={locale} />
      </p>
      {parts
        ? landingMembers.slice(0, 2).map((member, index) => (
            <Placed
              key={member.name}
              wide={
                index === 0 ? [985, 380] : grouped ? [565, 430] : [965, 680]
              }
              tall={
                index === 0 ? [158, 384] : grouped ? [288, 268] : [232, 520]
              }
              shown={shown}
              className={styles.cursor}
            >
              <parts.BoardPictureCursor
                name={member.name}
                color={index === 0 ? "yellow" : "blue"}
              />
            </Placed>
          ))
        : null}
    </div>
  );
}

/** 選んだ困りごとを、問いに変える。 */
export function JourneyQuestionArt({ locale, shown = true }: JourneyArtProps) {
  const copy = getLandingContent(locale).landingCopy;
  return (
    <div aria-hidden="true" className={styles.art}>
      <Placed wide={[80, 390]} tall={[24, 150]}>
        <JourneyNote
          id="journey-question-from"
          kind="issue"
          phrases={copy.flowStory.art.issues[2]}
          locale={locale}
          decided="stamp"
        />
      </Placed>
      <svg aria-hidden="true" className={styles.arrow} viewBox="0 0 120 60">
        <path d="M4 30 H108 M84 8 L108 30 L84 52" />
      </svg>
      <Placed wide={[555, 300]} tall={[34, 296]} shown={shown}>
        <JourneyNote
          id="journey-question"
          kind="question"
          phrases={copy.flow.question}
          locale={locale}
          className={styles.question}
        />
      </Placed>
    </div>
  );
}

/** 案を広げ、票を入れ、1 つに決める。同じ付箋のまま進む。 */
export function JourneyIdeaArt({
  locale,
  shown = true,
  voted,
  decided,
}: JourneyArtProps & { voted: boolean; decided: boolean }) {
  const { ideas } = getLandingContent(locale).landingCopy.flowStory.art;
  return (
    <div aria-hidden="true" className={styles.art}>
      {ideas.map((phrases, index) => {
        const chosen = decided && index === CHOSEN_IDEA;
        return (
          <Placed
            key={phrases.join("")}
            wide={
              chosen
                ? [545, 350]
                : [100 + (index % 3) * 420, 280 + Math.floor(index / 3) * 246]
            }
            tall={
              chosen
                ? [88, 256]
                : [22 + (index % 2) * 164, 152 + Math.floor(index / 2) * 128]
            }
            shown={shown}
            order={index}
            dim={decided && !chosen}
            chosen={chosen}
          >
            <JourneyNote
              id={`journey-idea-${index}`}
              kind="idea"
              phrases={phrases}
              locale={locale}
              ai={index === AI_IDEA}
              decided={chosen && "frame"}
              votes={voted ? VOTES[index] : undefined}
              className={styles.idea}
            />
          </Placed>
        );
      })}
    </div>
  );
}
