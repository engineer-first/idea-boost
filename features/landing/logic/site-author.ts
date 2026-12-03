import type { AppLocale } from "@/lib/i18n/locale";
import { SITE_ORIGIN } from "./landing-metadata";
import { ORGANIZATION_ID } from "./site-organization";

/**
 * 解説ページの書き手（2026-12-03 オーナー依頼）。載せるのはここに書いた名前・肩書き・経歴・
 * 公開アカウントだけにし、学校名・本名などほかの個人情報は足さない。
 */
const AUTHOR_URL = "https://x.com/junhat6";

export const GUIDE_AUTHOR = {
  ja: {
    heading: "つくっている人",
    name: "じゅん",
    jobTitle: "Idea Boost 開発・運営（エンジニアファースト）",
    bio: "Idea Boost の開発・運営。学生ハッカソン KOBE STUDENT HACK 2027 の運営メンバー。",
  },
  en: {
    heading: "Who builds Idea Boost",
    name: "Jun",
    jobTitle: "Developer and operator of Idea Boost (Engineer First)",
    bio: "Builds and runs Idea Boost. Organizing team member of the student hackathon KOBE STUDENT HACK 2027.",
  },
} as const satisfies Record<
  AppLocale,
  { heading: string; name: string; jobTitle: string; bio: string }
>;

export const GUIDE_AUTHOR_LINKS = [
  { label: "X", url: AUTHOR_URL },
  { label: "GitHub", url: "https://github.com/junhat6" },
] as const;

export { AUTHOR_URL as GUIDE_AUTHOR_URL };

/** 書き手の Person の @id。言語によらず同じ人を指す。 */
export const AUTHOR_ID = `${SITE_ORIGIN}/#author-jun`;

/** 書き手を schema.org の Person で表す。所属は運営チームの Organization。 */
export function getAuthorNode(locale: AppLocale): Record<string, unknown> {
  const author = GUIDE_AUTHOR[locale];
  return {
    "@type": "Person",
    "@id": AUTHOR_ID,
    name: author.name,
    url: AUTHOR_URL,
    sameAs: GUIDE_AUTHOR_LINKS.map((link) => link.url),
    jobTitle: author.jobTitle,
    description: author.bio,
    worksFor: { "@id": ORGANIZATION_ID },
  };
}
