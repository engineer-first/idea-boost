// 解説ページを検索に出し、検索エンジンと AI が記事として読めるようにする。
import { expect, it } from "vitest";
import { GUIDES, getGuide } from "./guide-content";
import {
  getGuideIndexMetadata,
  getGuideIndexStructuredData,
  getGuideMetadata,
  getGuideStructuredData,
  guideUrl,
} from "./guide-metadata";
import { getLandingStructuredData } from "./landing-structured-data";

const guide = getGuide("hackathon-idea", "ja");
if (!guide) throw new Error("hackathon-idea がない");

it("解説ページは検索に出し、自身の URL を正とする", () => {
  const metadata = getGuideMetadata(guide, "ja");
  expect(metadata.title).toBe(guide.title);
  expect(metadata.description).toBe(guide.description);
  expect(metadata.robots).toEqual({ index: true, follow: true });
  expect(metadata.alternates).toMatchObject({
    canonical: "https://ideaboost.dev/guides/hackathon-idea",
  });
  expect(metadata.openGraph).toMatchObject({
    type: "article",
    url: "https://ideaboost.dev/guides/hackathon-idea",
    locale: "ja_JP",
  });
});

it("英語版のある解説は、日本語版と英語版を hreflang で互いに示す", () => {
  expect(getGuideMetadata(guide, "ja").alternates).toEqual({
    canonical: "https://ideaboost.dev/guides/hackathon-idea",
    languages: {
      ja: "https://ideaboost.dev/guides/hackathon-idea",
      en: "https://ideaboost.dev/en/guides/hackathon-idea",
      "x-default": "https://ideaboost.dev/guides/hackathon-idea",
    },
  });
});

it("解説の一覧も検索に出す", () => {
  const metadata = getGuideIndexMetadata("ja");
  expect(metadata.robots).toEqual({ index: true, follow: true });
  expect(metadata.alternates).toMatchObject({
    canonical: "https://ideaboost.dev/guides",
  });
});

it("記事・パンくず・よくある質問を JSON-LD で示す", () => {
  const graph = getGuideStructuredData(guide, "ja")["@graph"] as Record<
    string,
    unknown
  >[];
  const byType = (type: string) => graph.find((node) => node["@type"] === type);
  expect(byType("Article")).toMatchObject({
    headline: guide.heading,
    description: guide.description,
    datePublished: guide.datePublished,
    dateModified: guide.dateModified,
    inLanguage: "ja",
    mainEntityOfPage: guideUrl(guide.slug, "ja"),
    publisher: { "@id": "https://ideaboost.dev/#organization" },
  });
  // LP と同じ @id の Organization を、同じ中身で示す（名前が食い違うと別物に見える）。
  const landingOrganization = (
    getLandingStructuredData("ja")["@graph"] as Record<string, unknown>[]
  ).find((node) => node["@type"] === "Organization");
  expect(byType("Organization")).toEqual(landingOrganization);
  expect(byType("BreadcrumbList")).toMatchObject({
    itemListElement: [
      { position: 1, item: "https://ideaboost.dev" },
      { position: 2, item: "https://ideaboost.dev/guides" },
      { position: 3, item: guideUrl(guide.slug, "ja") },
    ],
  });
  expect(byType("FAQPage")?.mainEntity).toEqual(
    guide.faq.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  );
});

it("解説の一覧を、各記事の一覧とパンくずつきの JSON-LD で示す", () => {
  const graph = getGuideIndexStructuredData("ja")["@graph"] as Record<
    string,
    unknown
  >[];
  const byType = (type: string) => graph.find((node) => node["@type"] === type);
  expect(byType("CollectionPage")).toMatchObject({
    url: "https://ideaboost.dev/guides",
    inLanguage: "ja",
    breadcrumb: { "@id": "https://ideaboost.dev/guides#breadcrumb" },
  });
  expect(byType("ItemList")?.itemListElement).toEqual(
    GUIDES.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: guideUrl(item.slug, "ja"),
      name: item.heading,
    })),
  );
  expect(byType("BreadcrumbList")).toMatchObject({
    "@id": "https://ideaboost.dev/guides#breadcrumb",
    itemListElement: [
      { position: 1, item: "https://ideaboost.dev" },
      { position: 2, item: "https://ideaboost.dev/guides" },
    ],
  });
});

it("手順のある解説は、ページに出している番号付きの手順を HowTo で示す", () => {
  const withSteps = getGuide("lightning-decision-jam", "ja");
  const sectionId = withSteps?.howTo?.sectionId;
  if (!withSteps || !sectionId)
    throw new Error("lightning-decision-jam に手順がない");
  const section = withSteps.sections.find((item) => item.id === sectionId);
  const list = section?.blocks.find(
    (block) => block.kind === "list" && block.ordered,
  );
  if (list?.kind !== "list") throw new Error("番号付きの手順がない");
  const graph = getGuideStructuredData(withSteps, "ja")["@graph"] as Record<
    string,
    unknown
  >[];
  const howTo = graph.find((node) => node["@type"] === "HowTo");
  expect(howTo).toMatchObject({
    name: section?.heading,
    inLanguage: "ja",
    step: list.items.map((text, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      text,
      url: `${guideUrl(withSteps.slug, "ja")}#${sectionId}`,
    })),
  });
});

it("手順を持たない解説には HowTo を出さない", () => {
  const graph = getGuideStructuredData(guide, "ja")["@graph"] as Record<
    string,
    unknown
  >[];
  expect(graph.some((node) => node["@type"] === "HowTo")).toBe(false);
});

it.each([
  ["ja", "じゅん", "Idea Boost 開発・運営（エンジニアファースト）"],
  ["en", "Jun", "Developer and operator of Idea Boost (Engineer First)"],
] as const)(
  "%s の解説の書き手を、運営チームに属する人（Person）として示す",
  (locale, name, jobTitle) => {
    const article = getGuide("hackathon-idea", locale);
    if (!article) throw new Error("hackathon-idea がない");
    const graph = getGuideStructuredData(article, locale)["@graph"] as Record<
      string,
      unknown
    >[];
    const byType = (type: string) =>
      graph.find((node) => node["@type"] === type);
    const person = byType("Person");
    expect(person).toMatchObject({
      name,
      jobTitle,
      url: "https://x.com/junhat6",
      sameAs: ["https://x.com/junhat6", "https://github.com/junhat6"],
      worksFor: { "@id": "https://ideaboost.dev/#organization" },
    });
    expect(byType("Article")).toMatchObject({
      author: { "@id": person?.["@id"] },
      publisher: { "@id": "https://ideaboost.dev/#organization" },
    });
  },
);
