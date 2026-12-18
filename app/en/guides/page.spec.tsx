import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import EnglishGuidesPage, { generateMetadata } from "./page";

it("英語の解説の一覧は英語の記事へリンクし、日本語の一覧を hreflang で示す", async () => {
  const metadata = await generateMetadata({
    searchParams: Promise.resolve({}),
  });
  render(<EnglishGuidesPage />);
  expect(screen.getByRole("main")).toHaveAttribute("lang", "en");
  expect(
    screen.getByRole("link", { name: /How to run a brainstorming session/ }),
  ).toHaveAttribute("href", "/en/guides/brainstorming");
  expect(metadata.robots).toEqual({ index: true, follow: true });
  expect(metadata.alternates).toEqual({
    canonical: "https://ideaboost.dev/en/guides",
    languages: {
      ja: "https://ideaboost.dev/guides",
      en: "https://ideaboost.dev/en/guides",
      "x-default": "https://ideaboost.dev/guides",
    },
  });
});
