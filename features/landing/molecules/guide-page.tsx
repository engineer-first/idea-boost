import Image from "next/image";
import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDE_UI } from "../logic/guide-content";
import { LANDING_PATHS } from "../logic/landing-metadata";
import { landingLinkClass } from "../logic/landing-styles";
import styles from "./landing.module.css";
import { LandingSiteNav } from "./landing-site-nav";

type GuidePageProps = {
  locale: AppLocale;
  /** 同じページの別の言語版。あれば見出しの右に言語の切り替えを出す。 */
  alternateHref?: string;
  children: React.ReactNode;
};

/** 解説ページの共通の枠。LP と同じ色とブランドの見出し・フッターで、本文は読みやすい幅に収める。 */
export function GuidePage({ locale, alternateHref, children }: GuidePageProps) {
  const other: AppLocale = locale === "ja" ? "en" : "ja";
  return (
    <main
      lang={locale}
      className={`${styles.theme} min-h-0 flex-1 overflow-y-auto bg-[var(--lp-surface)] text-[var(--lp-ink)] selection:bg-[var(--lp-tint)] [color-scheme:light]`}
    >
      <header className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-6 py-3">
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
          Idea Boost
        </Link>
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
      </header>
      <div className="mx-auto max-w-3xl px-6 pb-20 pt-4">{children}</div>
      <footer className="border-t border-[var(--lp-line)]">
        <div className="mx-auto max-w-3xl px-6 py-10">
          <LandingSiteNav locale={locale} />
        </div>
      </footer>
    </main>
  );
}
