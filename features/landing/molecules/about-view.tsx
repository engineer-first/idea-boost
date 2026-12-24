import Link from "next/link";
import type { AppLocale } from "@/lib/i18n/locale";
import {
  ABOUT_COPY,
  getAboutIntro,
  getSiteFacts,
  type SiteFactsEnvironment,
} from "../logic/about-content";
import { getAboutStructuredData } from "../logic/about-metadata";
import type { LandingEntry } from "../logic/landing-entry";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { ABOUT_PATHS } from "../logic/landing-metadata";
import { landingCtaClass, landingLinkClass } from "../logic/landing-styles";
import {
  AUTHOR_SECTION_ID,
  GUIDE_AUTHOR,
  GUIDE_AUTHOR_LINKS,
} from "../logic/site-author";
import {
  OPERATOR_NAME_EN,
  SITE_OPERATOR,
  type SiteOperator,
} from "../logic/site-operator";
import { TEAM_CHANNELS } from "../logic/team-channels";
import { GuidePage } from "./guide-page";
import { StructuredDataScript } from "./structured-data-script";

type AboutViewProps = {
  locale: AppLocale;
  entry: LandingEntry;
  /** この環境の運営者と窓口。専用環境では導入企業に差し替わる。 */
  operator: SiteOperator;
  /** この環境の保存日数・ゲストの可否。省くと ideaboost.dev の値。 */
  environment?: SiteFactsEnvironment;
};

const headingClass = "text-xl font-bold leading-snug sm:text-2xl";

/** 運営者のページ（/about・/en/about）。何のサービスか・誰が運営し誰が作っているか・発信先と窓口を短く示す。 */
export function AboutView({
  locale,
  entry,
  operator,
  environment,
}: AboutViewProps) {
  const copy = ABOUT_COPY[locale];
  const intro = getAboutIntro(locale);
  const author = GUIDE_AUTHOR[locale];
  const other: AppLocale = locale === "ja" ? "en" : "ja";
  const isDefaultOperator = operator.name === SITE_OPERATOR.name;
  const operatorName =
    locale === "en" && isDefaultOperator ? OPERATOR_NAME_EN : operator.name;
  const contactLabel =
    locale === "en" && operator.contactUrl === SITE_OPERATOR.contactUrl
      ? copy.defaultContactLabel
      : operator.contactLabel;
  return (
    <GuidePage locale={locale} alternateHref={ABOUT_PATHS[other]}>
      <StructuredDataScript data={getAboutStructuredData(locale)} />
      <article className="space-y-12">
        <header className="space-y-6">
          <h1 className="text-2xl font-bold leading-snug sm:text-3xl">
            {copy.heading}
          </h1>
          <p className="text-base leading-8">{intro.lead}</p>
          <p className="text-base leading-8">
            <strong>{intro.axis}</strong>
            {locale === "ja" ? "" : " "}
            {intro.axisDetail}
          </p>
          <Link
            href={entry.href}
            prefetch={landingLinkPrefetch(entry.href)}
            className={landingCtaClass}
            data-analytics-cta="about-start"
          >
            {entry.label}
          </Link>
        </header>
        <section aria-labelledby="facts" className="space-y-4">
          <h2 id="facts" className={headingClass}>
            {copy.facts}
          </h2>
          <dl className="divide-y divide-[var(--lp-line)] rounded-xl border border-[var(--lp-line)] bg-[var(--lp-paper)]">
            {getSiteFacts(locale, environment).map((fact) => (
              <div
                key={fact.label}
                className="gap-4 px-5 py-3 sm:flex sm:items-baseline"
              >
                <dt className="shrink-0 text-sm font-bold sm:w-40">
                  {fact.label}
                </dt>
                <dd className="text-base leading-7">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="operator" className="space-y-2">
          <h2 id="operator" className={headingClass}>
            {copy.operator}
          </h2>
          <p className="text-base leading-8">{operatorName}</p>
        </section>
        <section
          id={AUTHOR_SECTION_ID}
          aria-labelledby="author"
          className="scroll-mt-6 space-y-2"
        >
          <h2 id="author" className={headingClass}>
            {copy.author}
          </h2>
          <p className="flex flex-wrap items-baseline gap-x-3 text-base font-semibold leading-8">
            <span>{author.name}</span>
            <span className="font-normal text-[var(--lp-body)]">
              {author.jobTitle}
            </span>
          </p>
          <p className="text-base leading-8 text-[var(--lp-body)]">
            {author.bio}
          </p>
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
        </section>
        <section aria-labelledby="channels" className="space-y-2">
          <h2 id="channels" className={headingClass}>
            {copy.channels}
          </h2>
          <ul className="flex flex-wrap gap-x-8 gap-y-1">
            {TEAM_CHANNELS.map((channel) => (
              <li key={channel.url}>
                <a
                  href={channel.url}
                  target="_blank"
                  rel="noopener"
                  className={landingLinkClass}
                >
                  {channel.name}
                </a>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="contact" className="space-y-2">
          <h2 id="contact" className={headingClass}>
            {copy.contact}
          </h2>
          <a
            href={operator.contactUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={landingLinkClass}
          >
            {contactLabel}
          </a>
        </section>
      </article>
    </GuidePage>
  );
}
