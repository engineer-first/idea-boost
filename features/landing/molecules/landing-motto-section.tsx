import Image from "next/image";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import styles from "./landing-demo.module.css";
import { LandingDemoCard } from "./landing-demo-card";
import { LandingRoomMessages } from "./landing-room-messages";

// 紙を持つキャラクター。見出しの最後の言葉を 1 文字ずつ持たせる。
const HOLDERS = ["a", "b", "c"] as const;
/** 文言（motto.items）と同じ順番。 */
const KINDS = ["write", "react", "vote"] as const;

/**
 * Idea Boost のモットー。「声の大きい人に流されない」につながる流儀だけを、動く盤面と組で並べる。
 * 載せるのはアプリが実際にそう動く物だけ。
 */
export function LandingMottoSection({ locale = "ja" }: { locale?: AppLocale }) {
  const { motto } = getLandingContent(locale).landingCopy;
  return (
    <section
      className={styles.band}
      aria-labelledby="landing-motto"
      data-analytics-section="motto"
    >
      <div className={styles.inner}>
        <h2
          id="landing-motto"
          className={styles.heading}
          aria-label={`${motto.heading.lead}${motto.heading.word}`}
        >
          {motto.heading.lead}
          <span className={styles.word}>
            {Array.from(motto.heading.word, (letter, index) => {
              const holder = HOLDERS[index % HOLDERS.length];
              return (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: 同じ文字が並ぶことがあり、順番が鍵。
                  key={index}
                  className={styles.holder}
                  data-holder={holder}
                >
                  <Image
                    src={`/landing/mood-${holder}.webp`}
                    width={400}
                    height={400}
                    alt=""
                    unoptimized
                  />
                  <span className={styles.letter}>{letter}</span>
                </span>
              );
            })}
          </span>
        </h2>
        <p className={styles.theme}>{motto.theme}</p>
        <LandingRoomMessages locale={locale}>
          <ul className={styles.grid}>
            {motto.items.map((item, index) => (
              <LandingDemoCard
                key={item.title}
                kind={KINDS[index]}
                item={item}
              />
            ))}
          </ul>
        </LandingRoomMessages>
      </div>
    </section>
  );
}
