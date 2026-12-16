// @vitest-environment node
// 解説の一覧・記事のリンクカードの出し分け（A/B）。トップと同じく utm_content=og-<id> で画像を選ぶ。
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
}));

const D = "/brand/share/d.png";
const B = "/brand/share/b.png";

type Search = Record<string, string | string[] | undefined>;

const pages = [
  {
    name: "/guides",
    canonical: "https://ideaboost.dev/guides",
    load: async (search: Search) =>
      (await import("./page")).generateMetadata({
        searchParams: Promise.resolve(search),
      }),
  },
  {
    name: "/guides/crazy-8s",
    canonical: "https://ideaboost.dev/guides/crazy-8s",
    load: async (search: Search) =>
      (await import("./[slug]/page")).generateMetadata({
        params: Promise.resolve({ slug: "crazy-8s" }),
        searchParams: Promise.resolve(search),
      }),
  },
  {
    name: "/en/guides",
    canonical: "https://ideaboost.dev/en/guides",
    load: async (search: Search) =>
      (await import("../en/guides/page")).generateMetadata({
        searchParams: Promise.resolve(search),
      }),
  },
  {
    name: "/en/guides/brainstorming",
    canonical: "https://ideaboost.dev/en/guides/brainstorming",
    load: async (search: Search) =>
      (await import("../en/guides/[slug]/page")).generateMetadata({
        params: Promise.resolve({ slug: "brainstorming" }),
        searchParams: Promise.resolve(search),
      }),
  },
];

describe.each(pages)("$name のリンクカード", ({ canonical, load }) => {
  it("utm_content=og-d は D の画像を OGP・X に出し、正規 URL・og:url は変えない", async () => {
    const metadata = await load({ utm_source: "x", utm_content: "og-d" });
    expect(metadata.openGraph).toMatchObject({
      url: canonical,
      images: [{ url: D, width: 1200, height: 630 }],
    });
    expect(metadata.twitter).toMatchObject({ images: [D] });
    expect(metadata.alternates?.canonical).toBe(canonical);
  });

  it("パラメータなしと一覧にない値は既定の画像を出す", async () => {
    const searches: Search[] = [{}, { utm_content: "og-zz" }, { og: "d" }];
    for (const search of searches) {
      const metadata = await load(search);
      expect(metadata.openGraph).toMatchObject({
        images: [{ url: B, width: 1200, height: 630 }],
      });
      expect(metadata.twitter).toMatchObject({ images: [B] });
    }
  });
});
