import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
}));

import EnglishGuidePage, { generateMetadata } from "./page";

const params = (slug: string) => ({
  params: Promise.resolve({ slug }),
  searchParams: Promise.resolve({}),
});

it("英語の解説は英語の本文と、日本語版を hreflang で示す metadata を返す", async () => {
  render(await EnglishGuidePage(params("brainstorming")));
  expect(screen.getByRole("main")).toHaveAttribute("lang", "en");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "How to run a brainstorming session",
  );
  const metadata = await generateMetadata(params("brainstorming"));
  expect(metadata.robots).toEqual({ index: true, follow: true });
  expect(metadata.alternates).toEqual({
    canonical: "https://ideaboost.dev/en/guides/brainstorming",
    languages: {
      ja: "https://ideaboost.dev/guides/brainstorming",
      en: "https://ideaboost.dev/en/guides/brainstorming",
      "x-default": "https://ideaboost.dev/guides/brainstorming",
    },
  });
  expect(metadata.openGraph).toMatchObject({ locale: "en_US" });
});

it("英語版のない slug は 404 にする", async () => {
  await expect(EnglishGuidePage(params("no-such-guide"))).rejects.toThrow(
    "notFound",
  );
  expect(await generateMetadata(params("no-such-guide"))).toEqual({});
});
