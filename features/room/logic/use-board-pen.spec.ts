import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildStroke } from "@/contracts/board-stroke.fixture";
import { useBoardPen } from "./use-board-pen";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const MINE = [
  buildStroke({ id: "first", authorId: ME }),
  buildStroke({ id: "second", authorId: ME }),
];

function setup(strokes = MINE) {
  const onAddStroke = vi.fn();
  const onEraseStrokes = vi.fn();
  const onRestoreStrokes = vi.fn();
  const view = renderHook(() =>
    useBoardPen({
      available: true,
      active: true,
      disconnected: false,
      currentUserId: ME,
      strokes,
      shapes: undefined,
      requestPen: () => true,
      onAddStroke,
      onEraseStrokes,
      onRestoreStrokes,
    }),
  );
  return { pen: view.result, onAddStroke, onEraseStrokes, onRestoreStrokes };
}

describe("フリーボードのペンの取り消し", () => {
  it("この画面で描いた線があれば、それを消す", () => {
    const { pen, onAddStroke, onEraseStrokes } = setup();
    let id: string | null = null;
    act(() => {
      id = pen.current.draw([0, 0, 10, 10]);
    });
    expect(onAddStroke).toHaveBeenCalledWith(
      expect.objectContaining({ id, kind: "pen", points: [0, 0, 10, 10] }),
    );
    act(() => pen.current.undo());
    expect(onEraseStrokes.mock.calls).toEqual([[[id]]]);
  });

  it("入り直した後など履歴が無ければ、自分の線を新しい順に 1 本ずつ消し、同じ線を二度送らない", () => {
    const { pen, onEraseStrokes } = setup();
    act(() => pen.current.undo());
    act(() => pen.current.undo());
    act(() => pen.current.undo());
    expect(onEraseStrokes.mock.calls).toEqual([[["second"]], [["first"]]]);
    expect(pen.current.canUndo).toBe(false);
  });

  it("ほかの人の線だけなら、取り消すものは無い", () => {
    const { pen, onEraseStrokes } = setup([
      buildStroke({ id: "theirs", authorId: OTHER }),
    ]);
    expect(pen.current.canUndo).toBe(false);
    act(() => pen.current.undo());
    expect(onEraseStrokes).not.toHaveBeenCalled();
  });

  it("消しゴムの 1 なぞりは、1 回の取り消しでまとめて戻す", () => {
    const { pen, onRestoreStrokes } = setup();
    act(() => pen.current.erase(["first", "second"], []));
    act(() => pen.current.undo());
    expect(onRestoreStrokes.mock.calls).toEqual([[["first", "second"]]]);
  });
});
