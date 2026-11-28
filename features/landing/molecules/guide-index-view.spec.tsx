import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { GUIDES } from "../logic/guide-content";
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
