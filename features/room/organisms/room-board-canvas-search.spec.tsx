import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentProps, createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { getBoardPermissions } from "../logic/board-permissions";
import type { CanvasBounds } from "../logic/canvas-camera";
import { getIdeaMapWorldLayout } from "../logic/idea-value-feasibility-map";
import { RoomBoardCanvas } from "./room-board-canvas";

type Props = ComponentProps<typeof RoomBoardCanvas>;

function renderSearch(overrides: Partial<Props>) {
  const phase = overrides.phase ?? buildPhaseStep(3);
  const onFit = vi.fn((_bounds: CanvasBounds) => ({ x: 0, y: 0, zoom: 1 }));
  const props = {
    notes: [],
    groups: [],
    phase,
    decision: null,
    permissions: getBoardPermissions(phase),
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
    onAdoptNote: vi.fn(),
    onGroupCreate: vi.fn(),
    onGroupUpdateName: vi.fn(),
    onAddPrivateNote: vi.fn(),
    onPrivateNoteContentChange: vi.fn(),
    onPrivateNoteDelete: vi.fn(),
    onPrivateNoteDragStart: vi.fn(),
    remoteCursors: [],
    noteSearch: {
      open: true,
      onOpenChange: vi.fn(),
      onFit,
      onMove: vi.fn(() => true),
    },
    ...overrides,
  } as Props;
  render(<RoomBoardCanvas {...props} />);
  const type = (value: string) => {
    fireEvent.change(screen.getByRole("textbox", { name: "付箋を探す" }), {
      target: { value },
    });
    act(() => vi.advanceTimersByTime(200));
  };
  return { onFit, type };
}

describe("付箋の検索", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("まだ出していない付箋は、当たりにも枚数にも入れない", () => {
    const { onFit, type } = renderSearch({
      notes: [
        buildNote({ id: "a", content: "席が足りない", visibility: "shared" }),
        buildNote({ id: "b", content: "席を譲る", visibility: "private" }),
      ],
      privateNotes: [
        buildNote({ id: "c", content: "席の色", visibility: "private" }),
      ],
    });
    type("席");
    expect(screen.getByText("1/1")).toBeInTheDocument();
    type("譲る");
    expect(screen.getByText("なし")).toBeInTheDocument();
    type("色");
    expect(screen.getByText("なし")).toBeInTheDocument();
    expect(onFit).toHaveBeenCalledTimes(1);
  });

  it("2 軸マップの当たりへは、マップの上に描いた場所へ動く", () => {
    const { onFit, type } = renderSearch({
      phase: buildPhaseStep(3, 3),
      notes: [
        buildNote({
          id: "a",
          content: "席の予約",
          visibility: "shared",
          x: 50,
          y: 50,
        }),
      ],
    });
    type("席");
    const { plane } = getIdeaMapWorldLayout(0);
    const [bounds] = onFit.mock.calls[0];
    // 真ん中の付箋は、マップ面の真ん中にある。
    expect(bounds.x + bounds.width / 2).toBeCloseTo(plane.x + plane.width / 2);
    expect(bounds.y + bounds.height / 2).toBeCloseTo(
      plane.y + plane.height / 2,
    );
  });
});
