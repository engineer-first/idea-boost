import { render } from "@testing-library/react";
import { useRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAskReveal } from "./use-ask-reveal";

type Ask = Parameters<typeof useAskReveal>[0]["ask"];

const PANEL = new DOMRect(300, 600, 640, 100);

// 盤面（1280×800、倍率 1）と、下の中央の欄だけを置く。
function Board({
  ask,
  paused = false,
  onReveal,
}: {
  ask: Ask;
  paused?: boolean;
  onReveal: (...args: unknown[]) => void;
}) {
  const boardRef = useRef<HTMLDivElement>(null);
  useAskReveal({
    ask,
    paused,
    boardRef,
    getCamera: () => ({ x: 0, y: 0, zoom: 1 }),
    onRevealBounds: onReveal,
  });
  return (
    <div data-testid="room-board-view-root">
      <div ref={boardRef} data-rect="0,0,1280,800">
        <div data-next-path="prd" data-rect="900,100,200,80" />
        <div data-next-path="take" data-rect="1200,100,200,80" />
      </div>
      {ask ? <div data-testid="board-ask-bubble" /> : null}
    </div>
  );
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    callback();
    return 0;
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      if (this.getAttribute("data-testid") === "board-ask-bubble") return PANEL;
      const [x, y, width, height] = (
        this.getAttribute("data-rect") ?? "0,0,0,0"
      )
        .split(",")
        .map(Number);
      return new DOMRect(x, y, width, height);
    },
  );
  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
});

const box = (pick: string, x: number, y: number) => ({
  pick,
  x,
  y,
  width: 200,
  height: 100,
});

describe("「AI に頼む」欄に隠れる物を見える所まで寄せる", () => {
  it("選んだ物に欄が重ならなければ、盤面を動かさない", () => {
    const onReveal = vi.fn();
    render(
      <Board
        ask={{ boxes: [box("note:a", 400, 200)], placed: [] }}
        onReveal={onReveal}
      />,
    );
    expect(onReveal).not.toHaveBeenCalled();
  });

  it("選んだ物に欄が重なれば、丸ごと見えている次の道の札と一緒に見える所まで寄せる", () => {
    const onReveal = vi.fn();
    render(
      <Board
        ask={{ boxes: [box("note:a", 400, 550)], placed: [] }}
        onReveal={onReveal}
      />,
    );
    expect(onReveal).toHaveBeenCalledExactlyOnceWith(
      { x: 400, y: 550, width: 200, height: 100 },
      12,
      { x: 900, y: 100, width: 200, height: 80 },
    );
  });

  it("送って置いたカードは、見える所まで 1 度だけ寄せる", () => {
    const onReveal = vi.fn();
    const boxes = [box("note:a", 400, 200)];
    const { rerender } = render(
      <Board ask={{ boxes, placed: [] }} onReveal={onReveal} />,
    );
    const placed = [box("graph:new", 1270, 200)];
    rerender(<Board ask={{ boxes, placed }} onReveal={onReveal} />);
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(onReveal.mock.calls[0]?.[0]).toMatchObject({ x: 1270, y: 200 });
    rerender(
      <Board
        ask={{ boxes: [box("note:b", 500, 200)], placed }}
        onReveal={onReveal}
      />,
    );
    expect(onReveal).toHaveBeenCalledTimes(1);
  });

  it("ほかの人が選んだ物を動かしても、書いている人の盤面は動かさない", () => {
    const onReveal = vi.fn();
    const { rerender } = render(
      <Board
        ask={{ boxes: [box("note:a", 400, 200)], placed: [] }}
        onReveal={onReveal}
      />,
    );
    rerender(
      <Board
        ask={{ boxes: [box("note:a", 400, 620)], placed: [] }}
        onReveal={onReveal}
      />,
    );
    expect(onReveal).not.toHaveBeenCalled();
  });

  it("範囲選択の途中は動かさず、終わってから見直す", () => {
    const onReveal = vi.fn();
    const ask = { boxes: [box("note:a", 400, 620)], placed: [] };
    const { rerender } = render(<Board ask={ask} paused onReveal={onReveal} />);
    expect(onReveal).not.toHaveBeenCalled();
    rerender(<Board ask={ask} onReveal={onReveal} />);
    expect(onReveal).toHaveBeenCalledTimes(1);
  });
});
