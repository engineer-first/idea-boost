import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { getGuide } from "../logic/guide-content";
import { getGuideVideos } from "../logic/team-videos";
import { GuideArticleView } from "./guide-article-view";

afterEach(cleanup);

const guide = getGuide("hackathon-idea", "ja");
if (!guide) throw new Error("hackathon-idea がない");

it("見出し・要約・各節・よくある質問・出典を本文に出す", () => {
  render(<GuideArticleView guide={guide} locale="ja" />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    guide.heading,
  );
  expect(screen.getByText(guide.summary)).toBeInTheDocument();
  for (const section of guide.sections)
    expect(
      screen.getByRole("heading", { level: 2, name: section.heading }),
    ).toBeInTheDocument();
  for (const item of guide.faq)
    expect(screen.getByText(item.answer)).toBeInTheDocument();
  for (const source of guide.sources)
    expect(screen.getByRole("link", { name: source.label })).toHaveAttribute(
      "href",
      source.url,
    );
});

it("読み終えた人が、ログインを経てホームへ進み無料で始められる", () => {
  render(<GuideArticleView guide={guide} locale="ja" />);
  const start = screen
    .getAllByRole("link", { name: "無料で始める" })
    .find((link) => link.dataset.analyticsCta === "guide-start");
  expect(start).toHaveAttribute("href", "/login?next=%2Fhome");
});

// 検索から解説に来た人は長い本文の途中で離れやすく、末尾の始めるボタンまで届かない。
// LP と同じく、上の帯からも始められるようにする。
it("読み始める前にも、上の帯からログインを経てホームへ進み無料で始められる", () => {
  render(<GuideArticleView guide={guide} locale="ja" />);
  const [first] = screen.getAllByRole("link", { name: "無料で始める" });
  expect(first).toHaveAttribute("href", "/login?next=%2Fhome");
  expect(first).toHaveAttribute("data-analytics-cta", "guide-header");
  expect(
    first.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it("パンくずで LP と解説の一覧へ戻れる", () => {
  render(<GuideArticleView guide={guide} locale="ja" />);
  const nav = screen.getByRole("navigation", { name: "パンくずリスト" });
  expect(within(nav).getByRole("link", { name: "Idea Boost" })).toHaveAttribute(
    "href",
    "/",
  );
  expect(
    within(nav).getByRole("link", { name: "アイデア出しのガイド" }),
  ).toHaveAttribute("href", "/guides");
});

it("検索エンジンと AI 向けに記事の構造化データを埋め込む", () => {
  const { container } = render(<GuideArticleView guide={guide} locale="ja" />);
  const script = container.querySelector('script[type="application/ld+json"]');
  expect(JSON.parse(script?.textContent ?? "{}")["@graph"]).toEqual(
    expect.arrayContaining([expect.objectContaining({ "@type": "Article" })]),
  );
});

it("狭い幅で横にスクロールする表の枠に、キーボードで入れて表の名前が付いている", () => {
  render(<GuideArticleView guide={guide} locale="ja" />);
  const tables = guide.sections.flatMap((section) =>
    section.blocks.flatMap((block) => (block.kind === "table" ? [block] : [])),
  );
  expect(tables.length).toBeGreaterThan(0);
  for (const table of tables) {
    const region = screen.getByRole("region", {
      name: `${table.caption}の表`,
    });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByRole("table")).toBeInTheDocument();
  }
});

it("英語の解説では、表の枠の名前を英語で付ける", () => {
  const english = getGuide("hackathon-idea", "en");
  if (!english) throw new Error("英語の hackathon-idea がない");
  render(<GuideArticleView guide={english} locale="en" />);
  const table = english.sections
    .flatMap((section) => section.blocks)
    .find((block) => block.kind === "table");
  if (table?.kind !== "table")
    throw new Error("英語の hackathon-idea に表がない");
  expect(
    screen.getByRole("region", { name: `${table.caption} table` }),
  ).toHaveAttribute("tabindex", "0");
});

it("題材に合う動画がある解説は、関連する動画をサムネイルと YouTube へのリンクで出す", () => {
  const hmw = getGuide("how-might-we", "ja");
  if (!hmw) throw new Error("how-might-we がない");
  render(<GuideArticleView guide={hmw} locale="ja" />);
  const section = screen.getByRole("region", { name: "関連する動画" });
  for (const video of getGuideVideos("how-might-we")) {
    expect(
      within(section).getByRole("button", { name: `「${video.title}」を再生` }),
    ).toBeInTheDocument();
    expect(
      within(section).getByRole("link", {
        name: `「${video.title}」を YouTube で開く`,
      }),
    ).toBeInTheDocument();
  }
});

it("英語版の解説にも同じ動画を出し、英語の見出しと日本語の動画であることを添える", () => {
  const en = getGuide("how-might-we", "en");
  if (!en) throw new Error("英語版の how-might-we がない");
  render(<GuideArticleView guide={en} locale="en" />);
  const section = screen.getByRole("region", { name: "Related videos" });
  const videos = getGuideVideos("how-might-we");
  for (const video of videos) {
    expect(
      within(section).getByRole("button", { name: `Play "${video.title}"` }),
    ).toBeInTheDocument();
    expect(
      within(section).getByRole("link", {
        name: `Open "${video.title}" on YouTube`,
      }),
    ).toBeInTheDocument();
  }
  expect(within(section).getAllByText("Japanese audio")).toHaveLength(
    videos.length,
  );
});

it.each([
  ["ja", "/about#author-jun", "Idea Boost 開発・運営（ギリ学生）"],
  [
    "en",
    "/en/about#author-jun",
    "Developer and operator of Idea Boost (Giri Gakusei)",
  ],
] as const)(
  "%s の解説の冒頭に、書き手の名前と役割・運営者のページへのリンク・公開日と更新日を出す",
  (locale, href, role) => {
    const article = getGuide("hackathon-idea", locale);
    if (!article) throw new Error("hackathon-idea がない");
    render(<GuideArticleView guide={article} locale={locale} />);
    const header = screen.getByRole("heading", { level: 1 }).closest("header");
    if (!header) throw new Error("記事の冒頭がない");
    expect(
      within(header).getByRole("link", {
        name: locale === "ja" ? "じゅん" : "Jun",
      }),
    ).toHaveAttribute("href", href);
    expect(header).toHaveTextContent(role);
    expect(
      [...header.querySelectorAll("time")].map((time) =>
        time.getAttribute("datetime"),
      ),
    ).toEqual([article.datePublished, article.dateModified]);
  },
);

it("要約を見出しの直後に置き、問いへの答えから読めるようにする", () => {
  render(<GuideArticleView guide={guide} locale="ja" />);
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading.nextElementSibling).toHaveTextContent(guide.summary);
});

it("フッターから運営者のページ（/about）へ進める", () => {
  render(<GuideArticleView guide={guide} locale="ja" />);
  expect(screen.getByRole("link", { name: "運営者情報" })).toHaveAttribute(
    "href",
    "/about",
  );
});
