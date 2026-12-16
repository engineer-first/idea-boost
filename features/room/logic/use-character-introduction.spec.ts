import { renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCharacterIntroduction } from "./use-character-introduction";

beforeEach(() => window.localStorage.clear());

describe("useCharacterIntroduction", () => {
  it("この端末で初めての開始待ちでは名乗り、次に開いたときは名乗らない", () => {
    const first = renderHook(() => useCharacterIntroduction());
    expect(first.result.current).toBe(true);
    first.unmount();

    const second = renderHook(() => useCharacterIntroduction());
    expect(second.result.current).toBe(false);
  });

  it("開発時に読む処理が 2 回走っても、初めての開始待ちでは名乗る", () => {
    const { result } = renderHook(() => useCharacterIntroduction(), {
      wrapper: StrictMode,
    });
    expect(result.current).toBe(true);
  });

  it("一度名乗った画面の間は、描き直しても吹き出しを残す", () => {
    const { result, rerender } = renderHook(() => useCharacterIntroduction());
    rerender();
    expect(result.current).toBe(true);
  });

  it("端末に記録できないときは名乗らない（毎回名乗る側に倒さない）", () => {
    const getItem = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    const { result } = renderHook(() => useCharacterIntroduction());
    expect(result.current).toBe(false);
    getItem.mockRestore();
  });
});
