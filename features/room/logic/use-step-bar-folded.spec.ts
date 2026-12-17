import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  STEP_BAR_FOLDED_STORAGE_KEY,
  useStepBarFolded,
} from "./use-step-bar-folded";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(STEP_BAR_FOLDED_STORAGE_KEY);
});

describe("useStepBarFolded", () => {
  it("たたむと端末に覚え、開くと忘れる", () => {
    const { result } = renderHook(() => useStepBarFolded());
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    expect(localStorage.getItem(STEP_BAR_FOLDED_STORAGE_KEY)).toBe("true");
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(localStorage.getItem(STEP_BAR_FOLDED_STORAGE_KEY)).toBeNull();
  });

  it("覚えられない（保存が失敗する）端末でも、その場ではたためる", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const { result } = renderHook(() => useStepBarFolded());
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
  });
});
