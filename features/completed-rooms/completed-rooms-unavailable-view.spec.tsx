import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { CompletedRoomsUnavailableView } from "./completed-rooms-unavailable-view";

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

const loginHref = "/login?next=%2Fcompleted-rooms&guest_next=%2Fhome";

it("英語表示では、本人確認の案内と始め方の選択を英語で出す", () => {
  language.value = "en";
  const { container } = render(
    <CompletedRoomsUnavailableView loginHref={loginHref} />,
  );
  expect(
    screen.getByRole("heading", { name: "Outcomes can’t be shown" }),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Choose how to start" }),
  ).toHaveAttribute("href", loginHref);
  expect(container).not.toHaveTextContent(/[ぁ-んァ-ン一-龥]/);
});
