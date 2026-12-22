import { render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { DotVoteAutoHoldContext } from "./dot-vote-auto-hold-context";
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

it.each([
  [
    "1 人で見るデモでは、操作できるようになった時に 1 回だけイチオシを持つ",
    true,
    1,
  ],
  ["ふつうのルームでは、自分で選ぶまで何も持たない", false, 0],
])("%s", (_name, autoHold, times) => {
  const onStickerSelect = vi.fn();
  const palette = (blocked: boolean, selected: "subjective" | null) => (
    <DotVoteAutoHoldContext value={autoHold}>
      <DotVotePaletteView
        phase={3}
        voteRemaining={{ subjective: 1, objective: 3 }}
        pendingOperationCount={0}
        feedback={null}
        disabled={false}
        interactionBlocked={blocked}
        selectedKind={selected}
        isReturnDropTarget={false}
        onStickerSelect={onStickerSelect}
        onStickerDragStart={vi.fn()}
        onWithdrawOne={vi.fn()}
      />
    </DotVoteAutoHoldContext>
  );
  const view = render(palette(true, null));
  expect(onStickerSelect).not.toHaveBeenCalled();
  view.rerender(palette(false, null));
  view.rerender(palette(false, "subjective"));
  // 自分で手放した後に、もう一度持たせない。
  view.rerender(palette(false, null));
  expect(onStickerSelect).toHaveBeenCalledTimes(times);
  if (times > 0) expect(onStickerSelect.mock.calls[0]?.[0]).toBe("subjective");
});
