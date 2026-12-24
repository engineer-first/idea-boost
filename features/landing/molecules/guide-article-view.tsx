import Link from "next/link";
import type { CSSProperties } from "react";
import { ScrollRegion } from "@/components/ui/scroll-region";
import type { AppLocale } from "@/lib/i18n/locale";
import {
  guideHeadingClass,
  guideLeadClass,
  guideStartClass,
  guideStartTextClass,
  guideTextClass,
  guideTitleClass,
} from "../logic/article-text-styles";
import { GUIDE_INDEX, GUIDE_UI, getGuide } from "../logic/guide-content";
import {
  GUIDES_PATHS,
  getGuideStructuredData,
  guideLanguageAlternates,
  guidePath,
} from "../logic/guide-metadata";
import type { Guide, GuideBlock } from "../logic/guide-types";
import { getLandingEntry } from "../logic/landing-entry";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { LANDING_PATHS } from "../logic/landing-metadata";
import { landingLinkClass } from "../logic/landing-styles";
import { authorPath, GUIDE_AUTHOR } from "../logic/site-author";
import { getGuideVideos } from "../logic/team-videos";
import { GuidePage } from "./guide-page";
import { GuideVideoRows } from "./guide-video-rows";
import { StructuredDataScript } from "./structured-data-script";

// 目次は本文より控えめな字にする。スマホ幅では指で押せる 44px の高さを保つ。
const tocLinkClass =
  "inline-flex min-h-11 items-center text-base underline decoration-[color-mix(in_srgb,currentColor_55%,transparent)] underline-offset-4 hover:text-[var(--lp-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--lp-accent)] sm:min-h-9 sm:text-sm";

