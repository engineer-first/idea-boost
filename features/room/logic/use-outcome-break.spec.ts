import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useOutcomeBreak } from "./use-outcome-break";

// 続きのルームで、一区切りの案内を人ごとに最初の 1 回だけ出す。
it("入室時の状態から、本人がもう見たかを読む。続きのルームでなければ分からない（undefined）", () => {
  const { result } = renderHook(() => useOutcomeBreak(vi.fn(() => true)));
  expect(result.current.seen).toBeUndefined();
  act(() => {
    result.current.applyMessage({
      type: "snapshot",
      outcomeBreakSeen: false,
    } as never);
  });
  expect(result.current.seen).toBe(false);
});

it("見たら覚えてもらうよう送り、返事を待たずに出さなくする", () => {
  const send = vi.fn(() => true);
  const { result } = renderHook(() => useOutcomeBreak(send));
  act(() => {
    result.current.applyMessage({
      type: "snapshot",
      outcomeBreakSeen: false,
    } as never);
  });
  act(() => result.current.markSeen());
  expect(send).toHaveBeenCalledWith({ type: "outcome-break:seen" });
  expect(result.current.seen).toBe(true);
});

it("見たと覚えた返事が届いたら、出さない", () => {
  const { result } = renderHook(() => useOutcomeBreak(vi.fn(() => true)));
  let handled = false;
  act(() => {
    handled = result.current.applyMessage({
      type: "outcome-break:updated",
      seen: true,
    });
  });
  expect(handled).toBe(true);
  expect(result.current.seen).toBe(true);
});

it("切れていて送れなかったら、見たことにしない（つながり直したら送り直す）", () => {
  const send = vi.fn(() => false);
  const { result } = renderHook(() => useOutcomeBreak(send));
  act(() => {
    result.current.applyMessage({
      type: "snapshot",
      outcomeBreakSeen: false,
    } as never);
  });
  act(() => result.current.markSeen());
  expect(result.current.seen).toBe(false);
});
