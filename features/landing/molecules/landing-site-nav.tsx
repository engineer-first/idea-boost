import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDES_PATHS } from "../logic/guide-metadata";
import { getLandingContent } from "../logic/landing-content";
import { LANDING_CONTACT_URL } from "../logic/landing-copy";
import { ABOUT_PATHS } from "../logic/landing-metadata";
import { landingLinkClass } from "../logic/landing-styles";
import { TEAM_CHANNELS } from "../logic/team-channels";

// フッターは1ページに1つなので固定の id でよい。
const TEAM_CHANNELS_HEADING_ID = "landing-team-channels";

/**
 * LP と解説ページのフッターに置くサイト情報のリンク。
 * 検索エンジンがどのページからも解説の一覧へたどれるよう、通常の a 要素で出す。
 * その下に、運営チームの記事・動画の発信先を控えめに並べる。公式の発信先なので nofollow は付けない。
 */
export function LandingSiteNav({ locale }: { locale: AppLocale }) {
  const copy = getLandingContent(locale).landingCopy;
  return (
    <div className="space-y-4">
      <nav aria-label={copy.footerNav}>
        <ul className="flex flex-wrap gap-x-8 gap-y-2">
          <li>
            <Link
              href={GUIDES_PATHS[locale]}
              hrefLang={locale}
              className={landingLinkClass}
            >
              {copy.guides}
            </Link>
          </li>
          <li>
            <Link href={ABOUT_PATHS[locale]} className={landingLinkClass}>
              {copy.aboutPage}
            </Link>
          </li>
          <li>
            <Link href="/privacy" className={landingLinkClass}>
              {copy.privacy}
            </Link>
          </li>
          <li>
            <Link href="/terms" className={landingLinkClass}>
              {copy.terms}
            </Link>
          </li>
          <li>
            <Link href="/security" className={landingLinkClass}>
              {copy.security}
            </Link>
          </li>
          <li>
            <a
              href={LANDING_CONTACT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={landingLinkClass}
            >
              {copy.contact}
            </a>
          </li>
        </ul>
      </nav>
      <nav
        aria-labelledby={TEAM_CHANNELS_HEADING_ID}
        className="flex flex-wrap items-center gap-x-6 text-sm text-[var(--lp-body)]"
      >
        <span id={TEAM_CHANNELS_HEADING_ID}>{copy.teamChannels}</span>
        <ul className="flex flex-wrap gap-x-6">
          {TEAM_CHANNELS.map((channel) => (
            <li key={channel.url}>
              <a
                href={channel.url}
                target="_blank"
                rel="noopener"
                className={`${landingLinkClass} text-sm`}
              >
                {channel.name}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