function GuideBlockView({
  block,
  locale,
}: {
  block: GuideBlock;
  locale: AppLocale;
}) {
  switch (block.kind) {
    case "paragraph":
      return <p className={guideTextClass}>{block.text}</p>;
    case "list": {
      const List = block.ordered ? "ol" : "ul";
      return (
        <List
          className={`space-y-2 pl-6 ${guideTextClass} ${block.ordered ? "list-decimal" : "list-disc"}`}
        >
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </List>
      );
    }
    // biome-ignore-start lint/a11y/noRedundantRoles: スマホ幅で display を変えても、表として読み上げさせる
    case "table":
      return (
        <ScrollRegion
          aria-label={GUIDE_UI[locale].tableRegion(block.caption)}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--lp-accent)]"
        >
          {/* スマホ幅では 1 行を 1 まとまりにして縦に積み、右の列を切らない。display を変えると
              表として読み上げないブラウザがあるので、role を明示する。 */}
          <table
            role="table"
            className="w-full border-collapse text-left text-base leading-7 text-pretty [word-break:auto-phrase] max-sm:block sm:min-w-[32rem] sm:text-sm sm:leading-7"
          >
            <caption className="sr-only">{block.caption}</caption>
            <thead role="rowgroup" className="max-sm:sr-only">
              <tr role="row" className="border-b border-[var(--lp-line)]">
                {block.head.map((cell) => (
                  <th
                    key={cell}
                    scope="col"
                    role="columnheader"
                    className="whitespace-nowrap py-3 pr-4 font-bold"
                  >
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="max-sm:block">
              {block.rows.map((row) => (
                <tr
                  key={row.join("|")}
                  role="row"
                  className="border-b border-[var(--lp-line)] last:border-b-0 max-sm:block max-sm:py-4"
                >
                  {row.map((cell, index) => (
                    <td
                      // 行の中の位置で列が決まる。
                      // biome-ignore lint/suspicious/noArrayIndexKey: 列の位置が key
                      key={index}
                      role="cell"
                      // スマホ幅では見出しの行を隠すので、列の名前を値の前に出す。
                      data-label={index === 0 ? undefined : block.head[index]}
                      className={`align-top max-sm:block max-sm:py-0.5 sm:py-3 sm:pr-4 ${index === 0 ? "font-bold" : "max-sm:before:mr-2.5 max-sm:before:text-sm max-sm:before:font-bold max-sm:before:text-[var(--lp-body)] max-sm:before:content-[attr(data-label)_'_']"} ${cell.length <= 4 ? "sm:whitespace-nowrap" : ""}`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      );
    // biome-ignore-end lint/a11y/noRedundantRoles: 表はここまで
    case "example":
      return (
        <figure className="rounded-xl bg-[var(--lp-soft)] px-5 py-4">
          <figcaption className="text-sm font-bold text-[var(--lp-body)]">
            {block.label}
          </figcaption>
          <dl className="mt-2 space-y-2">
            {block.items.map((item) => (
              <div key={item.label} className="sm:flex sm:gap-4">
                <dt className="shrink-0 text-sm font-bold leading-7 sm:w-48">
                  {item.label}
                </dt>
                <dd className="text-base leading-7">{item.text}</dd>
              </div>
            ))}
          </dl>
        </figure>
      );
  }
}

/** 解説ページ（/guides/[slug]・/en/guides/[slug]）の本文。冒頭で答え、手順・例・よくある質問・出典の順に読む。 */
export function GuideArticleView({
  guide,
  locale,
}: {
  guide: Guide;
  locale: AppLocale;
}) {
  const ui = GUIDE_UI[locale];
  const author = GUIDE_AUTHOR[locale];
  const other: AppLocale = locale === "ja" ? "en" : "ja";
  const entry = getLandingEntry(false, undefined, locale);
  const related = guide.related
    .map((slug) => getGuide(slug, locale))
    .filter((item): item is Guide => item !== undefined);
  const videos = getGuideVideos(guide.slug);
  return (
    <GuidePage
      locale={locale}
      showStart
      alternateHref={
        guideLanguageAlternates(guide.slug)
          ? guidePath(guide.slug, other)
          : undefined
      }
    >
      <StructuredDataScript data={getGuideStructuredData(guide, locale)} />
      <nav aria-label={ui.breadcrumb} className="text-sm">
        <ol className="flex items-center gap-x-2 whitespace-nowrap text-[var(--lp-body)]">
          <li>
            <Link href={LANDING_PATHS[locale]} className={landingLinkClass}>
              Idea Boost
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={GUIDES_PATHS[locale]} className={landingLinkClass}>
              {GUIDE_INDEX[locale].heading}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="truncate">
            {guide.heading}
          </li>
        </ol>
      </nav>
      <article className="mt-6 space-y-16 sm:space-y-20">
        <header className="space-y-6">
          <h1 className={guideTitleClass}>{guide.heading}</h1>
          <p className={guideLeadClass}>{guide.summary}</p>
          <p className="text-sm leading-6 text-[var(--lp-body)]">
            {ui.author}
            {locale === "ja" ? "：" : " "}
            <Link
              href={authorPath(locale)}
              rel="author"
              className="font-medium text-[var(--lp-ink)] underline underline-offset-4 hover:text-[var(--lp-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--lp-accent)]"
            >
              {author.name}
            </Link>
            {" — "}
            {author.jobTitle}
            <br />
            {ui.published}{" "}
            <time dateTime={guide.datePublished}>{guide.datePublished}</time>
            {locale === "ja" ? "・" : " · "}
            {ui.modified}{" "}
            <time dateTime={guide.dateModified}>{guide.dateModified}</time>
          </p>
          <nav aria-label={ui.toc}>
            <p className="text-sm font-bold text-[var(--lp-body)]">{ui.toc}</p>
            {/* PC 幅は上から下へ 2 列。列の幅は中身に合わせ、1 文字だけの折り返しを避ける。 */}
            <ol
              style={
                {
                  "--toc-rows": Math.ceil(
                    (guide.sections.length + (videos.length > 0 ? 1 : 0)) / 2,
                  ),
                } as CSSProperties
              }
              className="mt-2 list-decimal pl-6 text-[var(--lp-body)] sm:grid sm:grid-flow-col sm:grid-rows-[repeat(var(--toc-rows),auto)] sm:justify-start sm:gap-x-10"
            >
              {guide.sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className={tocLinkClass}>
                    {section.heading}
                  </a>
                </li>
              ))}
              {videos.length > 0 ? (
                <li>
                  <a href="#videos" className={tocLinkClass}>
                    {ui.videos.heading}
                  </a>
                </li>
              ) : null}
            </ol>
          </nav>
        </header>
        {guide.sections.map((section) => (
          <section
            key={section.id}
            aria-labelledby={section.id}
            className="space-y-4"
          >
            <h2 id={section.id} className={guideHeadingClass}>
              {section.heading}
            </h2>
            {section.blocks.map((block, index) => (
              <GuideBlockView
                // 節の中の並び順で本文が決まる。
                // biome-ignore lint/suspicious/noArrayIndexKey: 固定の本文の並び
                key={index}
                block={block}
                locale={locale}
              />
            ))}
          </section>
        ))}
        {videos.length > 0 ? (
          <section aria-labelledby="videos" className="space-y-4">
            <h2 id="videos" className={guideHeadingClass}>
              {ui.videos.heading}
            </h2>
            <GuideVideoRows videos={videos} locale={locale} />
          </section>
        ) : null}
        <section aria-labelledby="faq" className="space-y-7">
          <h2 id="faq" className={guideHeadingClass}>
            {ui.faq}
          </h2>
          {guide.faq.map((item) => (
            <div key={item.question} className="space-y-1">
              <h3 className="text-lg font-bold leading-7">{item.question}</h3>
              <p className={guideTextClass}>{item.answer}</p>
            </div>
          ))}
        </section>
        <section
          aria-labelledby="start"
          className="rounded-3xl bg-[var(--lp-soft)] px-5 py-12 text-center sm:px-6 sm:py-16"
        >
          <h2 id="start" className={`${guideHeadingClass} text-balance`}>
            {ui.start.heading}
          </h2>
          <p className={guideStartTextClass}>{ui.start.description}</p>
          <Link
            href={entry.href}
            prefetch={landingLinkPrefetch(entry.href)}
            className={guideStartClass}
            data-analytics-cta="guide-start"
          >
            {entry.label}
          </Link>
          <p className="mt-4">
            <Link href={LANDING_PATHS[locale]} className={landingLinkClass}>
              {ui.start.about}
            </Link>
          </p>
        </section>
        {related.length > 0 ? (
          <section aria-labelledby="related" className="space-y-2">
            <h2 id="related" className="text-xl font-bold leading-snug">
              {ui.related}
            </h2>
            <ul className="space-y-1">
              {related.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={guidePath(item.slug, locale)}
                    className={landingLinkClass}
                  >
                    {item.heading}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section aria-labelledby="sources" className="space-y-2">
          <h2 id="sources" className="text-base font-bold">
            {ui.sources}
          </h2>
          <ul className="space-y-1 text-sm">
            {guide.sources.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={landingLinkClass}
                >
                  {source.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </GuidePage>
  );
}
