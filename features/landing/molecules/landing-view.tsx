import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { LOGGED_IN_LANDING_PATHS } from "@/lib/landing-path";
import { getLandingContent } from "../logic/landing-content";
import type { LandingEntry } from "../logic/landing-entry";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { LANDING_PATHS } from "../logic/landing-metadata";
import { getLandingStructuredData } from "../logic/landing-structured-data";
import {
  landingCtaClass,
  landingHeaderCtaClass,
  landingHeadingClass,
  landingLinkClass,
} from "../logic/landing-styles";
import type { LandingVariant } from "../logic/landing-variants";
import styles from "./landing.module.css";
import { LandingBackgroundSection } from "./landing-background-section";
import { LandingDecidedNote } from "./landing-decided-note";
import { LandingFaqSection } from "./landing-faq-section";
import { LandingFlowDetails } from "./landing-flow-details";
import { LandingGroupingSection } from "./landing-grouping-section";
import { LandingHeaderCodeEntry } from "./landing-header-code-entry";
import { LandingHeroSection } from "./landing-hero-section";
import { LandingJourney } from "./landing-journey";
import { LandingMottoSection } from "./landing-motto-section";
import { LandingOutcomesSection } from "./landing-outcomes-section";
import { LandingPopularGuides } from "./landing-popular-guides";
import { LandingRoomMessages } from "./landing-room-messages";
import { LandingSectionAnalytics } from "./landing-section-analytics";
import { LandingSiteNav } from "./landing-site-nav";
import { LandingWhySection } from "./landing-why-section";
import { StructuredDataScript } from "./structured-data-script";

export type LandingViewProps = {
  isLoggedIn: boolean;
  entry: LandingEntry;
  locale: AppLocale;
  /** ブラウザが望む言語。表示中と違うときだけ、その言語の版への案内を出す。 */
  browserLocale?: AppLocale;
  /** A/B テストで見せる変種（features/landing/logic/landing-variants.ts）。無ければ今の LP。 */
  variant?: LandingVariant | null;
};

