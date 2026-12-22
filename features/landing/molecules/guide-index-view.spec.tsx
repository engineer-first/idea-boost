import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { GUIDE_UI, GUIDES } from "../logic/guide-content";
import { getIndexVideos } from "../logic/team-videos";
import { GuideIndexView } from "./guide-index-view";

afterEach(cleanup);

it("一覧から各解説ページへ通常のリンクで進める", () => {
  render(<GuideIndexView locale="ja" />);
  for (const guide of GUIDES)
    expect(screen.getByRole("link", { name: guide.heading })).toHaveAttribute(
      "href",
      `/guides/${guide.slug}`,
    );
});

it("検索エンジン向けに一覧とパンくずの構造化データを埋め込む", () => {
  const { container } = render(<GuideIndexView locale="ja" />);
  const script = container.querySelector('script[type="application/ld+json"]');
  expect(JSON.parse(script?.textContent ?? "{}")["@graph"]).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ "@type": "CollectionPage" }),
      expect.objectContaining({ "@type": "BreadcrumbList" }),
    ]),
  );
});

it("日本語の一覧に「動画で見る」を置き、並べきれない動画はチャンネルで見られる", () => {
  render(<GuideIndexView locale="ja" />);
  const section = screen.getByRole("region", { name: "動画で見る" });
  const { videos, shorts } = getIndexVideos();
  for (const video of [...videos, ...shorts])
    expect(
      within(section).getByRole("button", { name: `「${video.title}」を再生` }),
    ).toBeInTheDocument();
  expect(
    within(section).getByRole("link", { name: /YouTube チャンネル/ }),
  ).toBeInTheDocument();
});

it("英語の一覧にも動画を並べ、英語の見出しをつける", () => {
  render(<GuideIndexView locale="en" />);
  const section = screen.getByRole("region", { name: "Watch videos" });
  const { videos, shorts } = getIndexVideos();
  expect(
    within(section).getAllByRole("button", { name: /^Play / }),
  ).toHaveLength(videos.length + shorts.length);
});

it("一覧を開いた人も、上の帯からログインを経てホームへ進み無料で始められる", () => {
  render(<GuideIndexView locale="en" />);
  const [start] = screen.getAllByRole("link", { name: "Start for free" });
  expect(start).toHaveAttribute("href", "/login?next=%2Fhome");
  expect(start).toHaveAttribute("data-analytics-cta", "guide-header");
});

it("一覧を見終えた所にも、何のアプリかの一文と始めるボタンがある", () => {
  render(<GuideIndexView locale="ja" />);
  const start = screen.getAllByRole("link", { name: "無料で始める" }).at(-1);
  expect(start).toHaveAttribute("href", "/login?next=%2Fhome");
  expect(start).toHaveAttribute("data-analytics-cta", "guide-index-start");
  expect(start?.previousElementSibling).toHaveTextContent(
    GUIDE_UI.ja.start.description,
  );
});
