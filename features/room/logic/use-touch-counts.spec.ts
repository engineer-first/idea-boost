// 触れる画面案の計測。返った物の種類を 1 度だけ数え、文は渡さない。
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GraphCard } from "@/contracts/outcome-graph";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { useTouchCounts } from "./use-touch-counts";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));
const card = (id: string, answer: string | null, over = {}) =>
  ({
    id,
    kind: "prompt",
    mine: true,
    answer,
    anchors: ["decision:3"],
    ...over,
  }) as GraphCard;
beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(captureAnalyticsEvent).mockClear();
});
afterEach(() => vi.useRealTimers());

it("待っていた自分のカードに届いた返事を、画面か文章かで 1 度だけ数える。前から答えのある物・人の物・アイデアからでない物は数えない", () => {
  const others = { mine: false };
  const cards = (answer: string | null) => [
    card("screen", answer),
    card("text", answer),
    card("old", "前からの答え"),
    card("others", answer, others),
    card("plain", answer, { anchors: [] }),
  ];
  const { rerender } = renderHook(
    ({ now }) => useTouchCounts(now, new Set(["screen"])),
    { initialProps: { now: cards(null) } },
  );
  // 読み直しが前後して、答えが一度消えて見えても増えない。
  for (const answer of ["答え", null, "答え"]) {
    rerender({ now: cards(answer) });
    vi.advanceTimersByTime(3_000);
  }
  expect(vi.mocked(captureAnalyticsEvent).mock.calls).toEqual([
    ["touch_screen_answered", { shape: "screen" }],
    ["touch_screen_answered", { shape: "text" }],
  ]);
});

it("触った・直した・頼んだを、カードと種類ごとに 1 度だけ数える", () => {
  const { result } = renderHook(() => useTouchCounts([], undefined));
  for (const what of ["play", "play", "text", "part", "ask", "ask"] as const)
    result.current("a", what);
  result.current("b", "play");
  expect(vi.mocked(captureAnalyticsEvent).mock.calls).toEqual([
    ["touch_screen_used", {}],
    ["touch_screen_edited", { what: "text" }],
    ["touch_screen_edited", { what: "part" }],
    ["touch_screen_edited", { what: "ask-ai" }],
    ["touch_screen_used", {}],
  ]);
});
