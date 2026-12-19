import { renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  AUTO_GROUP_INTRODUCED_STORAGE_KEY,
  useAutoGroupEntrance,
} from "./use-auto-group-entrance";

beforeEach(() => window.localStorage.clear());

it("進め方の案内が覆っている間は待ち、見えるようになったら登場の動きを見せる", () => {
  const { result, rerender } = renderHook(
    ({ key }: { key: string | null }) => useAutoGroupEntrance(key),
    { initialProps: { key: null as string | null } },
  );
  expect(result.current).toEqual({ ready: false, entering: false });
  rerender({ key: "1-3" });
  expect(result.current).toEqual({ ready: true, entering: true });
});

it("次の整理のステップでは動かさない", () => {
  const { result, rerender } = renderHook(
    ({ key }: { key: string | null }) => useAutoGroupEntrance(key),
    { initialProps: { key: "1-3" as string | null } },
  );
  rerender({ key: "2-3" });
  expect(result.current).toEqual({ ready: true, entering: false });
});

it("この端末で一度見せたら、開き直しても動かさない", () => {
  renderHook(() => useAutoGroupEntrance("1-3")).unmount();
  expect(window.localStorage.getItem(AUTO_GROUP_INTRODUCED_STORAGE_KEY)).toBe(
    "1",
  );
  const { result } = renderHook(() => useAutoGroupEntrance("1-3"));
  expect(result.current).toEqual({ ready: true, entering: false });
});

it("端末の記録を読めないときは動かさない", () => {
  const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const { result } = renderHook(() => useAutoGroupEntrance("1-3"));
  expect(result.current).toEqual({ ready: true, entering: false });
  spy.mockRestore();
});
