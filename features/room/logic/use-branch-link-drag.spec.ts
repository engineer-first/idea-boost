import { act, renderHook } from "@testing-library/react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBranchLinkDrag } from "./use-branch-link-drag";

const box = (id: string, x: number) => ({
  id,
  x,
  y: 0,
  width: 160,
  height: 120,
});
const NOTES = [box("root", 0), box("child", 300), box("loose", 900)];
const BRANCHES = [{ parentId: "root", childId: "child" }];

function setup() {
  const onConnect = vi.fn();
  const scroller = document.createElement("div");
  const view = renderHook(() =>
    useBranchLinkDrag({
      notes: NOTES,
      branches: BRANCHES,
      boardScrollerRef: { current: scroller },
      liveCamera: undefined,
      camera: { x: 0, y: 0, zoom: 1 },
      onConnect,
    }),
  );
  const press = (noteId: string, side: "left" | "right" = "right") =>
    act(() =>
      view.result.current.start(
        noteId,
        {
          button: 0,
          pointerId: 1,
          clientX: 0,
          clientY: 0,
        } as ReactPointerEvent<HTMLButtonElement>,
        side,
      ),
    );
  return { ...view, onConnect, press };
}

const fire = (type: string, x = 0, y = 0) =>
  act(() => {
    window.dispatchEvent(
      Object.assign(new MouseEvent(type, { clientX: x, clientY: y }), {
        pointerId: 1,
      }),
    );
  });

afterEach(() => vi.useRealTimers());

describe("付箋の＋から引いてつなぐ", () => {
  it("指した付箋へ線を見せ、離すとつないで、続けて届く click を 1 回だけ飲み込む", () => {
    vi.useFakeTimers();
    const { result, onConnect, press } = setup();
    press("root");
    fire("pointermove", 950, 50);
    expect(result.current.target?.id).toBe("loose");
    expect(result.current.intent).toMatchObject({
      kind: "connect",
      parentId: "root",
      childId: "loose",
    });
    fire("pointerup", 950, 50);
    expect(onConnect.mock.calls).toEqual([["root", "loose", undefined]]);
    expect(result.current.intent).toBeNull();
    expect(result.current.consumeClick()).toBe(true);
    expect(result.current.consumeClick()).toBe(false);
  });

  it("click が届かなければ、次の Enter を飲み込まない", () => {
    vi.useFakeTimers();
    const { result, press } = setup();
    press("root");
    fire("pointermove", 950, 50);
    fire("pointerup", 950, 50);
    act(() => vi.runAllTimers());
    expect(result.current.consumeClick()).toBe(false);
  });

  it("押しただけ・つなげない所で離した・Escape では、つながない", () => {
    const { result, onConnect, press } = setup();
    press("root");
    fire("pointermove", 2, 2);
    fire("pointerup", 2, 2);
    expect(result.current.consumeClick()).toBe(false);

    press("root");
    fire("pointermove", 600, 2000);
    fire("pointerup", 600, 2000);

    press("root");
    fire("pointermove", 950, 50);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(result.current.intent).toBeNull();
    fire("pointerup", 950, 50);
    expect(onConnect).not.toHaveBeenCalled();
  });

  it("根の左の＋から引いたときだけ、左へ伸ばす", () => {
    const { onConnect, press } = setup();
    for (const source of ["root", "child"]) {
      press(source, "left");
      fire("pointermove", 950, 50);
      fire("pointerup", 950, 50);
    }
    expect(onConnect.mock.calls).toEqual([
      ["root", "loose", "left"],
      ["child", "loose", undefined],
    ]);
  });

  it("引いている途中で盤面が外れたら、離してもつながない", () => {
    const { onConnect, press, unmount } = setup();
    press("root");
    fire("pointermove", 950, 50);
    unmount();
    fire("pointerup", 950, 50);
    expect(onConnect).not.toHaveBeenCalled();
  });
});
