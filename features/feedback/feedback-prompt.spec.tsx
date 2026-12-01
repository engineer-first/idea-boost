import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { buildFeedbackControls } from "./feedback.fixture";
import { FeedbackPrompt } from "./feedback-prompt";

const language = vi.hoisted(() => ({ value: "ja" as "ja" | "en" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => language.value,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: language.value,
        messages: { app: language.value === "en" ? appEn : appJa },
        namespace: namespace as never,
        onError: (error) => {
          throw error;
        },
      }),
  };
});

afterEach(() => {
  language.value = "ja";
});

const visible = () => buildFeedbackControls({ promptVisible: true });

it("日本語表示では、今と同じ文言でフィードバックの案内を出す", () => {
  render(<FeedbackPrompt feedback={visible()} />);
  const prompt = screen.getByRole("complementary", {
    name: "フィードバックの案内",
  });
  expect(prompt).toHaveTextContent("使ってみた感想を送りませんか？");
  expect(screen.getByRole("button", { name: "フィードバック" })).toBeVisible();
  expect(screen.getByRole("button", { name: "案内を閉じる" })).toBeVisible();
});

it("英語表示では、案内の文・ボタン・読み上げ名を英語で出す", () => {
  language.value = "en";
  const { container } = render(<FeedbackPrompt feedback={visible()} />);
  expect(
    screen.getByRole("complementary", { name: "Feedback prompt" }),
  ).toHaveTextContent("Would you like to share how it went?");
  expect(screen.getByRole("button", { name: "Feedback" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Close prompt" })).toBeVisible();
  expect(container).not.toHaveTextContent(/[ぁ-んァ-ン一-龥]/);
});
