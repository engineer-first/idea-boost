// @vitest-environment node
// 検索に出す LP と解説ページをサイトマップに載せる（#993・#1041）。
import { expect, it } from "vitest";
import { documentLangForPath } from "@/contracts/document-lang";
import sitemap from "./sitemap";

it("トップの URL を、Next.js が出す canonical・hreflang と同じ末尾 / なしの形で載せる", () => {
  // Next.js はメタデータの URL からトップの末尾 / を落とす。サイトマップも同じ形にそろえる。
  expect(sitemap()[0]?.url).toBe("https://ideaboost.dev");
});

it("日本語と英語の LP を、互いの言語版つきで先頭に載せる", () => {
  const languages = {
    ja: "https://ideaboost.dev",
    en: "https://ideaboost.dev/en",
    "x-default": "https://ideaboost.dev",
  };
  expect(sitemap().slice(0, 2)).toEqual([
    expect.objectContaining({
      url: "https://ideaboost.dev",
      alternates: { languages },
    }),
    expect.objectContaining({
      url: "https://ideaboost.dev/en",
      alternates: { languages },
    }),
  ]);
});

it("英語の解説を、日本語版つきで載せる", () => {
  const languages = {
    ja: "https://ideaboost.dev/guides/brainstorming",
    en: "https://ideaboost.dev/en/guides/brainstorming",
    "x-default": "https://ideaboost.dev/guides/brainstorming",
  };
  for (const url of [languages.ja, languages.en])
    expect(sitemap()).toContainEqual(
      expect.objectContaining({ url, alternates: { languages } }),
    );
  expect(sitemap().map((entry) => entry.url)).toContain(
    "https://ideaboost.dev/en/guides",
  );
});

it("解説の一覧と各解説を、更新日つきで載せる", () => {
  const urls = sitemap().map((entry) => entry.url);
  expect(urls).toContain("https://ideaboost.dev/guides");
  expect(sitemap()).toContainEqual(
    expect.objectContaining({
      url: "https://ideaboost.dev/guides/hackathon-idea",
      lastModified: expect.any(String),
    }),
  );
});

it("LP を、更新日つきで載せる", () => {
  for (const url of ["https://ideaboost.dev", "https://ideaboost.dev/en"])
    expect(sitemap()).toContainEqual(
      expect.objectContaining({ url, lastModified: expect.any(String) }),
    );
});

it("運営者のページ（/about）を、互いの言語版と更新日つきで載せる", () => {
  const languages = {
    ja: "https://ideaboost.dev/about",
    en: "https://ideaboost.dev/en/about",
    "x-default": "https://ideaboost.dev/about",
  };
  for (const url of [languages.ja, languages.en])
    expect(sitemap()).toContainEqual(
      expect.objectContaining({
        url,
        lastModified: expect.any(String),
        alternates: { languages },
      }),
    );
});

it("ブレストツールの比較ページを載せる", () => {
  expect(sitemap().map((entry) => entry.url)).toContain(
    "https://ideaboost.dev/guides/online-brainstorming-tools",
  );
});

it("利用規約を載せる", () => {
  expect(sitemap().map((entry) => entry.url)).toContain(
    "https://ideaboost.dev/terms",
  );
});

it("セキュリティとデータの扱いを載せる", () => {
  expect(sitemap().map((entry) => entry.url)).toContain(
    "https://ideaboost.dev/security",
  );
});

it("載せるページはどれも、URL から文書の言語（html lang）が決まる", () => {
  for (const { url } of sitemap()) {
    const path = new URL(url).pathname;
    expect(documentLangForPath(path), path).toBe(
      path === "/en" || path.startsWith("/en/") ? "en" : "ja",
    );
  }
});
