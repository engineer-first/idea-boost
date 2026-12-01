import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountLinkResultSchema } from "@/contracts/account-link";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { AccountLinkSectionView } from "./account-link-section-view";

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

// ホーム・過去の成果・成果の詳細に出る連携の案内を、英語表示では英語で出す。
it.each(["section", "inline"] as const)(
  "英語表示では連携の案内と結果を英語で出す（%s）",
  (layout) => {
    language.value = "en";
    const { unmount } = render(
      <AccountLinkSectionView
        status="guest"
        layout={layout}
        result="cancelled"
        action={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("region", { name: "Google account link" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: /^link with google$/i }),
    ).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(
      "You stopped linking with Google. You can keep using Idea Boost as is.",
    );
    unmount();

    render(
      <AccountLinkSectionView
        status="linked"
        layout={layout}
        action={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "Linked with Google. You can view this from other devices too.",
      ),
    ).toBeVisible();
  },
);

it("送信中は英語表示でもGoogleへ移ることを示す", () => {
  language.value = "en";
  render(<AccountLinkSectionView status="guest" pending action={vi.fn()} />);
  expect(
    screen.getByRole("button", { name: "Going to Google…" }),
  ).toBeDisabled();
});

it.each(
  AccountLinkResultSchema.options.flatMap((result) =>
    (["ja", "en"] as const).map((locale) => [result, locale] as const),
  ),
)("連携の結果%sを%sの文で知らせる", (result, locale) => {
  language.value = locale;
  render(
    <AccountLinkSectionView status="linked" result={result} action={vi.fn()} />,
  );
  expect(screen.getByRole("status")).not.toBeEmptyDOMElement();
});
