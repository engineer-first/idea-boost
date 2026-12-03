// トップ（LP）から主な解説ページへ、検索エンジンがたどれる通常のリンクを置く。
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { getGuide } from "../logic/guide-content";
import { getLandingEntry } from "../logic/landing-entry";
import { LandingView } from "./landing-view";

afterEach(cleanup);

const FEATURED = [
  "hackathon-idea",
  "how-might-we",
  "idea-voting",
  "online-brainstorming-tools",
];

it("日本語のトップに、よく読まれる解説へのリンクを記事の見出しで並べる", () => {
  render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
    />,
  );
  const nav = screen.getByRole("navigation", { name: "よく読まれる解説" });
  const links = within(nav).getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual(
    FEATURED.map((slug) => `/guides/${slug}`),
  );
  for (const [index, slug] of FEATURED.entries())
    expect(links[index]).toHaveTextContent(getGuide(slug, "ja")?.heading ?? "");
});

it("英語のトップには、英語版がある解説だけを /en/guides へのリンクで並べる", () => {
  render(
    <LandingView
      locale="en"
      isLoggedIn={false}
      entry={getLandingEntry(false, undefined, "en")}
    />,
  );
  const nav = screen.getByRole("navigation", { name: "Popular guides" });
  const hrefs = within(nav)
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"));
  const expected = FEATURED.filter((slug) => getGuide(slug, "en")).map(
    (slug) => `/en/guides/${slug}`,
  );
  expect(expected.length).toBeGreaterThanOrEqual(3);
  expect(hrefs).toEqual(expected);
});
