import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { usePenTool } from "./use-pen-tool";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(captureAnalyticsEvent).mockClear();
});

function setup({
  penActive = true,
  requestPen = () => true,
}: {
  penActive?: boolean;
  requestPen?: () => boolean;
} = {}) {
  return renderHook(() => usePenTool({ penActive, requestPen }));
}

describe("ペンの道具の状態", () => {
  it("色はペンと蛍光ペンで別々に覚え、蛍光ペンは黄から始める", () => {
    const { result } = setup();
    act(() => result.current.pickColor("red"));
    act(() => result.current.pickKind("highlighter", "click"));
    expect(result.current.color).toBe("yellow");
    act(() => result.current.pickColor("green"));
    act(() => result.current.pickKind("pen", "click"));
    expect(result.current.color).toBe("red");
    act(() => result.current.pickKind("highlighter", "click"));
    expect(result.current.color).toBe("green");
  });

  it("キーで持ち替えるとペンを持ち、消しゴムから戻す", () => {
    const requestPen = vi.fn(() => true);
    const { result } = setup({ penActive: false, requestPen });
    act(() => result.current.pickFromKey("highlighter"));
    expect(requestPen).toHaveBeenCalledOnce();
    expect(result.current.kind).toBe("highlighter");
    expect(captureAnalyticsEvent).toHaveBeenCalledExactlyOnceWith(
      "free_board_pen",
      { action: "kind", kind: "highlighter", via: "key" },
    );
  });

  it("操作の途中などでペンに持ち替えられないときは、種類も計測も変えない", () => {
    const { result } = setup({ penActive: false, requestPen: () => false });
    act(() => result.current.pickFromKey("highlighter"));
    expect(result.current.kind).toBe("pen");
    expect(captureAnalyticsEvent).not.toHaveBeenCalled();
  });

  it("E はペンを持っている間だけ消しゴムにする", () => {
    const off = setup({ penActive: false });
    act(() => off.result.current.pickFromKey("eraser"));
    expect(off.result.current.erasing).toBe(false);
    const on = setup();
    act(() => on.result.current.pickFromKey("eraser"));
    expect(on.result.current.erasing).toBe(true);
    act(() => on.result.current.pickFromKey("pen"));
    expect(on.result.current.erasing).toBe(false);
  });

  it("同じものを選び直しても数えず、変えた種類（何色か・どの太さかは送らない）だけを数える", () => {
    const { result } = setup();
    act(() => result.current.pickColor("black"));
    act(() => result.current.pickWidth(4));
    act(() => result.current.pickColor("blue"));
    act(() => result.current.pickWidth(8));
    act(() => result.current.setErasing(true, "click"));
    act(() => result.current.noteUndo());
    expect(vi.mocked(captureAnalyticsEvent).mock.calls).toEqual([
      ["free_board_pen", { action: "color", via: "click" }],
      ["free_board_pen", { action: "width", via: "click" }],
      ["free_board_pen", { action: "eraser", via: "click" }],
      ["free_board_pen", { action: "undo", via: "click" }],
    ]);
  });
});
