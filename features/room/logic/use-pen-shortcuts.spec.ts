import { fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePenShortcuts } from "./use-pen-shortcuts";

afterEach(() => {
  document.body.innerHTML = "";
});

function setup(active = true) {
  const onPick = vi.fn();
  renderHook(() => usePenShortcuts({ enabled: true, active, onPick }));
  return onPick;
}

describe("ペンのキー", () => {
  it("P でペン、Shift+P で蛍光ペンに持ち替える（ペンを選んでいなくても）", () => {
    const onPick = setup(false);
    fireEvent.keyDown(document.body, { key: "p" });
    fireEvent.keyDown(document.body, { key: "P", shiftKey: true });
    expect(onPick.mock.calls).toEqual([["pen"], ["highlighter"]]);
  });

  it("E はペンを選んでいる間だけ消しゴムにする", () => {
    const off = setup(false);
    fireEvent.keyDown(document.body, { key: "e" });
    expect(off).not.toHaveBeenCalled();
    const on = setup(true);
    fireEvent.keyDown(document.body, { key: "e" });
    expect(on).toHaveBeenCalledExactlyOnceWith("eraser");
  });

  it("字を書いている間や、Ctrl・⌘ を押しながらのキーでは持ち替えない", () => {
    const onPick = setup();
    const input = document.createElement("textarea");
    document.body.append(input);
    fireEvent.keyDown(input, { key: "p" });
    fireEvent.keyDown(document.body, { key: "p", metaKey: true });
    fireEvent.keyDown(document.body, { key: "e", ctrlKey: true });
    expect(onPick).not.toHaveBeenCalled();
  });
});
