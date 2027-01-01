import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useBoardHistory } from "./use-board-history";

type Input = Parameters<typeof useBoardHistory>[0];

const action = (label: string, disabled = false) => ({
  label,
  reason: null,
  disabled,
});

/** 何も操作していない盤面。時刻（At）を入れた履歴だけが戻せる。 */
function setup() {
  const input = {
    moveHistory: {
      undoEntryAt: null as number | null,
      hasUndoEntry: false,
      pending: false,
      undoState: action("移動を元に戻す", true),
      redoState: action("移動をやり直す"),
      undo: vi.fn(),
      redo: vi.fn(),
      observeOutgoing: vi.fn(),
    },
    deleteUndo: {
      canUndo: false,
      count: 0,
      latestAt: null as number | null,
      observeOutgoing: vi.fn(),
    },
    onUndelete: vi.fn(),
    mindMapHistory: {
      undoAt: null as number | null,
      canRedo: false,
      pending: false,
      undo: vi.fn(() => "sent"),
      redo: vi.fn(() => "sent"),
      observeOutgoing: vi.fn(),
    },
    images: { undoAt: null as number | null, undo: vi.fn() },
    shapes: {
      undoAt: null as number | null,
      redoAt: null as number | null,
      undo: vi.fn(),
      redo: vi.fn(),
    },
    autoLayout: false,
    isDraggingNote: false,
  };
  const view = renderHook(() => useBoardHistory(input as unknown as Input));
  return {
    input,
    ...view,
    undo: () => {
      view.rerender();
      act(() => view.result.current.controls.onUndo());
    },
    redo: () => {
      view.rerender();
      act(() => view.result.current.controls.onRedo());
    },
  };
}

describe("useBoardHistory", () => {
  it("元に戻すは、移動・画面・枝・図形のうち、いちばん新しい操作を戻す", () => {
    const { input, undo } = setup();
    input.moveHistory.undoEntryAt = 1;
    input.moveHistory.hasUndoEntry = true;
    undo();
    expect(input.moveHistory.undo).toHaveBeenCalledTimes(1);
    input.images.undoAt = 2;
    undo();
    expect(input.images.undo).toHaveBeenCalledTimes(1);
    input.mindMapHistory.undoAt = 3;
    undo();
    expect(input.mindMapHistory.undo).toHaveBeenCalledTimes(1);
    input.shapes.undoAt = 4;
    undo();
    expect(input.shapes.undo).toHaveBeenCalledTimes(1);
    // 後から動かした付箋がいちばん新しければ、また移動を戻す。
    input.moveHistory.undoEntryAt = 5;
    undo();
    expect(input.moveHistory.undo).toHaveBeenCalledTimes(2);
  });

  it("戻せる移動が無いときだけ消した付箋を戻し、付箋を掴んでいる間は戻さない", () => {
    const { input, undo } = setup();
    input.deleteUndo.canUndo = true;
    input.deleteUndo.count = 2;
    input.deleteUndo.latestAt = 1;
    undo();
    expect(input.onUndelete).toHaveBeenCalledTimes(1);

    input.isDraggingNote = true;
    undo();
    input.isDraggingNote = false;
    input.moveHistory.hasUndoEntry = true;
    undo();
    expect(input.onUndelete).toHaveBeenCalledTimes(1);
    expect(input.moveHistory.undo).toHaveBeenCalledTimes(2);
  });

  it("やり直しは、戻した順の逆にたどる（図形を最後に戻したら、図形から）", () => {
    const { input, undo, redo } = setup();
    input.moveHistory.undoEntryAt = 2;
    input.moveHistory.hasUndoEntry = true;
    undo();
    input.moveHistory.undoEntryAt = null;
    input.moveHistory.hasUndoEntry = false;
    input.shapes.undoAt = 1;
    undo();
    input.shapes.undoAt = null;
    input.shapes.redoAt = 3;

    redo();
    expect(input.shapes.redo).toHaveBeenCalledTimes(1);
    expect(input.moveHistory.redo).not.toHaveBeenCalled();
    input.shapes.redoAt = null;
    redo();
    expect(input.moveHistory.redo).toHaveBeenCalledTimes(1);
  });

  it("マインドマップの部屋では、枝を戻した後に板を変えたら、やり直せない", () => {
    const { input, undo, rerender, result } = setup();
    input.autoLayout = true;
    input.mindMapHistory.undoAt = 1;
    undo();
    input.mindMapHistory.undoAt = null;
    input.mindMapHistory.canRedo = true;
    rerender();
    expect(result.current.controls.redo.disabled).toBe(false);

    act(() =>
      result.current.observeOutgoing({
        type: "branch:disconnect",
        childId: "11111111-1111-4111-8111-111111111111",
      }),
    );
    expect(result.current.controls.redo.disabled).toBe(true);
  });

  it("移動を戻す送信は、枝の新しい操作として数えない", () => {
    const { input, undo, result } = setup();
    const move = {
      type: "note:move",
      noteId: "11111111-1111-4111-8111-111111111111",
      x: 0,
      y: 0,
    } as const;
    input.moveHistory.undo.mockImplementation(() =>
      result.current.observeOutgoing(move),
    );
    undo();
    expect(input.moveHistory.observeOutgoing).toHaveBeenCalledWith(move);
    expect(input.mindMapHistory.observeOutgoing).not.toHaveBeenCalled();
    act(() => result.current.observeOutgoing(move));
    expect(input.mindMapHistory.observeOutgoing).toHaveBeenCalledTimes(1);
  });

  it("マインドマップの部屋では、枝とほかの操作を戻した順の逆にやり直す", () => {
    const { input, undo, redo, result } = setup();
    input.autoLayout = true;
    input.mindMapHistory.undoAt = 2;
    undo();
    input.mindMapHistory.undoAt = null;
    input.mindMapHistory.canRedo = true;
    input.moveHistory.undoEntryAt = 1;
    input.moveHistory.hasUndoEntry = true;
    undo();

    // ほかの操作をやり直す送信は、板を新しく変えたことにしない（枝のやり直しを消さない）。
    input.moveHistory.redo.mockImplementation(() =>
      result.current.observeOutgoing({
        type: "note:move",
        noteId: "11111111-1111-4111-8111-111111111111",
        x: 0,
        y: 0,
      }),
    );
    redo();
    expect(input.moveHistory.redo).toHaveBeenCalledTimes(1);
    expect(input.mindMapHistory.redo).not.toHaveBeenCalled();
    redo();
    expect(input.mindMapHistory.redo).toHaveBeenCalledTimes(1);
  });

  it("枝を戻す操作を送れなかったら、やり直せることにしない", () => {
    const { input, undo, rerender, result } = setup();
    input.autoLayout = true;
    input.mindMapHistory.undoAt = 1;
    input.mindMapHistory.canRedo = true;
    input.mindMapHistory.undo.mockReturnValue("blocked");
    undo();
    rerender();
    expect(result.current.controls.redo.disabled).toBe(true);
  });
});
