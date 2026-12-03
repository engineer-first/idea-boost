import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDE_AUTHOR, GUIDE_AUTHOR_LINKS } from "../logic/guide-author";
import {
  landingHeadingClass,
  landingLinkClass,
  landingSectionClass,
} from "../logic/landing-styles";
import styles from "./landing.module.css";

const HEADING: Record<AppLocale, string> = {
  ja: "つくっている人",
  en: "Who builds Idea Boost",
};

/**
 * /about に置く書き手（解説ページの書き手と同じ人）の紹介。載せるのは名前・肩書き・経歴・
 * 公開アカウントだけ（guide-author.ts）。
 */
export function LandingAuthorSection({ locale }: { locale: AppLocale }) {
  const author = GUIDE_AUTHOR[locale];
  return (
    <section
      className={`${styles.theme} ${landingSectionClass}`}
      aria-labelledby="landing-author"
    >
      <h2 id="landing-author" className={landingHeadingClass}>
        <span className={styles.marker}>{HEADING[locale]}</span>
      </h2>
      <div className="mt-6 max-w-3xl space-y-2 text-base leading-8 sm:text-lg">
        <p className="font-semibold">
          {author.name}
          <span className="ml-3 text-base font-normal text-[var(--lp-body)]">
            {author.jobTitle}
          </span>
        </p>
        <p className="text-[var(--lp-body)]">{author.bio}</p>
        <ul className="flex flex-wrap gap-x-8">
          {GUIDE_AUTHOR_LINKS.map((link) => (
            <li key={link.url}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener author"
                className={landingLinkClass}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
