import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardBranch } from "@/contracts/board-branch";
import type { ServerMessage } from "@/contracts/room-protocol";
import { useBoardBranchEdits } from "./use-board-branch-edits";

const snapshot = { type: "snapshot", notes: [] as unknown } as ServerMessage;
const line = { x: 0, y: 0, width: 200 };

function setup(branches: BoardBranch[] = []) {
  const send = vi.fn(
    (_message: { type: string; operationId?: string }) => true,
  );
  const notes = {
    startNoteDrag: vi.fn(),
    cancelNoteDrag: vi.fn(),
    endNoteDrag: vi.fn(),
  };
  const onGrowFailed = vi.fn();
  const leftBranches = new Set<string>();
  const view = renderHook(() =>
    useBoardBranchEdits({
      send,
      branches,
      leftBranches,
      layoutOn: true,
      notes,
      currentUserId: "user-1",
      onGrowFailed,
    }),
  );
  return { send, notes, onGrowFailed, ...view };
}

describe("useBoardBranchEdits", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("つなぎ直した板に付箋が無ければ、返事を待っていた文と、その下に書いて送れなかった文を、まとめて 1 回だけ知らせる", () => {
    const { result, onGrowFailed } = setup();
    act(() => {
      result.current.board.onGrowBranch("root", "親", () => ["子", "孫"]);
      result.current.board.onGrowBranch("root", "別の枝", () => []);
    });
    act(() => {
      result.current.applyMessage(snapshot);
      result.current.applyMessage(snapshot);
    });
    expect(onGrowFailed).toHaveBeenCalledOnce();
    expect(onGrowFailed).toHaveBeenCalledWith(
      expect.stringContaining("親、子、孫、別の枝"),
    );
  });

  it("枝を断られたら、書いた文と、その下に書いた文を知らせる。ほかの操作の断りには答えない", () => {
    const { result, send, onGrowFailed } = setup();
    act(() => {
      result.current.board.onGrowBranch("root", "親", () => ["子"]);
    });
    const operationId = send.mock.calls[0]?.[0].operationId;
    const refused = (id: string | undefined) =>
      ({ type: "error", operationId: id }) as ServerMessage;
    expect(result.current.applyMessage(refused("ほかの操作"))).toBe(false);
    expect(onGrowFailed).not.toHaveBeenCalled();
    expect(result.current.applyMessage(refused(operationId))).toBe(true);
    expect(onGrowFailed).toHaveBeenCalledWith(
      expect.stringContaining("親、子"),
    );
  });

  it("並べ替えは届くまで先に見せ、3 秒たっても届かなければ元の並びへ戻す", () => {
    const saved = [
      { parentId: "root", childId: "a" },
      { parentId: "root", childId: "b" },
    ];
    const { result, send, notes } = setup(saved);
    act(() => {
      result.current.noteDrag.onNoteDragStart("b");
      result.current.board.onMindMapDropIntent({
        kind: "reorder",
        parentId: "root",
        childId: "b",
        beforeChildId: "a",
        line,
      });
      result.current.noteDrag.onNoteDragEnd("b", 10, 20);
    });
    expect(send).toHaveBeenCalledWith({
      type: "branch:connect",
      parentId: "root",
      childId: "b",
      beforeChildId: "a",
    });
    expect(result.current.branches.map(({ childId }) => childId)).toEqual([
      "b",
      "a",
    ]);
    // 子の付箋は並びの場所へ戻るので、置いた位置は保存しない。
    expect(notes.cancelNoteDrag).toHaveBeenCalledWith("b");
    expect(notes.endNoteDrag).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(2_999));
    expect(result.current.branches[0]?.childId).toBe("b");
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.branches).toEqual(saved);
  });

  it.each([
    { selected: ["root"], saved: false },
    { selected: ["root", "other"], saved: true },
  ])(
    "根を別の付箋へつないだとき、$selected.length 枚を掴んでいたら、置いた位置を保存するのは $saved",
    ({ selected, saved }) => {
      const { result, notes } = setup();
      act(() => {
        result.current.noteDrag.onNoteDragStart("root", selected);
        result.current.board.onMindMapDropIntent({
          kind: "connect",
          parentId: "target",
          childId: "root",
          from: { x: 0, y: 0 },
          to: { x: 1, y: 1 },
        });
        result.current.noteDrag.onNoteDragEnd("root", 10, 20);
      });
      expect(notes.endNoteDrag).toHaveBeenCalledTimes(saved ? 1 : 0);
      expect(notes.cancelNoteDrag).toHaveBeenCalledTimes(saved ? 0 : 1);
    },
  );
});
