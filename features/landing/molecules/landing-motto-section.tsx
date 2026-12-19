import Image from "next/image";
import { NextIntlClientProvider } from "next-intl";
import type { AppLocale } from "@/lib/i18n/locale";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { getLandingContent } from "../logic/landing-content";
import styles from "./landing-motto.module.css";
import { LandingMottoGrid } from "./landing-motto-grid";

/**
 * 実演に使うルームの部品が読む文言だけを渡す。画面全体の文言はブラウザの言語で決まるので、
 * 日本語のブラウザで /en を開いても、部品の文言がページの言語にそろうようにする。
 */
function roomMessages(locale: AppLocale) {
  const app = locale === "ja" ? appJa : appEn;
  return {
    app: {
      boardLocation: app.boardLocation,
      boardReaction: app.boardReaction,
      boardSample: app.boardSample,
      boardStickyNote: app.boardStickyNote,
    },
  };
}

// 紙を持つキャラクター。見出しの最後の言葉を 1 文字ずつ持たせる。
const HOLDERS = ["a", "b", "c"] as const;

/**
 * Idea Boost のモットー。6 つの流儀を、動く盤面・やり方・それが防ぐ問題の組で並べる。
 * 載せるのはアプリが実際にそう動く物だけ。
 */
export function LandingMottoSection({ locale = "ja" }: { locale?: AppLocale }) {
  const { motto } = getLandingContent(locale).landingCopy;
  return (
    <section className={styles.band} aria-labelledby="landing-motto">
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
        <NextIntlClientProvider locale={locale} messages={roomMessages(locale)}>
          <LandingMottoGrid items={motto.items} />
        </NextIntlClientProvider>
      </div>
    </section>
  );
}
