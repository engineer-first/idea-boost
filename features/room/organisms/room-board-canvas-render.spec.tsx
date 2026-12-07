import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentProps, createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildNotes } from "@/contracts/room-protocol.fixture";
import { getBoardPermissions } from "../logic/board-permissions";
import { RoomBoardCanvas } from "./room-board-canvas";

const renders = vi.hoisted(() => new Map<string, number>());

vi.mock("@/features/notes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/notes")>();
  function CountingNoteCard(props: ComponentProps<typeof actual.NoteCard>) {
    renders.set(props.note.id, (renders.get(props.note.id) ?? 0) + 1);
    return <actual.NoteCard {...props} />;
  }
  return { ...actual, NoteCard: CountingNoteCard };
});

function baseProps(): ComponentProps<typeof RoomBoardCanvas> {
  return {
    notes: buildNotes(3),
    groups: [],
    phase: buildPhaseStep(2),
    decision: null,
    permissions: getBoardPermissions(buildPhaseStep(2)),
    privateNotes: [],
    selectedNoteId: null,
    draggingNoteId: null,
    isDisconnected: false,
    boardInteractionBlocked: false,
    voteRemaining: { subjective: 5, objective: 10 },
    selectedVoteKind: null,
    pendingVoteOperations: [],
    dragGhost: null,
    boardScrollerRef: createRef<HTMLDivElement>(),
    ideaMapPlaneRef: createRef<HTMLDivElement>(),
    privateToolbarRef: createRef<HTMLDivElement>(),
    camera: { x: 0, y: 0, zoom: 1 },
    gridStyle: {},
    isPanning: false,
    onCanvasPointerDown: vi.fn(),
    onCanvasPointerMove: vi.fn(),
    onCanvasPointerEnd: vi.fn(),
    onPresencePointerMove: vi.fn(),
    onPresencePointerLeave: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onResetZoom: vi.fn(),
    onFitToNotes: vi.fn(),
    onIdeaMapResize: vi.fn(),
    onSelect: vi.fn(),
    onNoteDragStart: vi.fn(),
    onNoteContentChange: vi.fn(),
    onNoteDelete: vi.fn(),
    onNoteVote: vi.fn(),
    onNoteVoteRemove: vi.fn(),
    onNoteVoteStickerRemove: vi.fn(),
    onNoteVoteStickerDragStart: vi.fn(),
    isAdoptMode: false,
    adoptionFocusNoteId: null,
    onAdoptionFocusChange: vi.fn(),
    onAdoptNote: vi.fn(),
    onGroupCreate: vi.fn(),
    onGroupUpdateName: vi.fn(),
    onAddPrivateNote: vi.fn(),
    onPrivateNoteContentChange: vi.fn(),
    onPrivateNoteDelete: vi.fn(),
    onPrivateNoteDragStart: vi.fn(),
    remoteCursors: [],
  } as ComponentProps<typeof RoomBoardCanvas>;
}

describe("付箋カードの描き直し", () => {
  it("1 枚だけ位置が変わったときは、その付箋カードだけを描き直す", () => {
    const props = baseProps();
    const { rerender } = render(<RoomBoardCanvas {...props} />);
    renders.clear();
    const [first, second, third] = props.notes;
    rerender(
      <RoomBoardCanvas
        {...props}
        // 親は描き直しのたびに新しい関数・値の入れ物を渡す。
        onSelect={vi.fn()}
        onNoteDragStart={vi.fn()}
        voteRemaining={{ ...props.voteRemaining }}
        notes={[first, { ...second, x: second.x + 40 }, third]}
      />,
    );
    expect(renders.get(second.id)).toBe(1);
    expect(renders.get(first.id) ?? 0).toBe(0);
    expect(renders.get(third.id) ?? 0).toBe(0);
  });

  it("描き直さなかった付箋カードを押しても、最新の操作の受け口へ届く", () => {
    const props = baseProps();
    const { rerender } = render(<RoomBoardCanvas {...props} />);
    const latestSelect = vi.fn();
    rerender(<RoomBoardCanvas {...props} onSelect={latestSelect} />);
    const surface = screen.getAllByRole("button", { name: "付箋" })[0];
    act(() => {
      fireEvent.pointerDown(surface, { button: 0, pointerId: 1 });
      fireEvent.pointerUp(surface, { button: 0, pointerId: 1 });
    });
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(latestSelect).toHaveBeenCalledWith(
      props.notes[0].id,
      expect.anything(),
    );
  });
});
