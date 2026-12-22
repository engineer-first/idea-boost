import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { useTouchInput } from "./use-touch-input";

it("最後の操作が指の間だけ true になる。マウス・キーボードに持ち替えたら false に戻る", () => {
  const { result } = renderHook(() => useTouchInput(true));
  expect(result.current).toBe(false);
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  expect(result.current).toBe(true);
  fireEvent.pointerOver(document.body, { pointerType: "mouse" });
  expect(result.current).toBe(false);
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  fireEvent.keyDown(document.body, { key: "Tab" });
  expect(result.current).toBe(false);
});

it("画面のキーボードで文字を打っても、指の操作のまま扱う", () => {
  render(<textarea />);
  const { result } = renderHook(() => useTouchInput(true));
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "a" });
  expect(result.current).toBe(true);
});

it("使わない間は常に false", () => {
  const { result } = renderHook(() => useTouchInput(false));
  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  expect(result.current).toBe(false);
});
