import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { LoginCard } from "./login-card";

const language = vi.hoisted(() => ({ value: "ja" as "ja" | "en" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: language.value,
        messages: { app: language.value === "en" ? appEn : appJa },
        namespace: namespace as never,
      }),
  };
});

it.each([
  ["ja", "アイデア出しをスマートに、スムーズに。"],
  ["en", "Make ideation smarter, and smoother."],
] as const)(
  "ログインの標語は、%s の文として正しい空白でつながる",
  (value, slogan) => {
    language.value = value;
    render(
      <LoginCard
        guestForm={null}
        isConfigured
        showDevAuth={false}
        googleAction={async () => {}}
        passwordAction={async () => ({})}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 1 }).nextElementSibling?.textContent,
    ).toBe(slogan);
  },
);
