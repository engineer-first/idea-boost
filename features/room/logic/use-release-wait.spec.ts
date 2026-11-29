import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RELEASE_WAIT_MS } from "@/contracts/board";
import { useReleaseWait } from "./use-release-wait";

describe("useReleaseWait", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("待ち始めてから待ち時間が過ぎると、待っていたポインターで giveUp を1回呼ぶ", () => {
    const giveUp = vi.fn();
    const { result } = renderHook(() => useReleaseWait(giveUp));
    result.current.wait(7);
    // 待っている間の2回目は、待ち時間を延ばさない。
    vi.advanceTimersByTime(RELEASE_WAIT_MS - 1);
    result.current.wait(7);
    expect(giveUp).not.toHaveBeenCalled();
    expect(result.current.isWaiting(7)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(giveUp).toHaveBeenCalledExactlyOnceWith(7);
    expect(result.current.isWaiting(7)).toBe(false);
  });

  it("待っているポインターの stop で待ちをやめ、giveUp を呼ばない。別のポインターの stop では待ち続ける", () => {
    const giveUp = vi.fn();
    const { result } = renderHook(() => useReleaseWait(giveUp));
    result.current.wait(7);
    result.current.stop(8);
    expect(result.current.isWaiting(7)).toBe(true);
    result.current.stop(7);
    vi.advanceTimersByTime(RELEASE_WAIT_MS);
    expect(giveUp).not.toHaveBeenCalled();
  });

  it("giveUpNow は待ち時間を待たずに giveUp を1回呼び、待っていなければ呼ばない", () => {
    const giveUp = vi.fn();
    const { result } = renderHook(() => useReleaseWait(giveUp));
    result.current.giveUpNow();
    expect(giveUp).not.toHaveBeenCalled();
    result.current.wait(7);
    result.current.giveUpNow();
    vi.advanceTimersByTime(RELEASE_WAIT_MS);
    expect(giveUp).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("アンマウントすると待ちをやめ、giveUp を呼ばない", () => {
    const giveUp = vi.fn();
    const { result, unmount } = renderHook(() => useReleaseWait(giveUp));
    result.current.wait(7);
    unmount();
    vi.advanceTimersByTime(RELEASE_WAIT_MS);
    expect(giveUp).not.toHaveBeenCalled();
  });
});