export function LandingView({
  isLoggedIn,
  entry,
  locale,
  browserLocale = locale,
  variant,
}: LandingViewProps) {
  const copy = getLandingContent(locale).landingCopy;
  const otherLanguage =
    browserLocale === locale
      ? null
      : {
          locale: browserLocale,
          href: (isLoggedIn ? LOGGED_IN_LANDING_PATHS : LANDING_PATHS)[
            browserLocale
          ],
          label: getLandingContent(browserLocale).landingCopy.languageVersion,
        };
  return (
    <main
      lang={locale}
      className={`${styles.theme} min-h-0 flex-1 overflow-y-auto scroll-pt-20 bg-[var(--lp-surface)] text-[var(--lp-ink)] selection:bg-[var(--lp-tint)] [color-scheme:light]`}
      data-testid="landing-scroll"
    >
      <StructuredDataScript data={getLandingStructuredData(locale)} />
      {/* スクロールしても上に残し、どこからでも始められるようにする（参考 LP の多くが上の固定ヘッダーに始めるボタンを置く）。 */}
      <header className={styles.siteHeader}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-10">
          <p className="flex shrink-0 items-center gap-2 whitespace-nowrap text-lg font-bold tracking-tight text-[var(--lp-accent)]">
            <Image
              src="/brand/ideaboost-icon-96.png"
              width={32}
              height={32}
              alt=""
              unoptimized
            />
            {/* 狭い画面では右のリンクとボタンを 1 行に収めるため、名前を読み上げだけに残しアイコンで示す。
                言語の切り替えか「コードで参加」も並ぶときは 440px 以下、並ばないときは 380px 未満で隠す */}
            <span
              className={
                otherLanguage || entry.showCodeEntry
                  ? "max-[440px]:sr-only"
                  : "max-[380px]:sr-only"
              }
            >
              {copy.brand}
            </span>
          </p>
          <div className="flex shrink-0 items-center gap-3 whitespace-nowrap sm:gap-6">
            {otherLanguage && (
              <Link
                href={otherLanguage.href}
                hrefLang={otherLanguage.locale}
                lang={otherLanguage.locale}
                className={`${landingLinkClass} max-sm:text-sm`}
              >
                {otherLanguage.label}
              </Link>
            )}
            {/* 招待コードの参加は 1 画面目からヘッダーへ移した。押すと入力が出る。 */}
            {!isLoggedIn && entry.showCodeEntry && (
              <LandingHeaderCodeEntry locale={locale} />
            )}
            {/* ログイン中は共通ヘッダーを出さないので、ここからホームへ戻れるようにする。 */}
            {isLoggedIn ? (
              <Link
                href="/home"
                className={landingLinkClass}
                data-analytics-cta="header-home"
              >
                {copy.home}
              </Link>
            ) : (
              // スマホ幅では 1 行に収めるため隠す。行き先は始めるボタンと同じログイン画面。
              <Link
                href={entry.loginHref}
                prefetch={landingLinkPrefetch(entry.loginHref)}
                className={`${landingLinkClass} ${entry.showCodeEntry ? "max-sm:hidden" : ""}`}
                data-analytics-cta="header-login"
              >
                {copy.login}
              </Link>
            )}
            {/* 招待・戻り先の文脈はボタンの文言が長く、行き先もヒーローで示しているので通常開始だけに置く。 */}
            {!isLoggedIn && entry.showCodeEntry && (
              <Link
                href={entry.href}
                prefetch={landingLinkPrefetch(entry.href)}
                className={landingHeaderCtaClass}
                data-analytics-cta="header"
              >
                {entry.label}
              </Link>
            )}
          </div>
        </div>
      </header>
      {/* 上から 3 つの役目で読む（2026-12 の刷新を 2027-01-01 に組み替え）。
          1. 1 枚の盤面で、困りごとから決定までの進め方を通して見せる。
          2. 起きがちな困りごとと、それへの工夫・裏づけで納得してもらう。1 と同じ話が出てもよい。
          3. 始めるボタン。 */}
      <LandingRoomMessages locale={locale}>
        <LandingJourney
          locale={locale}
          entry={entry}
          heading={variant?.hero?.heading}
          hero={
            <LandingHeroSection
              locale={locale}
              entry={entry}
              heroCopy={variant?.hero}
              videoEntry={variant?.videoEntry}
            />
          }
        />
      </LandingRoomMessages>
      {/* 節ごとに地の色を変えて、画面の端まで塗る（盤面 → 淡い地のモットー → 濃い青のグループ分け → 淡い黄の「なぜ」 → 空色 → 薄紫 → 白 → 締めの黄） */}
      <LandingMottoSection locale={locale} />
      <LandingGroupingSection locale={locale} />
      <LandingWhySection locale={locale} />
      <LandingOutcomesSection locale={locale} />
      <LandingBackgroundSection locale={locale} />
      <div className="mx-auto max-w-6xl px-6 sm:px-10">
        <LandingFaqSection locale={locale} />
        <LandingFlowDetails locale={locale} entry={entry} />
      </div>
      <footer>
        <div className={styles.closingBand} data-analytics-section="closing">
          <div className={styles.closingInner}>
            <div>
              <h2 className={`${landingHeadingClass} mb-6`}>
                {copy.closing.map((phrase, index) => (
                  <Fragment key={phrase}>
                    {locale === "en" && index > 0 ? " " : null}
                    <span className="block">{phrase}</span>
                  </Fragment>
                ))}
              </h2>
              <div className={styles.closingAction}>
                <Link
                  href={entry.href}
                  prefetch={landingLinkPrefetch(entry.href)}
                  className={landingCtaClass}
                  data-analytics-cta="closing"
                >
                  {entry.label}
                </Link>
                {/* B の終わりで決まった 1 枚を、もう一度ここで見せて締める（飾りなので読み上げない） */}
                <span aria-hidden="true" className={styles.closingDecided}>
                  <LandingDecidedNote
                    className={styles.closingNote}
                    locale={locale}
                  />
                </span>
              </div>
            </div>
            <Image
              className={styles.celebration}
              src="/landing/mood-e.webp"
              width={800}
              height={533}
              alt=""
              aria-hidden="true"
              unoptimized
            />
            <i className={styles.moodTriangle} aria-hidden="true" />
            <i className={styles.moodArc} aria-hidden="true" />
          </div>
        </div>
        <div className="mx-auto max-w-6xl space-y-4 px-6 py-10 sm:px-10">
          <LandingSiteNav locale={locale} />
          <LandingPopularGuides locale={locale} />
          <p className="max-w-3xl pt-2 text-xs leading-6 text-[var(--lp-body)]">
            {copy.disclaimer}
          </p>
        </div>
      </footer>
      <LandingSectionAnalytics />
    </main>
  );
}
