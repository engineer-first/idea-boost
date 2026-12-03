import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import { getGuide } from "../logic/guide-content";
import { guidePath } from "../logic/guide-metadata";
import { getLandingContent } from "../logic/landing-content";
import { landingLinkClass } from "../logic/landing-styles";

/** トップから案内する解説。その言語の版があるものだけ、この順に出す。 */
const FEATURED_GUIDE_SLUGS = [
  "hackathon-idea",
  "how-might-we",
  "idea-voting",
  "online-brainstorming-tools",
] as const;

// フッターは1ページに1つなので固定の id でよい。
const HEADING_ID = "landing-popular-guides";

/**
 * LP のフッターに置く、よく読まれる解説へのリンク。LP の流れを崩さないよう、フッターの運営チームの発信と同じ控えめな形で出し、
 * 検索エンジンがトップから各解説へたどれるよう、記事の見出しを文言にした通常の a 要素で出す。
 */
export function LandingPopularGuides({ locale }: { locale: AppLocale }) {
  const copy = getLandingContent(locale).landingCopy;
  const guides = FEATURED_GUIDE_SLUGS.flatMap((slug) => {
    const guide = getGuide(slug, locale);
    return guide ? [guide] : [];
  });
  if (guides.length === 0) return null;
  return (
    <nav
      aria-labelledby={HEADING_ID}
      className="flex flex-wrap items-center gap-x-6 text-sm text-[var(--lp-body)]"
    >
      <h2 id={HEADING_ID} className="text-sm font-normal">
        {copy.popularGuides}
      </h2>
      <ul className="flex flex-wrap gap-x-6">
        {guides.map((guide) => (
          <li key={guide.slug}>
            <Link
              href={guidePath(guide.slug, locale)}
              hrefLang={locale}
              className={`${landingLinkClass} text-sm`}
            >
              {guide.heading}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
