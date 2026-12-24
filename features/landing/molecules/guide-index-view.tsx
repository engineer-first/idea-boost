import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import {
  guideHeadingClass,
  guideLeadClass,
  guideStartClass,
  guideStartTextClass,
  guideTextClass,
  guideTitleClass,
} from "../logic/article-text-styles";
import { GUIDE_INDEX, GUIDE_UI, getGuides } from "../logic/guide-content";
import {
  GUIDES_PATHS,
  getGuideIndexStructuredData,
  guidePath,
} from "../logic/guide-metadata";
import { getLandingEntry } from "../logic/landing-entry";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { landingLinkClass } from "../logic/landing-styles";
import { getIndexVideos, TEAM_YOUTUBE_CHANNEL_URL } from "../logic/team-videos";
import { GuidePage } from "./guide-page";
import { GuideVideoRows } from "./guide-video-rows";
import { StructuredDataScript } from "./structured-data-script";

/** 解説の一覧（/guides・/en/guides）。 */
export function GuideIndexView({ locale }: { locale: AppLocale }) {
  const index = GUIDE_INDEX[locale];
  const other: AppLocale = locale === "ja" ? "en" : "ja";
  const ui = GUIDE_UI[locale].videos;
  const entry = getLandingEntry(false, undefined, locale);
  const { videos, shorts } = getIndexVideos();
  return (
    <GuidePage locale={locale} alternateHref={GUIDES_PATHS[other]} showStart>
      <StructuredDataScript data={getGuideIndexStructuredData(locale)} />
      <h1 className={guideTitleClass}>{index.heading}</h1>
      <p className={`mt-4 ${guideLeadClass}`}>{index.description}</p>
      <ul className="mt-10">
        {getGuides(locale).map((guide) => (
          <li
            key={guide.slug}
            className="group relative -mx-5 rounded-2xl p-5 hover:bg-[var(--lp-paper)]"
          >
            <h2 className="text-lg font-bold leading-normal sm:text-xl sm:leading-normal">
              <Link
                href={guidePath(guide.slug, locale)}
                // 説明まで含めた 1 件のどこを押しても開く。
                className="underline-offset-4 after:absolute after:inset-0 after:rounded-2xl after:content-[''] hover:text-[var(--lp-accent-hover)] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-[var(--lp-accent)] group-hover:underline"
              >
                {guide.heading}
              </Link>
            </h2>
            <p className="mt-2 text-base leading-7 text-[var(--lp-body)]">
              {guide.description}
            </p>
          </li>
        ))}
      </ul>
      <section aria-labelledby="videos" className="mt-16 space-y-4">
        <h2 id="videos" className={guideHeadingClass}>
          {ui.indexHeading}
        </h2>
        <p className={guideTextClass}>{ui.indexDescription}</p>
        <GuideVideoRows videos={[...videos, ...shorts]} locale={locale} />
        <p>
          <a
            href={TEAM_YOUTUBE_CHANNEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={landingLinkClass}
          >
            {ui.channel}
          </a>
        </p>
      </section>
      <div className="mt-20 rounded-3xl bg-[var(--lp-soft)] px-5 py-12 text-center sm:px-6 sm:py-16">
        <p className={guideStartTextClass}>
          {GUIDE_UI[locale].start.description}
        </p>
        <Link
          href={entry.href}
          prefetch={landingLinkPrefetch(entry.href)}
          className={guideStartClass}
          data-analytics-cta="guide-index-start"
        >
          {entry.label}
        </Link>
      </div>
    </GuidePage>
  );
}
