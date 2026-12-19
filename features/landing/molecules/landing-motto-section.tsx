import { NextIntlClientProvider } from "next-intl";
import { Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { getLandingContent } from "../logic/landing-content";
import styles from "./landing-motto.module.css";
import { LandingMottoList } from "./landing-motto-list";

/**
 * 実演に使うルームの部品が読む文言だけを渡す。画面全体の文言はブラウザの言語で決まるので、
 * 日本語のブラウザで /en を開いても、部品の文言がページの言語にそろうようにする。
 */
function roomMessages(locale: AppLocale) {
  const app = locale === "ja" ? appJa : appEn;
  return {
    app: {
      boardAdvanceNotice: app.boardAdvanceNotice,
      boardLocation: app.boardLocation,
      boardReaction: app.boardReaction,
      boardSample: app.boardSample,
      boardStickyNote: app.boardStickyNote,
    },
  };
}

/**
 * Idea Boost のモットー。大きな一言の下で、流儀を 1 つずつ、短い見出しと動く盤面で見せる。
 * 載せるのはアプリが実際にそう動く物だけ（書く間は自分だけ・票に名前が出ない・時間で次へ進む）。
 */
export function LandingMottoSection({ locale = "ja" }: { locale?: AppLocale }) {
  const { motto, features } = getLandingContent(locale).landingCopy;
  return (
    <section className={styles.band} aria-labelledby="landing-motto">
      <div className={styles.inner}>
        <p className={styles.label}>{motto.label}</p>
        <h2 id="landing-motto" className={styles.heading}>
          {motto.heading.map((phrase, index) => (
            <Fragment key={phrase}>
              {locale === "en" && index > 0 ? " " : null}
              <span className={styles.phrase}>{phrase}</span>
            </Fragment>
          ))}
        </h2>
        <NextIntlClientProvider locale={locale} messages={roomMessages(locale)}>
          <LandingMottoList
            label={motto.label}
            items={motto.items}
            voting={features.demo.voting}
            revealed={features.demo.revealed}
          />
        </NextIntlClientProvider>
      </div>
    </section>
  );
}
