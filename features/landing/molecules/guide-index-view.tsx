import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDE_INDEX, getGuides } from "../logic/guide-content";
import {
  GUIDES_PATHS,
  getGuideIndexStructuredData,
  guidePath,
} from "../logic/guide-metadata";
import { serializeStructuredData } from "../logic/landing-structured-data";
import { landingLinkClass } from "../logic/landing-styles";
import { GuidePage } from "./guide-page";

/** 解説の一覧（/guides・/en/guides）。 */
export function GuideIndexView({ locale }: { locale: AppLocale }) {
  const index = GUIDE_INDEX[locale];
  const other: AppLocale = locale === "ja" ? "en" : "ja";
  return (
    <GuidePage locale={locale} alternateHref={GUIDES_PATHS[other]}>
      <script
        type="application/ld+json"
        // 自前の固定文言だけを、< を逃がした JSON で埋め込む（Next.js の JSON-LD ガイドの形）。
        // biome-ignore lint/security/noDangerouslySetInnerHtml: 構造化データは実行しない JSON
        dangerouslySetInnerHTML={{
          __html: serializeStructuredData(getGuideIndexStructuredData(locale)),
        }}
      />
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
    </GuidePage>
  );
}
