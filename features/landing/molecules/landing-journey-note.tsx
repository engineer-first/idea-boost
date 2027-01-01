"use client";

import { useTranslations } from "next-intl";
import { type CSSProperties, createContext, useContext } from "react";
import type { NoteColor } from "@/contracts/room-protocol";
import type { AppLocale } from "@/lib/i18n/locale";
import { getPaperShadow } from "@/lib/paper-shadow";
import type { JourneyParts } from "./landing-demos";
import styles from "./landing-journey.module.css";
import { LandingPhrases } from "./landing-phrases";

/** 読み終えたルームの部品。まだなら null で、同じ大きさの紙を代わりに見せる。 */
export const JourneyPartsContext = createContext<JourneyParts | null>(null);

/** 課題は黄、問いは桃、アイデアは黄緑。区画の地の色とそろえる。 */
const COLORS = {
  issue: { note: "yellow", paper: "var(--lp-note-yellow)" },
  question: { note: "pink", paper: "var(--lp-note-pink)" },
  idea: { note: "cyan", paper: "var(--lp-note-green)" },
} as const satisfies Record<string, { note: NoteColor; paper: string }>;

export type JourneyNoteProps = {
  id: string;
  kind: keyof typeof COLORS;
  phrases: readonly string[];
  locale: AppLocale;
  ai?: boolean;
  decided?: "frame" | "stamp" | false;
  largeStamp?: boolean;
  votes?: { subjective: number; objective: number };
  className?: string;
};

/**
 * 盤面の付箋。大きさと文字は CSS の --note-w・--note-h・--note-size で決める。
 * 最初の表示と JavaScript が動かない環境では紙を見せ、ルームの部品が届いたら本物の付箋に替える。
 */
export function JourneyNote({
  id,
  kind,
  phrases,
  locale,
  ai = false,
  decided = false,
  largeStamp,
  votes,
  className = "",
}: JourneyNoteProps) {
  const parts = useContext(JourneyPartsContext);
  const t = useTranslations("app.boardStickyNote");
  const text = (
    <span>
      <LandingPhrases phrases={phrases} locale={locale} />
    </span>
  );
  if (parts)
    return (
      <parts.BoardPictureNote
        id={id}
        color={COLORS[kind].note}
        aiAuthored={ai}
        decided={decided}
        largeStamp={largeStamp}
        votes={votes}
        className={`${styles.note} ${className}`}
        style={{ width: "var(--note-w)", height: "var(--note-h)" }}
      >
        {text}
      </parts.BoardPictureNote>
    );
  return (
    <p
      className={`${styles.note} ${styles.paper} ${className}`}
      data-ai={ai || undefined}
      style={
        {
          "--paper": COLORS[kind].paper,
          boxShadow: getPaperShadow(id),
        } as CSSProperties
      }
    >
      {text}
      {decided ? (
        <span className={styles.stamp} data-large={largeStamp || undefined}>
          {t("decision")}
        </span>
      ) : null}
    </p>
  );
}
