import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TRAIL_GATHER_LIMIT_MS, useTrailGather } from "./use-trail-gather";

afterEach(() => vi.useRealTimers());

function start(initial: { expected: boolean; open: boolean }) {
  return renderHook((props) => useTrailGather(props), {
    initialProps: initial,
  });
}

it("「一区切り！」が出る人には、着いた時から集めておき、閉じたら広げる", () => {
  const { result, rerender } = start({ expected: true, open: false });
  expect(result.current).toBe(true);
  rerender({ expected: false, open: true });
  expect(result.current).toBe(true);
  rerender({ expected: false, open: false });
  expect(result.current).toBe(false);
});

it("一度広げたら、もう一度出ても（道具の窓を閉じた後など）集め直さない", () => {
  const { result, rerender } = start({ expected: true, open: false });
  rerender({ expected: false, open: true });
  rerender({ expected: false, open: false });
  rerender({ expected: false, open: true });
  expect(result.current).toBe(false);
  rerender({ expected: true, open: false });
  expect(result.current).toBe(false);
});

it("出ない人・まだ分からない間は、はじめから広げておく", () => {
  const { result } = start({ expected: false, open: false });
  expect(result.current).toBe(false);
});

it("出るはずの 1 枚が出ないと分かったら（切断・成果を読めない）、広げたままにする", () => {
  const { result, rerender } = start({ expected: true, open: false });
  rerender({ expected: false, open: false });
  expect(result.current).toBe(false);
  rerender({ expected: true, open: false });
  expect(result.current).toBe(false);
});

it("待っても出なければ広げる（課題と問いを隠したままにしない）", () => {
  vi.useFakeTimers();
  const { result, rerender } = start({ expected: true, open: false });
  act(() => vi.advanceTimersByTime(TRAIL_GATHER_LIMIT_MS));
  expect(result.current).toBe(false);
  // 遅れて出ても、広げた札を集め直さない。
  rerender({ expected: false, open: true });
  expect(result.current).toBe(false);
});

it("出ている間は、読む時間が長くても広げない", () => {
  vi.useFakeTimers();
  const { result, rerender } = start({ expected: true, open: false });
  rerender({ expected: false, open: true });
  act(() => vi.advanceTimersByTime(TRAIL_GATHER_LIMIT_MS * 10));
  expect(result.current).toBe(true);
});
