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

describe("ペンを持っている間の取り消し・やり直しのキー", () => {
  function setupHistory(canUndo: boolean, canRedo: boolean) {
    const history = { canUndo, canRedo, undo: vi.fn(), redo: vi.fn() };
    const onBoardKey = vi.fn();
    document.body.addEventListener("keydown", onBoardKey);
    renderHook(() =>
      usePenShortcuts({
        enabled: true,
        active: true,
        onPick: vi.fn(),
        history,
      }),
    );
    return { history, onBoardKey };
  }

  it("Ctrl/⌘+Z でペンの操作を戻し、Shift も押すとやり直す。板の取り消しには渡さない", () => {
    const { history, onBoardKey } = setupHistory(true, true);
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    fireEvent.keyDown(document.body, {
      key: "Z",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(history.undo).toHaveBeenCalledOnce();
    expect(history.redo).toHaveBeenCalledOnce();
    expect(onBoardKey).not.toHaveBeenCalled();
  });

  it("ペンに戻せる操作が無ければ、板の取り消しに任せる", () => {
    const { history, onBoardKey } = setupHistory(false, false);
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    expect(history.undo).not.toHaveBeenCalled();
    expect(onBoardKey).toHaveBeenCalledOnce();
  });

  it("字を書いている欄の Ctrl/⌘+Z は、その欄に任せる", () => {
    const { history } = setupHistory(true, true);
    const input = document.createElement("textarea");
    document.body.append(input);
    fireEvent.keyDown(input, { key: "z", metaKey: true });
    expect(history.undo).not.toHaveBeenCalled();
  });
});
