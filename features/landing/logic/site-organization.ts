import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "./landing-content";
import { SITE_ORIGIN } from "./landing-metadata";
import { OPERATOR_NAME_EN, OPERATOR_NAME_JA } from "./site-operator";
import { PRODUCT_SAME_AS, TEAM_NAME, TEAM_SAME_AS } from "./team-channels";

/** 運営元の Organization の @id。LP・解説ページの JSON-LD で同じ1つを指す。 */
export const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;

/** 運営元のロゴ。public/brand/ideaboost-icon.png の実寸。 */
const LOGO = {
  "@type": "ImageObject",
  url: `${SITE_ORIGIN}/brand/ideaboost-icon.png`,
  width: 872,
  height: 872,
} as const;

/**
 * 運営チーム（ギリ学生）の Organization。どのページでも同じ中身で出し、
 * 運営するサービス Idea Boost を brand で示して、チームとブランドが同じ運営元だと結ぶ。
 * Idea Boost 公式の X はチームそのものではないので、Organization の sameAs でなく brand の sameAs に置く。
 * 名前は発信先と同じチーム名のまま、規約・LICENSE の運営者の名義を alternateName で同じ運営元に結ぶ。
 * 説明とスローガンは、LP と同じ一言（何のツールか）とキャッチコピー（2026-12-10 オーナー決定）。
 */
export function getOrganizationNode(
  locale: AppLocale = "ja",
): Record<string, unknown> {
  const { tagline, slogan } = getLandingContent(locale).landingCopy;
  return {
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: TEAM_NAME,
    alternateName: [OPERATOR_NAME_JA, OPERATOR_NAME_EN],
    description:
      locale === "ja"
        ? `${tagline}「Idea Boost」を開発・運営するチーム。`
        : `The team that builds and runs Idea Boost. ${tagline}.`,
    slogan,
    url: `${SITE_ORIGIN}/`,
    logo: LOGO,
    sameAs: TEAM_SAME_AS,
    brand: {
      "@type": "Brand",
      name: "Idea Boost",
      url: `${SITE_ORIGIN}/`,
      logo: LOGO,
      sameAs: PRODUCT_SAME_AS,
    },
  };
}
