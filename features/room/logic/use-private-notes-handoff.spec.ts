import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePrivateNotesHandoff } from "./use-private-notes-handoff";

const animationEnd = (pseudoElement: string) =>
  Object.assign(new Event("animationend"), { pseudoElement });

describe("usePrivateNotesHandoff", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(document, { startViewTransition: vi.fn() });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "startViewTransition");
  });

  it("マイ付箋の置き場が動き終わるまで待ち、ほかの物の動きの終わりでは解かない", () => {
    const { result } = renderHook(() => usePrivateNotesHandoff());
    act(() => result.current.begin());
    expect(result.current.pending).toBe(true);
    act(() => {
      document.dispatchEvent(animationEnd("::view-transition-group(root)"));
    });
    expect(result.current.pending).toBe(true);
    act(() => {
      document.dispatchEvent(
        animationEnd("::view-transition-group(private-notes-area)"),
      );
    });
    expect(result.current.pending).toBe(false);
  });

  it("動きの終わりが届かなくても、1 秒で解く", () => {
    const { result } = renderHook(() => usePrivateNotesHandoff());
    act(() => result.current.begin());
    act(() => vi.advanceTimersByTime(1_000));
    expect(result.current.pending).toBe(false);
  });

  it("画面を離れたら、待つのをやめる", () => {
    const { result, unmount } = renderHook(() => usePrivateNotesHandoff());
    act(() => result.current.begin());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("動きを減らす設定では待たない", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { result } = renderHook(() => usePrivateNotesHandoff());
    act(() => result.current.begin());
    expect(result.current.pending).toBe(false);
  });
});
