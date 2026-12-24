import Image from "next/image";
import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDE_UI } from "../logic/guide-content";
import { getLandingEntry } from "../logic/landing-entry";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { LANDING_PATHS } from "../logic/landing-metadata";
import {
  landingHeaderCtaClass,
  landingLinkClass,
} from "../logic/landing-styles";
import styles from "./landing.module.css";
import { LandingSiteNav } from "./landing-site-nav";

type GuidePageProps = {
  locale: AppLocale;
  /** 同じページの別の言語版。あれば見出しの右に言語の切り替えを出す。 */
  alternateHref?: string;
  /**
   * 上の帯に LP と同じ始めるボタンを出す。検索から解説に来た人は末尾まで読まずに離れやすいので、
   * 解説と一覧で読み始める前から始められるようにする。本文に始めるボタンがある /about では出さない。
   */
  showStart?: boolean;
  children: React.ReactNode;
};

/** 解説ページの共通の枠。LP と同じ色とブランドの見出し・フッターで、本文は読みやすい幅に収める。 */
export function GuidePage({
  locale,
  alternateHref,
  showStart = false,
  children,
}: GuidePageProps) {
  const other: AppLocale = locale === "ja" ? "en" : "ja";
  // 解説は静的に作るので、ログインの有無によらずログイン画面を経てホームへ進む（末尾のボタンと同じ）。
  const entry = getLandingEntry(false, undefined, locale);
  // 解説は 1 行を 40 字前後（680px）に収め、上の帯とフッターも同じ幅にそろえる。
  const width = showStart ? "max-w-[728px]" : "max-w-3xl";
  return (
    <main
      lang={locale}
      className={`${styles.theme} min-h-0 flex-1 overflow-y-auto bg-[var(--lp-surface)] text-[var(--lp-ink)] selection:bg-[var(--lp-tint)] [color-scheme:light]`}
    >
      <header
        className={`mx-auto flex ${width} items-center justify-between gap-4 px-6 py-3`}
      >
        <Link
          href={LANDING_PATHS[locale]}
          className="inline-flex min-h-11 items-center gap-2 text-lg font-bold tracking-tight text-[var(--lp-accent)]"
        >
          <Image
            src="/brand/ideaboost-icon-96.png"
            width={32}
            height={32}
            alt=""
            unoptimized
          />
          {/* スマホ幅では始めるボタンと言語の切り替えを 1 行に収めるため、名前は読み上げだけに残す（すぐ下のパンくずにも出る）。 */}
          <span className={showStart ? "max-sm:sr-only" : undefined}>
            Idea Boost
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-4 whitespace-nowrap">
          {alternateHref ? (
            <Link
              href={alternateHref}
              hrefLang={other}
              lang={other}
              className={`${landingLinkClass} text-sm`}
            >
              {GUIDE_UI[locale].language}
            </Link>
          ) : null}
          {showStart ? (
            <Link
              href={entry.href}
              prefetch={landingLinkPrefetch(entry.href)}
              className={landingHeaderCtaClass}
              data-analytics-cta="guide-header"
            >
              {entry.label}
            </Link>
          ) : null}
        </div>
      </header>
      <div className={`mx-auto ${width} px-6 pb-20 pt-4`}>{children}</div>
      <footer className="border-t border-[var(--lp-line)]">
        <div className={`mx-auto ${width} px-6 py-10`}>
          <LandingSiteNav locale={locale} />
        </div>
      </footer>
    </main>
  );
}
