// 英語の運営者のページ。日本語の /about と互いの言語版で結ぶ。
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/session/current-user", () => ({
  getCurrentUser: async () => null,
}));

import EnglishAboutPage, { metadata } from "./page";

it("英語の title で検索に出し、日本語版と hreflang で結ぶ", () => {
  expect(metadata.title).toBe("About Us | Idea Boost");
  expect(metadata.alternates).toMatchObject({
    canonical: "https://ideaboost.dev/en/about",
    languages: { ja: "https://ideaboost.dev/about" },
  });
});

it("運営者を英語の名義で、書き手を英語で出す", async () => {
  render(
    await EnglishAboutPage({
      searchParams: Promise.resolve({ next: undefined }),
    }),
  );
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "About us",
  );
  expect(screen.getByText("Idea Boost team (Giri Gakusei)")).toBeVisible();
  expect(screen.getByText("Jun")).toBeVisible();
});
