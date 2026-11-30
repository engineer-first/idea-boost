import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDES_PATHS } from "../logic/guide-metadata";
import { getLandingContent } from "../logic/landing-content";
import { LANDING_CONTACT_URL } from "../logic/landing-copy";
import { landingLinkClass } from "../logic/landing-styles";

/**
 * LP と解説ページのフッターに置くサイト情報のリンク。
 * 検索エンジンがどのページからも解説の一覧へたどれるよう、通常の a 要素で出す。
 */
export function LandingSiteNav({ locale }: { locale: AppLocale }) {
  const copy = getLandingContent(locale).landingCopy;
  return (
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
  );
}
