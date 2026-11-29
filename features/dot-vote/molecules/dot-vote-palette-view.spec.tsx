import { render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { DotVotePaletteView } from "./dot-vote-palette-view";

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
      }),
  };
});

afterEach(() => {
  language.value = "ja";
});

function renderPalette() {
  render(
    <DotVotePaletteView
      phase={2}
      voteRemaining={{ subjective: 1, objective: 3 }}
      pendingOperationCount={0}
      feedback={null}
      disabled={false}
      selectedKind={null}
      isReturnDropTarget={false}
      onStickerSelect={vi.fn()}
      onStickerDragStart={vi.fn()}
      onWithdrawOne={vi.fn()}
    />,
  );
  return screen.getByRole("region");
}

it.each([
  ["ja", "主観", "客観"],
  ["en", "Personal choice", "Potential value"],
] as const)(
  "シールの種類のタグを、表示の言語で出す（%s）",
  (locale, subjective, objective) => {
    language.value = locale;
    const palette = renderPalette();
    expect(within(palette).getByText(subjective)).toBeTruthy();
    expect(within(palette).getByText(objective)).toBeTruthy();
    if (locale === "en") {
      expect(palette.textContent).not.toMatch(/[぀-ヿ一-鿿]/);
    }
  },
);
