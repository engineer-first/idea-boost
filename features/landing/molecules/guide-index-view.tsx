import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDE_INDEX, GUIDE_UI, getGuides } from "../logic/guide-content";
import {
  GUIDES_PATHS,
  getGuideIndexStructuredData,
  guidePath,
} from "../logic/guide-metadata";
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
  const { videos, shorts } = getIndexVideos();
  return (
    <GuidePage locale={locale} alternateHref={GUIDES_PATHS[other]} showStart>
      <StructuredDataScript data={getGuideIndexStructuredData(locale)} />
      <h1 className="text-balance text-2xl font-bold [word-break:auto-phrase] leading-snug sm:text-3xl">
        {index.heading}
      </h1>
      <p className="mt-4 text-base leading-8">{index.description}</p>
      <ul className="mt-10 space-y-6">
        {getGuides(locale).map((guide) => (
          <li
            key={guide.slug}
            className="rounded-xl border border-[var(--lp-line)] bg-[var(--lp-paper)] px-5 py-4"
          >
            <h2 className="text-lg font-bold leading-snug">
              <Link
                href={guidePath(guide.slug, locale)}
                className={landingLinkClass}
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
        <h2 id="videos" className="text-xl font-bold leading-snug sm:text-2xl">
          {ui.indexHeading}
        </h2>
        <p className="text-base leading-8">{ui.indexDescription}</p>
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
    </GuidePage>
  );
}
