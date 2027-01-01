import { act, fireEvent, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { RoomPhase } from "@/contracts/phase";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { getBoardPermissions } from "./board-permissions";
import { useBoardSelectionEdits } from "./use-board-selection-edits";

const ME = "11111111-1111-4111-8111-111111111111";
const FREE: RoomPhase = { kind: "free" };
const mine = (id: string, x = 0) => buildNote({ id, authorId: ME, x, y: 0 });

let board: HTMLElement;
beforeEach(() => {
  document.body.innerHTML =
    '<textarea id="composer"></textarea><div id="board" tabindex="-1"><button id="note"></button></div>';
  board = document.getElementById("board") as HTMLElement;
});
const focus = (id: string) => document.getElementById(id)?.focus();

function setup(
  overrides: Partial<Parameters<typeof useBoardSelectionEdits>[0]> = {},
) {
  const phase = overrides.phase ?? FREE;
  const notes = [mine("a"), mine("b", 20)];
  const calls: string[] = [];
  const onGroupArrange = vi.fn();
  const { result } = renderHook(() =>
    useBoardSelectionEdits({
      phase,
      notes,
      groups: [],
      selectedNotes: notes,
      selectedNoteId: "a",
      selectionIds: notes.map((note) => note.id),
      permissions: getBoardPermissions(phase),
      blocked: false,
      isPhoneBoard: false,
      currentUserId: ME,
      decidedNoteId: null,
      boardScrollerRef: { current: board },
      onSelect: (id) => calls.push(`選ぶ ${id}`),
      onNoteDelete: (id) => calls.push(`消す ${id}`),
      beforeDelete: (ids) => calls.push(`枝の子を留める ${ids}`),
      onGroupArrange,
      onGroupDelete: vi.fn(),
      ...overrides,
    }),
  );
  return { edits: result.current, calls, onGroupArrange };
}

it("選んだ付箋に、決定した付箋が混ざっていると消せない", () => {
  expect(setup().edits.canDelete).toBe(true);
  expect(setup({ decidedNoteId: "b" }).edits.canDelete).toBe(false);
  expect(
    setup({ selectedNotes: [mine("a")], decidedNoteId: "a" }).edits.canDelete,
  ).toBe(false);
});

it("付箋を消すときは、先に盤面へフォーカスを移し、選びを外し、枝の子を留めてから消す", () => {
  const { edits, calls } = setup();
  focus("note");
  act(() => edits.deleteSelection());
  expect(document.activeElement).toBe(board);
  expect(calls).toEqual([
    "選ぶ null",
    "枝の子を留める a,b",
    "消す a",
    "消す b",
  ]);

  calls.length = 0;
  focus("note");
  act(() => edits.deleteNote("b"));
  expect(document.activeElement).toBe(board);
  // 選んでいる付箋でなければ、選びは変えない。
  expect(calls).toEqual(["枝の子を留める b", "消す b"]);
});

it("盤面の外の書く欄にいるときは、付箋を消してもフォーカスを動かさない", () => {
  const { edits } = setup();
  focus("composer");
  act(() => edits.deleteSelection());
  expect(document.activeElement?.id).toBe("composer");
});

it("本流の整理の Ctrl+G は、スマホ縦と操作を止めている間は受けない", () => {
  const phase = buildPhaseStep(3);
  const pressGroup = (overrides: Parameters<typeof setup>[0]) => {
    const { onGroupArrange } = setup({ phase, ...overrides });
    board.focus();
    fireEvent.keyDown(board, { key: "g", ctrlKey: true });
    return onGroupArrange;
  };
  expect(pressGroup({ isPhoneBoard: true })).not.toHaveBeenCalled();
  expect(pressGroup({ blocked: true })).not.toHaveBeenCalled();
  // 離れた 2 枚はまだグループでないので、寄せてまとめるよう頼む。
  const apart = [mine("a"), mine("b", 2000)];
  expect(
    pressGroup({ notes: apart, selectedNotes: apart }),
  ).toHaveBeenCalledWith("group", ["a", "b"]);
});
