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
import { getGuideVideos, getIndexVideos } from "./team-videos";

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

it.each(
  [
    "brainstorming",
    "idea-voting",
    "hackathon-idea",
    "crazy-8s",
    "kj-method-online",
    "lightning-decision-jam",
    "design-sprint-one-day",
  ].flatMap((slug) => (["ja", "en"] as const).map((locale) => [slug, locale])),
)("手順を説明する解説 %s（%s）は、手順を HowTo で示す", (slug, locale) => {
  const article = getGuide(slug, locale as "ja" | "en");
  if (!article) throw new Error(`${slug} がない`);
  const graph = getGuideStructuredData(article, locale as "ja" | "en")[
    "@graph"
  ] as Record<string, unknown>[];
  const howTo = graph.find((node) => node["@type"] === "HowTo");
  expect((howTo?.step as unknown[] | undefined)?.length).toBeGreaterThan(2);
});

it("手順が表で書かれた解説は、表の各行を名前つきの手順として HowTo で示す", () => {
  const section = guide.sections.find((item) => item.id === "steps");
  const table = section?.blocks.find((block) => block.kind === "table");
  if (table?.kind !== "table") throw new Error("手順の表がない");
  const graph = getGuideStructuredData(guide, "ja")["@graph"] as Record<
    string,
    unknown
  >[];
  const howTo = graph.find((node) => node["@type"] === "HowTo");
  expect(howTo?.step).toEqual(
    table.rows.map((row, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      name: row[0].replace(/^\d+\.\s*/, ""),
      text: row.slice(1).join(" — "),
      url: `${guideUrl(guide.slug, "ja")}#steps`,
    })),
  );
  expect(howTo?.step).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: "課題を出す" })]),
  );
});

it("手順を持たない解説には HowTo を出さない", () => {
  const withoutSteps = getGuide("hackathon-theme-examples", "ja");
  if (!withoutSteps) throw new Error("hackathon-theme-examples がない");
  const graph = getGuideStructuredData(withoutSteps, "ja")["@graph"] as Record<
    string,
    unknown
  >[];
  expect(graph.some((node) => node["@type"] === "HowTo")).toBe(false);
});

it.each([
  ["ja", "じゅん", "Idea Boost 開発・運営（ギリ学生）"],
  ["en", "Jun", "Developer and operator of Idea Boost (Giri Gakusei)"],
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
      url: "https://ideaboost.dev/about#author-jun",
      sameAs: ["https://x.com/junhat6", "https://github.com/junhat6"],
      worksFor: { "@id": "https://ideaboost.dev/#organization" },
    });
    expect(byType("Article")).toMatchObject({
      author: { "@id": person?.["@id"] },
      publisher: { "@id": "https://ideaboost.dev/#organization" },
    });
  },
);

it("動画を載せた解説は、その動画を VideoObject で示す（値は YouTube の動画から写したもの）", () => {
  const hmw = getGuide("how-might-we", "ja");
  if (!hmw) throw new Error("how-might-we がない");
  const graph = getGuideStructuredData(hmw, "ja")["@graph"] as Record<
    string,
    unknown
  >[];
  const videos = graph.filter((node) => node["@type"] === "VideoObject");
  expect(videos.map((node) => node["@id"])).toEqual(
    getGuideVideos("how-might-we").map(
      (video) => `https://www.youtube.com/watch?v=${video.id}`,
    ),
  );
  const first = getGuideVideos("how-might-we")[0];
  expect(videos[0]).toMatchObject({
    name: first?.title,
    description: first?.description,
    uploadDate: first?.uploadDate,
    duration: first?.duration,
    thumbnailUrl: `https://i.ytimg.com/vi/${first?.id}/hqdefault.jpg`,
    embedUrl: `https://www.youtube.com/embed/${first?.id}`,
    url: `https://www.youtube.com/watch?v=${first?.id}`,
    inLanguage: "ja",
  });
  const article = graph.find((node) => node["@type"] === "Article");
  expect(article?.video).toEqual(
    getGuideVideos("how-might-we").map((video) => ({
      "@id": `https://www.youtube.com/watch?v=${video.id}`,
    })),
  );
});

it("英語版の解説も同じ動画を示し、題は訳さず動画の言語（日本語）を示す", () => {
  const en = getGuide("how-might-we", "en");
  if (!en) throw new Error("英語版の how-might-we がない");
  const graph = getGuideStructuredData(en, "en")["@graph"] as Record<
    string,
    unknown
  >[];
  const videos = graph.filter((node) => node["@type"] === "VideoObject");
  const expected = getGuideVideos("how-might-we");
  expect(videos.map((node) => node.name)).toEqual(
    expected.map((video) => video.title),
  );
  expect(videos.every((node) => node.inLanguage === "ja")).toBe(true);
});

it("解説の一覧は、並べた動画を VideoObject で示す（英語の一覧も同じ）", () => {
  const graph = getGuideIndexStructuredData("ja")["@graph"] as Record<
    string,
    unknown
  >[];
  const { videos, shorts } = getIndexVideos();
  expect(
    graph
      .filter((node) => node["@type"] === "VideoObject")
      .map((node) => node["@id"]),
  ).toEqual(
    [...videos, ...shorts].map(
      (video) => `https://www.youtube.com/watch?v=${video.id}`,
    ),
  );
  const en = getGuideIndexStructuredData("en")["@graph"] as Record<
    string,
    unknown
  >[];
  expect(en.filter((node) => node["@type"] === "VideoObject")).toHaveLength(
    videos.length + shorts.length,
  );
});
