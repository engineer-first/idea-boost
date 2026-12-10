import { MousePointer2 } from "lucide-react";
import Image from "next/image";
import { type CSSProperties, Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { landingPaperStyle } from "../logic/landing-styles";
import styles from "./landing.module.css";

const NOTE_COLORS = ["blue", "pink", "yellow"] as const;

/**
 * 1 画面目のボードの飾り。仲間が困りごとの付箋を出し、カーソルが動く。
 * 付箋に名前は入れない（カーソルにだけ名前を出す）。動きは CSS だけで、reduced-motion では止まった最後の形を見せる。
 */
export function LandingHeroBoard({ locale = "ja" }: { locale?: AppLocale }) {
  const { landingMoodCharacters, landingHeroNotes, landingMembers } =
    getLandingContent(locale);
  return (
    <div
      style={landingPaperStyle}
      className={styles.heroBoard}
      aria-hidden="true"
      data-testid="landing-hero-board"
    >
      {/* 奥行きの層。スクロールで中（付箋）と手前（カーソル）をわずかに違う速さで動かす */}
      <div className={styles.heroLayerMid}>
        {landingMoodCharacters.map((character) => (
          <div
            key={character.id}
            className={`${styles.heroCharacter} ${styles[`heroCharacter${character.id}`]}`}
          >
            <Image
              src={`/landing/mood-${character.id}.webp`}
              width={400}
              height={400}
              alt=""
              unoptimized
              // 狭い画面と /en では見出しより大きく描かれ LCP の要素になるので、遅らせずに読む
              loading="eager"
              fetchPriority="high"
            />
            <span className={styles.heroCharacterText}>
              {character.text.map((line, index) => (
                <Fragment key={line}>
                  {locale === "en" && index > 0 ? " " : null}
                  <span>{line}</span>
                </Fragment>
              ))}
            </span>
          </div>
        ))}
        {landingHeroNotes.map((note, index) => (
          <p
            key={note.join("")}
            style={{
              backgroundColor: `var(--lp-note-${NOTE_COLORS[index % NOTE_COLORS.length]})`,
            }}
            className={`${styles.heroNote} ${styles[`heroNote${index}`]}`}
          >
            {note.map((phrase, phraseIndex) => (
              <Fragment key={phrase}>
                {locale === "en" && phraseIndex > 0 ? " " : null}
                <span className="inline-block">{phrase}</span>
              </Fragment>
            ))}
          </p>
        ))}
      </div>
      <div className={styles.heroLayerFront}>
        {landingMembers.slice(0, 2).map((member, index) => (
          <span
            key={member.name}
            style={
              {
                "--member-color": `var(--lp-note-${member.color})`,
              } as CSSProperties
            }
            className={`${styles.heroCursor} ${styles[`heroCursor${index}`]}`}
          >
            <MousePointer2 fill="currentColor" />
            <span className={styles.heroCursorName}>{member.name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
