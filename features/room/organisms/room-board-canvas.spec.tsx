import {
  act,
  cleanup,
  fireEvent,
  type RenderOptions,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { getNoteHeight } from "@/contracts/board";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { NOTE_COLOR_PALETTE } from "@/contracts/room-protocol";
import {
  buildDecision,
  buildNote,
  buildNotes,
} from "@/contracts/room-protocol.fixture";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { getBoardPermissions } from "../logic/board-permissions";
import {
  getIdeaMapWorldLayout,
  getIdeaMapWorldNotePosition,
  IDEA_MAP_WORLD_Y_AXIS_WIDTH,
} from "../logic/idea-value-feasibility-map";
import { mockPhoneWidth } from "../logic/use-wide-board.fixture";
import { SkippedStepsProvider } from "../molecules/skipped-steps-context";
import { RoomBoardCanvas } from "./room-board-canvas";

function setup(
  overrides: Partial<Parameters<typeof RoomBoardCanvas>[0]> = {},
  renderOptions?: RenderOptions,
) {
  const props = {
    notes: buildNotes(2),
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
    onAdoptNote: vi.fn(),
    onGroupCreate: vi.fn(),
    onGroupUpdateName: vi.fn(),
    onAddPrivateNote: vi.fn(),
    onPrivateNoteContentChange: vi.fn(),
    onPrivateNoteDelete: vi.fn(),
    onPrivateNoteDragStart: vi.fn(),
    remoteCursors: [],
    ...overrides,
  };
  const { rerender: rerenderView, unmount } = render(
    <RoomBoardCanvas {...props} />,
    renderOptions,
  );
  return {
    props,
    rerender: (element = <RoomBoardCanvas {...props} />) =>
      rerenderView(element),
    unmount,
  };
}

describe("2軸マップはボードの上に置く", () => {
  it.each([2, 3, 4, 5])(
    "3-%iはマップと付箋をボードのカメラに載せ、付箋の大きさは広さで変えない",
    (step) => {
      const note = buildNote({ id: "placed", x: 50, y: 50 });
      setup({
        phase: buildPhaseStep(step, 3),
        notes: [note],
        ideaMapSizeLevel: 4,
        camera: { x: 30, y: -20, zoom: 0.5 },
      });
      const canvas = screen.getByTestId("board-canvas");
      expect(canvas.style.transform).toBe(
        "translate3d(30px, -20px, 0px) scale(0.5)",
      );
      const map = screen.getByTestId("idea-value-feasibility-map");
      expect(canvas).toContainElement(map);
      const { plane } = getIdeaMapWorldLayout(4);
      expect(map.style.left).toBe(`${plane.x - IDEA_MAP_WORLD_Y_AXIS_WIDTH}px`);
      expect(map.style.top).toBe(`${plane.y}px`);
      const placed = screen.getByTestId(
        "idea-value-feasibility-map-note-placed",
      );
      expect(placed).toHaveAttribute("data-map-x", "50");
      expect(placed).toHaveAttribute("data-map-y", "50");
      const position = getIdeaMapWorldNotePosition(
        { feasibility: 50, value: 50 },
        getNoteHeight(note.content, note.fontSize),
        plane,
      );
      expect(placed.style.left).toBe(`${position.left}px`);
      expect(placed.style.top).toBe(`${position.top}px`);
      expect(placed.style.transform).toBe("");
    },
  );
});

describe("2軸マップの全体表示でも付箋の本文を読める大きさにする", () => {
  it.each([2, 4, 5])(
    "3-%iは縮小しても本文を画面上12pxに保ち、付箋ごとの文字サイズにかかわらずそろえる",
    (step) => {
      setup({
        phase: buildPhaseStep(step, 3),
        notes: [
          buildNote({ id: "small", x: 20, y: 20, fontSize: 12 }),
          buildNote({ id: "large", x: 80, y: 80, fontSize: 24 }),
        ],
        camera: { x: 0, y: 0, zoom: 0.5 },
      });
      for (const id of ["small", "large"]) {
        const note = screen.getByTestId(
          `idea-value-feasibility-map-note-${id}`,
        );
        expect(within(note).getByRole("textbox").style.fontSize).toBe("24px");
      }
    },
  );

  it("等倍では本文を既定の16pxで表示する", () => {
    setup({
      phase: buildPhaseStep(4, 3),
      notes: [buildNote({ id: "large", x: 80, y: 80, fontSize: 24 })],
      camera: { x: 0, y: 0, zoom: 1 },
    });
    const note = screen.getByTestId("idea-value-feasibility-map-note-large");
    expect(within(note).getByRole("textbox").style.fontSize).toBe("16px");
  });
});

function openPrivateNotesToolbar() {
  const toolbar = screen.getByTestId("private-notes-toolbar");
  const openButton = within(toolbar).queryByRole("button", {
    name: "マイ付箋を開く",
  });
  if (openButton) fireEvent.click(openButton);
  return toolbar;
}

function hexColorToRgb(hexColor: string): string {
  const channels = [1, 3, 5].map((offset) =>
    Number.parseInt(hexColor.slice(offset, offset + 2), 16),
  );
  return `rgb(${channels.join(", ")})`;
}

describe("RoomBoardCanvas", () => {
  it("タイマー停止中は付箋の採用対象を表示しない", () => {
    const phase = buildPhaseStep(5);

    setup({
      phase,
      permissions: getBoardPermissions(phase),
      boardInteractionBlocked: true,

      isAdoptMode: true,
      notes: [
        buildNote({
          id: "note-1",
          content: "採用候補",
          visibility: "shared",
        }),
      ],
    });

    expect(
      screen.queryByRole("button", { name: /採用する.+:/ }),
    ).not.toBeInTheDocument();
  });
  it("自分の発表順を待っている間もマイ付箋をドラッグできる", () => {
    const onPrivateNoteDragStart = vi.fn();
    setup({
      phase: buildPhaseStep(2),
      permissions: getBoardPermissions(buildPhaseStep(2)),
      privateNotes: [buildNote({ id: "private-1", visibility: "private" })],
      canPublishPrivateNote: false,
      onPrivateNoteDragStart,
    });

    const toolbar = openPrivateNotesToolbar();
    const note = within(toolbar).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(note, { pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(note, {
      buttons: 1,
      pointerId: 1,
      clientX: 40,
      clientY: 40,
    });

    expect(onPrivateNoteDragStart).toHaveBeenCalledOnce();
  });

  it("自分の番でない人がマイ付箋を一覧の外へ運ぶと、一覧の近くでまだ共有できないと示す", () => {
    const props = {
      phase: buildPhaseStep(2),
      permissions: getBoardPermissions(buildPhaseStep(2)),
      privateNotes: [buildNote({ id: "private-1", visibility: "private" })],
      canPublishPrivateNote: false,
    };
    const { props: rendered, rerender } = setup(props);
    const toolbar = openPrivateNotesToolbar();
    expect(within(toolbar).getByRole("status")).toHaveTextContent(
      "自分の番で発表できます",
    );

    rerender(<RoomBoardCanvas {...rendered} privateNotePublishBlocked />);

    expect(within(toolbar).getByRole("status")).toHaveTextContent(
      "自分の番になったら出せます",
    );
  });

  it.each([
    ["1-2・2-2", buildPhaseStep(2)],
    ["3-2", buildPhaseStep(2, 3)],
  ])(
    "%s で自分の番にマイ付箋を出し終えたら、欄の案内を「次の人へ」へ向ける",
    (_label, phase) => {
      const props = {
        phase,
        permissions: getBoardPermissions(phase),
        privateNotes: [buildNote({ id: "private-1", visibility: "private" })],
        canPublishPrivateNote: true,
      };
      const { props: rendered, rerender } = setup(props);
      const toolbar = openPrivateNotesToolbar();
      expect(within(toolbar).getByRole("status")).toHaveTextContent(
        "ひとこと説明しよう",
      );
      // 自分の番は上の帯「あなたの順番です」が伝えるので、欄では繰り返さない。
      expect(within(toolbar).getByRole("status")).not.toHaveTextContent(
        "あなたの番です",
      );

      // 最後の1枚を一覧の外へ運んでいる間は、まだ出し終えていない。
      rerender(
        <RoomBoardCanvas
          {...rendered}
          privateNotes={[]}
          dragPreview={{
            note: props.privateNotes[0],
            left: 640,
            top: 180,
            width: 192,
            height: 144,
          }}
        />,
      );
      expect(within(toolbar).getByRole("status")).toHaveTextContent(
        "ひとこと説明しよう",
      );

      rerender(
        <RoomBoardCanvas {...rendered} privateNotes={[]} dragPreview={null} />,
      );

      const status = within(toolbar).getByRole("status");
      expect(status).toHaveTextContent(
        "説明が終わったら「次の人へ」を押して交代しよう。",
      );
      expect(status).not.toHaveTextContent("全部出せました");
      expect(status).not.toHaveTextContent("ドラッグしても出せます");
    },
  );

  it("全員の発表が終わったら、マイ付箋の欄で番を待つ案内を出さない", () => {
    setup({
      phase: buildPhaseStep(2),
      permissions: getBoardPermissions(buildPhaseStep(2)),
      privateNotes: [buildNote({ id: "private-1", visibility: "private" })],
      canPublishPrivateNote: false,
      sharingTurnOver: true,
    });
    const toolbar = openPrivateNotesToolbar();
    const status = within(toolbar).getByRole("status");
    expect(status).toHaveTextContent("発表は終わりました");
    expect(status).not.toHaveTextContent("自分の番で発表できます");
  });

  it("ドラッグ権利の応答前もドラッグ中の候補操作を隠し、終了後に選択表示へ戻す", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      permissions: getBoardPermissions(buildPhaseStep(5)),

      selectedNoteId: "note-1",
      onNoteExclude: vi.fn(),
    });
    const action = screen.getAllByRole("button", { name: /^除外する/ })[0];
    expect(action).toHaveClass("opacity-100");
    rerender(<RoomBoardCanvas {...props} localDraggingNoteId="note-1" />);
    expect(action).toHaveClass("opacity-0");
    rerender();
    expect(action).toHaveClass("opacity-100");
  });

  it("選んだ付箋の除外をマウスで押したら、選択を外し、フォーカスを盤面へ戻す", () => {
    const onNoteExclude = vi.fn();
    const { props } = setup({
      phase: buildPhaseStep(5),
      permissions: getBoardPermissions(buildPhaseStep(5)),
      selectedNoteId: "note-1",
      onNoteExclude,
    });
    const action = screen.getAllByRole("button", { name: /^除外する/ })[0];
    act(() => action.focus());

    fireEvent.click(action, { detail: 1 });

    expect(onNoteExclude).toHaveBeenCalledWith("note-1");
    expect(props.onSelect).toHaveBeenCalledWith(null);
    // ボタンは盤面の外の層にある。隠れたボタンにフォーカスを残さず、盤面のキー操作を保つ。
    expect(screen.getByTestId("board-scroller")).toHaveFocus();
  });

  it("選んだ付箋の除外をキーボードで押したら、選択もフォーカスも動かさない", () => {
    const { props } = setup({
      phase: buildPhaseStep(5),
      permissions: getBoardPermissions(buildPhaseStep(5)),
      selectedNoteId: "note-1",
      onNoteExclude: vi.fn(),
    });
    const action = screen.getAllByRole("button", { name: /^除外する/ })[0];
    act(() => action.focus());

    fireEvent.click(action, { detail: 0 });

    expect(props.onSelect).not.toHaveBeenCalled();
    expect(action).toHaveFocus();
  });

  it("付箋を選んでも、付箋の文字の大きさを変える操作は出さない", () => {
    const phase = buildPhaseStep(2);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [buildNote({ id: "note-1" }), buildNote({ id: "note-2" })],
      selectedNoteIds: ["note-1", "note-2"],
    });

    expect(
      screen.queryByTestId("note-font-size-controls"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "付箋の文字を大きく" }),
    ).not.toBeInTheDocument();
  });

  it.each([4, 5])("3-%iでは無限マップのサイズ操作を表示しない", (step) => {
    const phase = buildPhaseStep(step, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
    });

    expect(
      screen.queryByTestId("idea-map-size-controls-hud"),
    ).not.toBeInTheDocument();
  });

  it.each([2, 3])(
    "3-%iではマップの右下の角で広さを変えると、全員へ送る広さの段階を渡す",
    (step) => {
      const phase = buildPhaseStep(step, 3);
      const { props } = setup({
        phase,
        permissions: getBoardPermissions(phase),
        ideaMapSizeLevel: 4,
        ideaMapSizeInitialized: true,
      });
      const slider = screen.getByRole("slider", { name: /マップの広さ/ });
      expect(screen.getByTestId("board-canvas")).toContainElement(slider);
      fireEvent.keyDown(slider, { key: "ArrowRight" });
      expect(props.onIdeaMapResize).toHaveBeenCalledExactlyOnceWith(5);
    },
  );

  it("手のひらツールの間は、マップの端の帯を出さず角のつまみだけを残す", () => {
    const phase = buildPhaseStep(2, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      ideaMapSizeInitialized: true,
      interactionTool: "hand",
    });
    expect(
      screen.queryByTestId("idea-map-resize-handle-e"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("slider", { name: /マップの広さ/ })).toBeVisible();
  });

  it("付箋のドラッグ中は、マップの端と角で広さを変えられない", () => {
    const phase = buildPhaseStep(2, 3);
    const { props } = setup({
      phase,
      permissions: getBoardPermissions(phase),
      ideaMapSizeLevel: 4,
      ideaMapSizeInitialized: true,
      ideaMapIsDragging: true,
    });
    const slider = screen.getByRole("slider", { name: /マップの広さ/ });
    expect(slider).toHaveAttribute("aria-disabled", "true");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(props.onIdeaMapResize).not.toHaveBeenCalled();
  });

  it.each([4, 5])("3-%iではマップの端と角のつまみを出さない", (step) => {
    const phase = buildPhaseStep(step, 3);
    setup({ phase, permissions: getBoardPermissions(phase) });
    expect(
      screen.queryByTestId("idea-map-resize-frame"),
    ).not.toBeInTheDocument();
  });

  it("3-2の左下に共通操作を表示し、ズームを操作できる", () => {
    const phase = buildPhaseStep(2, 3);
    const moveHistory = {
      undo: { label: "付箋の移動", reason: null, disabled: false },
      redo: { label: "付箋の移動", reason: null, disabled: false },
      pending: false,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
    };
    const { props } = setup({
      phase,
      permissions: getBoardPermissions(phase),

      moveHistory,
    });

    const tools = screen.getByTestId("board-tools-hud");
    expect(tools).toContainElement(screen.getByTestId("canvas-zoom-controls"));
    expect(
      screen.getByRole("button", { name: "移動を元に戻す" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "移動をやり直す" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "キャンバスを縮小" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "付箋全体を表示" }),
    ).toBeInTheDocument();

    // マップはボードの上にあるので、ズームと全体表示はボードのカメラを動かす。
    expect(tools).toContainElement(
      screen.getByTestId("idea-map-size-controls-hud"),
    );
    fireEvent.click(screen.getByRole("button", { name: "キャンバスを拡大" }));
    expect(props.onZoomIn).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "付箋全体を表示" }));
    expect(props.onFitToNotes).toHaveBeenCalledOnce();
  });

  describe("スマホ縦", () => {
    it("3-2では道具の切り替え・移動の履歴・ズーム・マップの広さの操作を出さない", () => {
      mockPhoneWidth();
      const phase = buildPhaseStep(2, 3);
      setup({
        phase,
        permissions: getBoardPermissions(phase),
        moveHistory: {
          undo: { label: "付箋の移動", reason: null, disabled: false },
          redo: { label: "付箋の移動", reason: null, disabled: false },
          pending: false,
          onUndo: vi.fn(),
          onRedo: vi.fn(),
        },
      });
      for (const name of [
        "選択ツール",
        "手のひらツール",
        "移動を元に戻す",
        "移動をやり直す",
        "キャンバスを拡大",
        "キャンバスを縮小",
        "付箋全体を表示",
      ])
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("idea-map-size-controls-hud"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("idea-map-resize-frame"),
      ).not.toBeInTheDocument();
    });

    it("共有中のリアクションの入口は残す", () => {
      mockPhoneWidth();
      const phase = buildPhaseStep(2, 1);
      setup({
        phase,
        permissions: getBoardPermissions(phase),
        reactionControls: () => <button type="button">リアクション</button>,
      });
      expect(
        screen.getByRole("button", { name: "リアクション" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "キャンバスを拡大" }),
      ).not.toBeInTheDocument();
    });
  });

  it("3-3にも共通ズーム・履歴操作を表示する", () => {
    const phase = buildPhaseStep(3, 3);
    const { props } = setup({
      phase,
      permissions: getBoardPermissions(phase),

      moveHistory: {
        undo: { label: "付箋の移動", reason: null, disabled: false },
        redo: { label: "付箋の移動", reason: null, disabled: false },
        pending: false,
        onUndo: vi.fn(),
        onRedo: vi.fn(),
      },
    });

    expect(
      screen.getByRole("button", { name: "移動を元に戻す" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "キャンバスを拡大" }),
    ).toBeInTheDocument();
    // マップもボードの上にあるので、方向キーで視野を動かせる。
    expect(screen.getByTestId("canvas-zoom-bar")).toHaveAttribute(
      "aria-description",
      "方向キーで視野を移動、PageUp・PageDownで上下に読む。視野とズームの変更は自分だけの表示です",
    );

    fireEvent.click(screen.getByRole("button", { name: "キャンバスを拡大" }));
    expect(props.onZoomIn).toHaveBeenCalledOnce();
    fireEvent.click(
      screen.getByRole("button", { name: /^\d+% ズームを100%に戻す$/ }),
    );
    expect(props.onResetZoom).toHaveBeenCalledOnce();
  });

  it("採用選択モードは候補だけを明示し、対象ボタンの操作を通知する", () => {
    const onAdoptNote = vi.fn();
    setup({
      phase: buildPhaseStep(5),

      isAdoptMode: true,
      onAdoptNote,
      notes: [
        buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
        buildNote({
          id: "note-2",
          content: "候補外B",
          visibility: "shared",
          excluded: true,
        }),
      ],
    });

    fireEvent.click(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
    );
    expect(onAdoptNote).toHaveBeenCalledWith("note-1");
    expect(
      screen.queryByRole("button", { name: "採用する付箋: 候補外B" }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-adopt-mode",
      "true",
    );
  });

  // 決定するモードの手がかりは、オーナーが選んだ案 E（はんこのカーソル）。マウスでは
  // カーソルが小さなはんこになり、キーボードとタブレットのタップでは付箋の上にはんこを置いて示す。
  it("採用選択中に候補へポインターかフォーカスを合わせた間だけ、その付箋にはんこのカーソルを示す", () => {
    setup({
      phase: buildPhaseStep(5),
      isAdoptMode: true,
      notes: [
        buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
        buildNote({ id: "note-2", content: "候補B", visibility: "shared" }),
      ],
    });
    const cardOf = (id: string) =>
      screen
        .getAllByTestId("note-card")
        .find(
          (card) => card.getAttribute("data-note-id") === id,
        ) as HTMLElement;
    const targetA = screen.getByRole("button", { name: "採用する付箋: 候補A" });
    const targetB = screen.getByRole("button", { name: "採用する付箋: 候補B" });
    expect(screen.queryByTestId("decide-stamp-cursor")).not.toBeInTheDocument();

    fireEvent.pointerEnter(targetA, { pointerType: "mouse" });
    expect(
      within(cardOf("note-1")).getByTestId("decide-stamp-cursor"),
    ).toHaveAttribute("data-kind", "pointer");
    // はんこの横に押し方のヒント（「クリックで決定」など）は出さない。
    expect(
      within(cardOf("note-1")).getByTestId("decide-stamp-cursor").textContent,
    ).toBe("決定");
    expect(targetA).toHaveClass("cursor-none");
    expect(
      within(cardOf("note-2")).queryByTestId("decide-stamp-cursor"),
    ).toBeNull();
    fireEvent.pointerLeave(targetA, { pointerType: "mouse" });
    expect(screen.queryByTestId("decide-stamp-cursor")).not.toBeInTheDocument();

    fireEvent.focus(targetB);
    expect(
      within(cardOf("note-2")).getByTestId("decide-stamp-cursor"),
    ).toHaveAttribute("data-kind", "keyboard");
    expect(
      within(cardOf("note-2")).getByTestId("decide-stamp-cursor").textContent,
    ).toBe("決定");
    fireEvent.blur(targetB);
    expect(screen.queryByTestId("decide-stamp-cursor")).not.toBeInTheDocument();
  });

  it("マウスで押してフォーカスが入っても、キーボードのはんこに変えない", () => {
    setup({
      phase: buildPhaseStep(5),
      isAdoptMode: true,
      notes: [
        buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
      ],
    });
    const target = screen.getByRole("button", { name: "採用する付箋: 候補A" });
    fireEvent.pointerEnter(target, { pointerType: "mouse" });
    fireEvent.pointerDown(target, {
      pointerType: "mouse",
      button: 0,
      isPrimary: true,
    });
    fireEvent.focus(target);
    expect(screen.getByTestId("decide-stamp-cursor")).toHaveAttribute(
      "data-kind",
      "pointer",
    );
  });

  it("タブレットのタップは、1 回目ではんこを置いて示し、同じ付箋をもう一度タップすると決める", () => {
    const onAdoptNote = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      isAdoptMode: true,
      onAdoptNote,
      notes: [
        buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
        buildNote({ id: "note-2", content: "候補B", visibility: "shared" }),
      ],
    });
    const tap = (target: HTMLElement) => {
      fireEvent.pointerEnter(target, { pointerType: "touch" });
      fireEvent.pointerDown(target, {
        pointerType: "touch",
        button: 0,
        isPrimary: true,
      });
      fireEvent.pointerUp(target, { pointerType: "touch", button: 0 });
      fireEvent.pointerLeave(target, { pointerType: "touch" });
      // 指では pointerup の後にフォーカスが入る。
      fireEvent.focus(target);
      fireEvent.click(target, { detail: 1 });
    };
    const targetA = screen.getByRole("button", { name: "採用する付箋: 候補A" });
    const targetB = screen.getByRole("button", { name: "採用する付箋: 候補B" });

    tap(targetA);
    expect(onAdoptNote).not.toHaveBeenCalled();
    expect(screen.getByTestId("decide-stamp-cursor")).toHaveAttribute(
      "data-kind",
      "touch",
    );
    expect(screen.getByTestId("decide-stamp-cursor").textContent).toBe("決定");
    tap(targetB);
    expect(onAdoptNote).not.toHaveBeenCalled();
    tap(targetB);
    expect(onAdoptNote).toHaveBeenCalledWith("note-2");
  });

  describe("タップで置いたはんこと、押して入ったフォーカスの後片付け", () => {
    const twoNotes = () => [
      buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
      buildNote({ id: "note-2", content: "候補B", visibility: "shared" }),
    ];
    const tap = (target: HTMLElement) => {
      fireEvent.pointerEnter(target, { pointerType: "touch" });
      fireEvent.pointerDown(target, {
        pointerType: "touch",
        button: 0,
        isPrimary: true,
      });
      fireEvent.pointerUp(target, { pointerType: "touch", button: 0 });
      fireEvent.pointerLeave(target, { pointerType: "touch" });
      fireEvent.focus(target);
      fireEvent.click(target, { detail: 1 });
    };
    const candidate = (content: string) =>
      screen.getByRole("button", { name: `採用する付箋: ${content}` });
    const stampOn = (id: string) =>
      within(screen.getByTestId(`board-note-${id}`)).queryByTestId(
        "decide-stamp-cursor",
      );

    it("タッチ対応の PC で、タップで置いた後にマウスで別の付箋へ重ねると、マウスのはんこに切り替える", () => {
      setup({ phase: buildPhaseStep(5), isAdoptMode: true, notes: twoNotes() });
      tap(candidate("候補A"));
      fireEvent.blur(candidate("候補A"));
      fireEvent.pointerEnter(candidate("候補B"), { pointerType: "mouse" });
      expect(stampOn("note-2")).toHaveAttribute("data-kind", "pointer");
      expect(stampOn("note-1")).toBeNull();
    });

    it("タップで置いた付箋が除外されたら置いた状態を捨て、戻しても 1 回のタップでは決めない", () => {
      const onAdoptNote = vi.fn();
      const { props, rerender } = setup({
        phase: buildPhaseStep(5),
        isAdoptMode: true,
        notes: twoNotes(),
        onAdoptNote,
      });
      tap(candidate("候補A"));
      fireEvent.blur(candidate("候補A"));
      rerender(
        <RoomBoardCanvas
          {...props}
          notes={[{ ...props.notes[0], excluded: true }, props.notes[1]]}
        />,
      );
      fireEvent.pointerEnter(candidate("候補B"), { pointerType: "mouse" });
      expect(stampOn("note-2")).toHaveAttribute("data-kind", "pointer");
      fireEvent.pointerLeave(candidate("候補B"), { pointerType: "mouse" });

      rerender(<RoomBoardCanvas {...props} />);
      tap(candidate("候補A"));
      expect(onAdoptNote).not.toHaveBeenCalled();
    });

    it("指で押してドラッグ・取り消しになった後に Tab で入ると、キーボードのはんこを出す", () => {
      setup({ phase: buildPhaseStep(5), isAdoptMode: true, notes: twoNotes() });
      const target = candidate("候補A");
      fireEvent.pointerDown(target, {
        pointerType: "touch",
        button: 0,
        isPrimary: true,
      });
      fireEvent.pointerCancel(target, { pointerType: "touch" });
      fireEvent.focus(target);
      expect(stampOn("note-1")).toHaveAttribute("data-kind", "keyboard");
    });
  });

  it("スマホ縦のタップは、下のシートで読んでから決めるので、1 回で候補を渡す", () => {
    mockPhoneWidth();
    const onAdoptNote = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      isAdoptMode: true,
      onAdoptNote,
      notes: [
        buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
      ],
    });
    const target = screen.getByRole("button", { name: "採用する付箋: 候補A" });
    fireEvent.pointerDown(target, {
      pointerType: "touch",
      button: 0,
      isPrimary: true,
    });
    fireEvent.pointerUp(target, { pointerType: "touch", button: 0 });
    fireEvent.click(target, { detail: 1 });
    expect(onAdoptNote).toHaveBeenCalledWith("note-1");
  });

  it.each([
    ["手のひらツールに切り替える", { interactionTool: "hand" as const }],
    [
      "ほかの人が別の付箋を決定する",
      { decision: buildDecision({ noteId: "note-2" }) },
    ],
    ["接続が切れる", { isDisconnected: true }],
  ])("はんこのカーソルを示した付箋でも、%sと押せないので消す", (_, change) => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      isAdoptMode: true,
      notes: [
        buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
        buildNote({ id: "note-2", content: "候補B", visibility: "shared" }),
      ],
    });
    fireEvent.pointerEnter(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
    );
    expect(screen.getByTestId("decide-stamp-cursor")).toBeVisible();

    rerender(<RoomBoardCanvas {...props} {...change} />);
    expect(screen.queryByTestId("decide-stamp-cursor")).not.toBeInTheDocument();
  });

  it("フォーカスしていた候補が除外されたら、ほかの候補へポインターを合わせるとはんこのカーソルを示す", () => {
    const notes = [
      buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
      buildNote({ id: "note-2", content: "候補B", visibility: "shared" }),
    ];
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      isAdoptMode: true,
      notes,
    });
    fireEvent.focus(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
    );
    rerender(
      <RoomBoardCanvas
        {...props}
        notes={[{ ...notes[0], excluded: true }, notes[1]]}
      />,
    );

    fireEvent.pointerEnter(
      screen.getByRole("button", { name: "採用する付箋: 候補B" }),
    );
    expect(screen.getByTestId("decide-stamp-cursor")).toBeVisible();
  });

  it("採用選択中でなければ、付箋にはんこのカーソルを示さない", () => {
    setup({
      phase: buildPhaseStep(5),
      isAdoptMode: false,
      notes: [
        buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
      ],
    });
    fireEvent.pointerEnter(screen.getAllByTestId("note-card")[0]);
    expect(screen.queryByTestId("decide-stamp-cursor")).not.toBeInTheDocument();
  });

  it.each([buildPhaseStep(5), buildPhaseStep(4, 2), buildPhaseStep(5, 3)])(
    "%j の決定済み状態では別の候補も再採用できない",
    (phase) => {
      setup({
        phase,
        permissions: getBoardPermissions(phase),

        isAdoptMode: true,
        decision: buildDecision({ noteId: "note-1", phase: phase.phase }),
        notes: buildNotes(2),
      });
      expect(
        screen.queryByRole("button", { name: /採用する.+:/ }),
      ).not.toBeInTheDocument();
    },
  );

  it.each([buildPhaseStep(5), buildPhaseStep(4, 2), buildPhaseStep(5, 3)])(
    "%j の採用選択中も切断・非共有の候補には採用領域を出さない",
    (phase) => {
      const { props, rerender } = setup({
        phase,
        permissions: getBoardPermissions(phase),

        isAdoptMode: true,
        notes: [buildNote({ visibility: "private" })],
      });
      const targets = () =>
        screen.queryAllByRole("button", { name: /採用する.+:/ });
      expect(targets()).toHaveLength(0);
      const notes = buildNotes(2);
      rerender(<RoomBoardCanvas {...props} notes={notes} isDisconnected />);
      expect(targets()).toHaveLength(0);
      rerender(<RoomBoardCanvas {...props} notes={notes} />);
      expect(targets()).toHaveLength(2);
      rerender(<RoomBoardCanvas {...props} notes={notes} />);
      expect(targets()).toHaveLength(2);
    },
  );

  it("通常キャンバスの採用候補は透明な操作面とポインターを維持する", () => {
    setup({
      phase: buildPhaseStep(5),

      isAdoptMode: true,
      notes: [
        buildNote({ content: "通常キャンバス候補", visibility: "shared" }),
      ],
    });

    expect(
      screen.getByRole("button", {
        name: "採用する付箋: 通常キャンバス候補",
      }),
    ).toHaveClass("border-transparent", "cursor-pointer", "inset-0");
  });

  it("アイデアマップの採用候補も透明な操作面とポインターを維持する", () => {
    const phase = buildPhaseStep(5, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),

      isAdoptMode: true,
      notes: [
        buildNote({ content: "アイデアマップ候補", visibility: "shared" }),
      ],
    });

    expect(
      screen.getByRole("button", {
        name: "採用するアイデア: アイデアマップ候補",
      }),
    ).toHaveClass("border-transparent", "cursor-pointer", "inset-0");
  });

  it.each([
    ["通常キャンバス", buildPhaseStep(5)],
    ["アイデアマップ", buildPhaseStep(5, 3)],
  ] as const)(
    "%s の候補に乗せる・フォーカスする間だけ、自分の画面にはんこのカーソルを示す",
    (_label, phase) => {
      setup({
        phase,
        permissions: getBoardPermissions(phase),

        isAdoptMode: true,
        notes: [
          buildNote({ id: "note-1", content: "候補", visibility: "shared" }),
        ],
      });
      const target = screen.getByRole("button", { name: /採用する.+: 候補/ });
      const stamp = () => screen.queryByTestId("decide-stamp-cursor");

      const card = screen.getByTestId("note-card");

      // 見ている候補の枠も、ほかの参加者から届く知らせではなく、自分の操作だけで出す。
      fireEvent.pointerEnter(target);
      expect(stamp()).toBeInTheDocument();
      expect(card).toHaveAttribute("data-adoption-focused", "true");
      fireEvent.pointerLeave(target);
      expect(stamp()).not.toBeInTheDocument();
      expect(card).not.toHaveAttribute("data-adoption-focused");
      fireEvent.focus(target);
      expect(stamp()).toBeInTheDocument();
      expect(card).toHaveAttribute("data-adoption-focused", "true");
      fireEvent.blur(target);
      expect(stamp()).not.toBeInTheDocument();
      expect(card).not.toHaveAttribute("data-adoption-focused");
    },
  );

  it("決定するモードを抜けて入り直すと、前の候補のはんこを残さず、いま乗せている候補に示す", () => {
    const notes = [
      buildNote({ id: "note-1", content: "前回の候補", visibility: "shared" }),
      buildNote({ id: "note-2", content: "今回の候補", visibility: "shared" }),
    ];
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),

      isAdoptMode: true,
      notes,
    });
    const stampOn = (id: string) =>
      within(screen.getByTestId(`board-note-${id}`)).queryByTestId(
        "decide-stamp-cursor",
      );

    fireEvent.focus(
      screen.getByRole("button", { name: "採用する付箋: 前回の候補" }),
    );
    expect(stampOn("note-1")).toHaveAttribute("data-kind", "keyboard");

    rerender(<RoomBoardCanvas {...props} isAdoptMode={false} />);
    rerender(<RoomBoardCanvas {...props} isAdoptMode />);
    fireEvent.pointerEnter(
      screen.getByRole("button", { name: "採用する付箋: 今回の候補" }),
    );

    expect(stampOn("note-1")).toBeNull();
    expect(stampOn("note-2")).toHaveAttribute("data-kind", "pointer");
    expect(
      screen
        .getByTestId("board-note-note-1")
        .querySelector("[data-adoption-focused]"),
    ).toBeNull();
  });

  it("乗せている候補がほかの人に除外されて戻されても、乗せていない付箋に枠とはんこを出し直さない", () => {
    const notes = [
      buildNote({ id: "note-1", content: "候補A", visibility: "shared" }),
      buildNote({ id: "note-2", content: "候補B", visibility: "shared" }),
    ];
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),

      isAdoptMode: true,
      notes,
    });
    const frame = () => screen.getByTestId("board-note-note-1");

    fireEvent.pointerEnter(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
      { pointerType: "mouse" },
    );
    expect(frame().querySelector("[data-adoption-focused]")).not.toBeNull();

    // 当たり判定ごと消えるので、leave は届かない。
    rerender(
      <RoomBoardCanvas
        {...props}
        notes={[{ ...notes[0], excluded: true }, notes[1]]}
      />,
    );
    rerender(<RoomBoardCanvas {...props} notes={notes} />);

    expect(frame().querySelector("[data-adoption-focused]")).toBeNull();
    expect(
      within(frame()).queryByTestId("decide-stamp-cursor"),
    ).not.toBeInTheDocument();
  });

  it("非ホストにも確定済み付箋の緑枠とはんこを示す", () => {
    setup({
      phase: buildPhaseStep(5),

      decision: {
        phase: 1,
        noteId: "note-1",
        decidedBy: "11111111-1111-4111-8111-111111111111",
      },
      notes: [buildNote({ id: "note-1", visibility: "shared" })],
    });

    expect(screen.getByTestId("note-card")).toHaveAttribute(
      "data-decided",
      "true",
    );
    expect(
      screen.getByRole("status", { name: "取り組む課題に決定済み" }),
    ).toBeInTheDocument();
  });

  describe("採用した付箋とはんこを周りに重ねない", () => {
    const longContent =
      "長い問いの本文を、付箋が縦に伸びるまで書き続ける。".repeat(4);
    const decidedCard = () =>
      screen
        .getAllByTestId("note-card")
        .find((card) => card.hasAttribute("data-decided"));

    it("2-4 で長い付箋の右 8px に除外済みの付箋があると、はんこを右上以外に押し、右へは広げない", () => {
      const phase = buildPhaseStep(4, 2);
      setup({
        phase,
        permissions: getBoardPermissions(phase),
        decision: buildDecision({ noteId: "adopted", phase: 2 }),
        notes: [
          buildNote({ id: "adopted", x: 0, y: 0, content: longContent }),
          buildNote({
            id: "excluded",
            x: 208,
            y: 0,
            content: longContent,
            excluded: true,
          }),
        ],
      });

      const card = decidedCard();
      expect(card).toHaveAttribute(
        "data-stamp-corner",
        expect.stringMatching(/^(bottom-right|top-left)$/),
      );
      expect(card?.style.getPropertyValue("--decided-note-origin")).toMatch(
        /^100% /,
      );
    });

    it("1-5 で周りが空いている短い付箋は、中心から広げて右上にはんこを押す", () => {
      const phase = buildPhaseStep(5);
      setup({
        phase,
        permissions: getBoardPermissions(phase),
        decision: buildDecision({ noteId: "adopted", phase: 1 }),
        notes: [
          buildNote({ id: "adopted", x: 0, y: 0 }),
          buildNote({ id: "other", x: 400, y: 0 }),
        ],
      });

      const card = decidedCard();
      expect(card).toHaveAttribute("data-stamp-corner", "top-right");
      expect(card?.style.getPropertyValue("--decided-note-origin")).toBe(
        "50% 50%",
      );
    });

    it("1-5 で除外により1枚だけの枠に分かれた長い付箋は、はんこを枠のグループ名に重ねない下へ押す", () => {
      const phase = buildPhaseStep(5);
      setup({
        phase,
        permissions: getBoardPermissions(phase),
        decision: buildDecision({ noteId: "adopted", phase: 1 }),
        groups: [
          {
            id: "group-1",
            name: "移動の困りごと",
            noteIds: ["adopted", "excluded", "member"],
          },
        ],
        notes: [
          buildNote({ id: "adopted", x: 0, y: 0, content: longContent }),
          buildNote({ id: "excluded", x: 240, y: 0, excluded: true }),
          buildNote({ id: "member", x: 480, y: 0 }),
        ],
      });

      expect(decidedCard()).toHaveAttribute(
        "data-stamp-corner",
        "bottom-right",
      );
    });
  });

  it("scroller の pointer leave 座標を presence handler へ渡す", () => {
    const onPresencePointerLeave = vi.fn();
    setup({ onPresencePointerLeave });

    fireEvent.pointerLeave(screen.getByTestId("board-scroller"), {
      pointerId: 4,
      clientX: 650,
      clientY: 120,
    });

    expect(onPresencePointerLeave).toHaveBeenCalledWith(
      expect.objectContaining({ clientX: 650, clientY: 120 }),
    );
  });

  it("他ユーザーの名前付きカーソルを表示し、個人向け切り替え操作を表示しない", () => {
    setup({
      remoteCursors: [
        {
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Taro",
          color: "green",
          x: 120,
          y: 240,
          draggingNoteId: null,
          lastSeenAt: Date.now(),
          isIdle: false,
        },
      ],
    });

    expect(screen.getByText("Taro")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /参加者のカーソル/ }),
    ).not.toBeInTheDocument();
  });

  it.each([1, 2, 3, 4])(
    "付箋には書いた人の名前を出さない（1-%i、DESIGN.md）",
    (step) => {
      const authorId = "22222222-2222-4222-8222-222222222222";
      const note = buildNote({ authorId, content: "朝の通学がつらい" });
      setup({
        phase: buildPhaseStep(step),
        permissions: getBoardPermissions(buildPhaseStep(step)),
        notes: [note],
        decision: buildDecision({ noteId: note.id, decidedBy: authorId }),
        remoteCursors: [
          {
            userId: authorId,
            name: "Taro",
            color: "green",
            x: 120,
            y: 240,
            draggingNoteId: null,
            lastSeenAt: Date.now(),
            isIdle: false,
          },
        ],
      });

      // 名前はカーソルにだけ出し、付箋の文字・読み上げの名前・ツールチップには出さない。
      expect(screen.getByText("Taro")).toBeInTheDocument();
      const stickies = document.querySelectorAll('[data-slot="sticky-note"]');
      expect(stickies.length).toBeGreaterThan(0);
      for (const sticky of stickies) {
        expect(sticky.textContent).not.toContain("Taro");
        for (const element of [sticky, ...sticky.querySelectorAll("*")]) {
          for (const attribute of ["aria-label", "title", "alt"]) {
            expect(element.getAttribute(attribute) ?? "").not.toContain("Taro");
          }
        }
      }
    },
  );

  it("pointer captureを失ったらキャンバスのパンを終了する", () => {
    const { props } = setup();
    fireEvent.lostPointerCapture(screen.getByTestId("board-scroller"));

    expect(props.onCanvasPointerEnd).toHaveBeenCalledOnce();
  });

  it("パン・ズーム後の camera で board 座標を画面座標へ変換する", () => {
    setup({
      camera: { x: 30, y: -20, zoom: 2 },
      remoteCursors: [
        {
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Taro",
          color: "green",
          x: 100,
          y: 200,
          draggingNoteId: null,
          lastSeenAt: Date.now(),
          isIdle: false,
        },
      ],
    });

    expect(
      screen.getByTestId("remote-cursor-22222222-2222-4222-8222-222222222222"),
    ).toHaveStyle({ transform: "translate3d(230px, 380px, 0)" });
  });

  it("表示中のカメラが進むと、描き直しを待たずに盤面・方眼・カーソル・倍率の表示を合わせる", () => {
    let live = { x: 0, y: 0, zoom: 1 };
    const listeners = new Set<() => void>();
    const liveCamera = {
      get: () => live,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      toDisplayZoom: (zoom: number) => zoom,
    };
    setup({
      camera: { x: 0, y: 0, zoom: 1 },
      liveCamera,
      gridStyle: { backgroundPosition: "-1px -1px" },
      remoteCursors: [
        {
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Taro",
          color: "green",
          x: 100,
          y: 200,
          draggingNoteId: null,
          lastSeenAt: Date.now(),
          isIdle: false,
        },
      ],
    });

    act(() => {
      live = { x: 30, y: -20, zoom: 2 };
      for (const listener of listeners) listener();
    });

    expect(screen.getByTestId("board-canvas").style.transform).toBe(
      "translate3d(30px, -20px, 0px) scale(2)",
    );
    expect(
      screen.getByTestId("remote-cursor-22222222-2222-4222-8222-222222222222"),
    ).toHaveStyle({ transform: "translate3d(230px, 380px, 0)" });
    expect(
      screen.getByTestId("board-scroller").style.backgroundPosition,
    ).not.toBe("-1px -1px");
    expect(screen.getByText("200%")).toBeInTheDocument();
  });

  it("参加者が離脱しても残ったカーソルの名前ラベル位置を維持する", () => {
    const firstCursor = {
      userId: "22222222-2222-4222-8222-222222222222",
      name: "Taro",
      color: "green" as const,
      x: 100,
      y: 200,
      draggingNoteId: null,
      lastSeenAt: Date.now(),
      isIdle: false,
    };
    const remainingCursor = {
      userId: "33333333-3333-4333-8333-333333333333",
      name: "Hanako",
      color: "blue" as const,
      x: 100,
      y: 200,
      draggingNoteId: null,
      lastSeenAt: Date.now(),
      isIdle: false,
    };
    const { props, rerender } = setup({
      remoteCursors: [firstCursor, remainingCursor],
    });
    const labelTransform =
      screen.getByText("Hanako").parentElement?.style.transform;

    rerender(<RoomBoardCanvas {...props} remoteCursors={[remainingCursor]} />);

    expect(screen.getByText("Hanako").parentElement?.style.transform).toBe(
      labelTransform,
    );
  });

  it("参加者や名前の長さが違っても、名前の札をカーソルから同じ位置に置く", () => {
    const base = {
      color: "green" as const,
      x: 100,
      y: 200,
      draggingNoteId: null,
      lastSeenAt: Date.now(),
      isIdle: false,
    };
    setup({
      remoteCursors: [
        {
          ...base,
          userId: "22222222-2222-4222-8222-222222222222",
          name: "まめ",
        },
        {
          ...base,
          userId: "22222222-2222-4222-8222-222222222223",
          name: "とても長い名前の参加者さん",
        },
        {
          ...base,
          userId: "22222222-2222-4222-8222-222222222224",
          name: "Long English Display Name",
        },
      ],
    });

    const labels = [
      "まめ",
      "とても長い名前の参加者さん",
      "Long English Display Name",
    ]
      .map((name) => screen.getByText(name).parentElement)
      .map((label) => ({
        className: label?.className,
        transform: label?.style.transform,
      }));
    expect(labels[1]).toEqual(labels[0]);
    expect(labels[2]).toEqual(labels[0]);
  });

  it("2軸マップを拡大・縮小しても、ほかの人のカーソルと名前の札を画面上で同じ大きさに保つ", () => {
    const phase = buildPhaseStep(3, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      camera: { x: 0, y: 0, zoom: 2 },
      remoteCursors: [
        {
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Taro",
          color: "green",
          x: 50,
          y: 50,
          draggingNoteId: null,
          lastSeenAt: Date.now(),
          isIdle: false,
        },
      ],
    });

    expect(
      screen.getByTestId("remote-cursor-22222222-2222-4222-8222-222222222222"),
    ).toHaveInlineStyle({ transform: "scale(0.5)" });
  });

  it("付箋を配置する（success）", () => {
    setup({ notes: buildNotes(3) });

    expect(screen.getAllByTestId("note-card")).toHaveLength(3);
  });

  it("付箋が 0 件でも共有付箋の空状態メッセージを表示しない", () => {
    setup({ notes: [] });

    expect(
      screen.queryByText("共有付箋はまだありません"),
    ).not.toBeInTheDocument();
  });

  it("決定ステップで候補が0件なら空状態を示し、ゴーストは同じ場所に残す", () => {
    const phase = buildPhaseStep(5);
    setup({
      phase,
      permissions: getBoardPermissions(phase),

      notes: [buildNote({ id: "note-1", excluded: true, x: 120, y: 240 })],
    });

    expect(
      screen.getByText("候補がありません。除外済みの付箋を戻してください。"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("board-note-note-1")).toHaveStyle({
      left: "120px",
      top: "240px",
    });
  });

  it("通常候補を候補外より後に描画し、明示したz-indexで前面に保つ", () => {
    const phase = buildPhaseStep(5);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [
        buildNote({ id: "active", excluded: false, stackOrder: 1 }),
        buildNote({ id: "excluded", excluded: true, stackOrder: 9 }),
      ],
    });

    const cards = screen.getAllByTestId("note-card");
    expect(cards.map((card) => card.dataset.noteId)).toEqual([
      "excluded",
      "active",
    ]);
    expect(cards[0]).toHaveClass("z-0");
    expect(cards[1]).toHaveClass("z-10");
    expect(cards[0].parentElement).toHaveStyle({ zIndex: "0" });
    expect(cards[1].parentElement).toHaveStyle({ zIndex: "1" });
  });

  it("候補外付箋にはキーボードで投票できない", () => {
    const phase = buildPhaseStep(4);
    const onNoteVote = vi.fn();
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      selectedVoteKind: "subjective",
      notes: [buildNote({ id: "excluded", excluded: true })],
      onNoteVote,
    });

    fireEvent.keyDown(
      screen.getByRole("button", {
        name: "除外済みの付箋",
      }),
      { key: "Enter" },
    );

    expect(onNoteVote).not.toHaveBeenCalled();
  });

  it("キーボードで2票目を貼ると、1枚目のシールと重ならない位置へ送る", () => {
    const phase = buildPhaseStep(4);
    const onNoteVote = vi.fn();
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      selectedVoteKind: "objective",
      notes: [
        buildNote({
          id: "voted",
          content: "2票目を貼る付箋",
          dotVoteStickers: [
            {
              id: "00000000-0000-4000-8000-000000000001",
              kind: "objective",
              x: 0.5,
              y: 0.5,
            },
          ],
        }),
      ],
      onNoteVote,
    });

    fireEvent.keyDown(
      screen.getByRole("button", { name: /付箋（「いいね」シールを貼る）/ }),
      { key: "Enter" },
    );

    expect(onNoteVote).toHaveBeenCalledTimes(1);
    const [noteId, kind, x, y] = onNoteVote.mock.calls[0];
    expect([noteId, kind]).toEqual(["voted", "objective"]);
    expect(Math.hypot((x - 0.5) * 200, (y - 0.5) * 150)).toBeGreaterThanOrEqual(
      28,
    );
  });

  it("ボード背景をクリックすると onSelect(null) で選択を解除する", () => {
    const onSelect = vi.fn();
    setup({ onSelect });

    fireEvent.pointerDown(screen.getByTestId("board-canvas"), {
      pointerId: 1,
    });

    fireEvent.pointerUp(screen.getByTestId("board-canvas"));

    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("近接する付箋からグループ枠を描画する", () => {
    setup({
      phase: buildPhaseStep(3),
      notes: [
        buildNote({ id: "note-1", x: 100, y: 100 }),
        buildNote({ id: "note-2", x: 350, y: 100 }),
      ],
    });

    expect(screen.getByTestId("note-group-card")).toBeInTheDocument();
  });

  it("Step 1-2 では近接する付箋のグループ枠を描画しない", () => {
    setup({
      phase: buildPhaseStep(2),
      notes: [
        buildNote({ id: "note-1", x: 100, y: 100 }),
        buildNote({ id: "note-2", x: 350, y: 100 }),
      ],
      groups: [
        { id: "group-1", name: "既存グループ", noteIds: ["note-1", "note-2"] },
      ],
    });

    expect(screen.queryByTestId("note-group-card")).not.toBeInTheDocument();
  });

  it("Step 1-4 では無所属の付箋が近接しても仮グループを描画しない", () => {
    setup({
      phase: buildPhaseStep(4),
      notes: [
        buildNote({ id: "note-1", x: 100, y: 100 }),
        buildNote({ id: "note-2", x: 350, y: 100 }),
      ],
    });

    expect(screen.queryByTestId("note-group-card")).not.toBeInTheDocument();
  });

  it.each([4, 5])(
    "Step 1-%i では所属する付箋が離れてもグループ名と枠を保つ",
    (step) => {
      const { props, rerender } = setup({
        phase: buildPhaseStep(step),
        notes: [
          buildNote({ id: "note-1", x: 100, y: 100 }),
          buildNote({ id: "note-2", x: 350, y: 100 }),
        ],
        groups: [{ id: "g1", name: "課題A", noteIds: ["note-1", "note-2"] }],
      });
      rerender(
        <RoomBoardCanvas
          {...props}
          notes={[props.notes[0], { ...props.notes[1], x: 900 }]}
        />,
      );
      // 離れた付箋まで枠を伸ばさず、まとまりごとに同じ名前の枠を描く。
      expect(screen.getAllByText("課題A")).toHaveLength(2);
      const frames = screen.getAllByTestId("note-group-card");
      expect(frames).toHaveLength(2);
      expect(frames[0]).toHaveStyle({ left: "84px" });
      expect(frames[1]).toHaveStyle({ left: "884px" });
    },
  );

  it("Step 1-5 では別グループを近づけても両方の名前を保ち、無所属の付箋を枠へ取り込まない", () => {
    setup({
      phase: buildPhaseStep(5),
      notes: [
        buildNote({ id: "a1", x: 100, y: 100 }),
        buildNote({ id: "a2", x: 310, y: 100 }),
        buildNote({ id: "b1", x: 100, y: 200 }),
        buildNote({ id: "b2", x: 310, y: 200 }),
        buildNote({ id: "free", x: 530, y: 100 }),
      ],
      groups: [
        { id: "a", name: "課題A", noteIds: ["a1", "a2"] },
        { id: "b", name: "課題B", noteIds: ["b1", "b2"] },
      ],
    });
    expect(screen.getByText("課題A")).toBeInTheDocument();
    expect(screen.getByText("課題B")).toBeInTheDocument();
    for (const frame of screen.getAllByTestId("note-group-card"))
      expect(frame).toHaveStyle({ width: "442px" });
  });

  it.each([2, 3, 4, 5])(
    "フェーズ3 Step3-%i では近接付箋や既存グループを描画しない",
    (step) => {
      setup({
        phase: buildPhaseStep(step, 3),
        notes: [
          buildNote({ id: "note-1", x: 100, y: 100 }),
          buildNote({ id: "note-2", x: 350, y: 100 }),
        ],
        groups: [
          {
            id: "group-1",
            name: "フェーズ1の残存グループ",
            noteIds: ["note-1", "note-2"],
          },
        ],
      });

      expect(screen.queryByTestId("note-group-card")).not.toBeInTheDocument();
    },
  );

  it("ドラッグ中のゴースト付箋を描画する", () => {
    const ghost = buildNote({ id: "ghost-note", content: "運んでいる付箋" });
    setup({ dragGhost: { note: ghost, x: 120, y: 80 } });

    expect(screen.getByText("運んでいる付箋")).toBeInTheDocument();
  });

  it("マイ付箋へ戻す間はポインターに追従する固定プレビューを描画する", () => {
    const note = buildNote({ id: "returning-note", content: "戻している付箋" });
    setup({
      dragPreview: {
        note,
        left: 640,
        top: 180,
        width: 192,
        height: 144,
      },
    });

    expect(screen.getByTestId("private-note-drag-preview")).toHaveStyle({
      left: "640px",
      top: "180px",
      width: "192px",
      height: "144px",
    });
    expect(screen.getByTestId("private-note-drag-preview").parentElement).toBe(
      document.body,
    );
  });

  it("保存待ちの下書きがある付箋のドラッグプレビューには下書きの本文を出す", () => {
    const note = buildNote({ id: "edited-note", content: "直す前の本文" });
    setup({
      draftValue: (noteId) =>
        noteId === "edited-note" ? "直した本文" : undefined,
      dragPreview: { note, left: 640, top: 180, width: 192, height: 144 },
    });

    const preview = screen.getByTestId("private-note-drag-preview");
    expect(preview).toHaveTextContent("直した本文");
    expect(preview).not.toHaveTextContent("直す前の本文");
  });

  it("3-2のマイ付箋ドラッグプレビューを、置いた後と同じ画面上12pxの本文で描画する", () => {
    const note = buildNote({
      id: "map-private-preview",
      content: "マップへ運ぶ",
      fontSize: 18,
    });
    setup({
      phase: buildPhaseStep(2, 3),
      dragPreview: {
        note,
        left: 320,
        top: 240,
        width: 100,
        height: 75,
        noteDisplayScale: 0.5,
        unscaledNoteHeight: 150,
      },
    });

    const preview = screen.getByTestId("private-note-drag-preview");
    expect(preview).toHaveStyle({
      left: "320px",
      top: "240px",
      width: "200px",
      height: "150px",
      transform: "scale(0.5)",
      transformOrigin: "top left",
    });
    const body = screen.getByText("マップへ運ぶ");
    expect(body).toHaveStyle({ fontSize: "24px", lineHeight: "36px" });
    // 150px の枠から上下の p-2 を除いた高さに収まる行数で「…」に省く。
    expect(body.style.webkitLineClamp).toBe(String(Math.floor(134 / 36)));
  });

  it("ボードの上のマイ付箋ドラッグプレビューを、置いた後の付箋と同じ文字・余白でボードの倍率に拡大する", () => {
    const note = buildNote({
      id: "board-private-preview",
      content: "ボードへ運ぶ\n2行目",
      fontSize: 18,
    });
    setup({
      dragPreview: {
        note,
        left: 320,
        top: 240,
        width: 300,
        height: 225,
        boardZoom: 1.5,
        unscaledNoteHeight: 150,
      },
    });

    const preview = screen.getByTestId("private-note-drag-preview");
    expect(preview).toHaveStyle({
      left: "320px",
      top: "240px",
      width: "200px",
      height: "150px",
      transform: "scale(1.5)",
      transformOrigin: "top left",
    });
    // 盤面の付箋の本文（付箋の文字の大きさ・1.5 倍の行の高さ・改行を保つ）と同じにする。
    const body = screen.getByText(/ボードへ運ぶ/);
    expect(body).toHaveStyle({ fontSize: "18px", lineHeight: "27px" });
    expect(body).toHaveClass("whitespace-pre-wrap", "px-2", "pt-2");
    expect(body).not.toHaveClass("text-sm");
  });

  it.each(NOTE_COLOR_PALETTE)(
    "%s のドラッグゴースト本文は両キャンバスで対応色の前景を使う",
    (color) => {
      const normalPhase = buildPhaseStep(2);
      const mapPhase = buildPhaseStep(2, 3);
      const ghost = buildNote({
        id: `ghost-${color}`,
        color,
        content: `運んでいる付箋 ${color}`,
      });

      for (const phase of [normalPhase, mapPhase]) {
        const { unmount } = setup({
          phase,
          permissions: getBoardPermissions(phase),
          dragGhost: { note: ghost, x: 120, y: 80 },
        });

        const ghostText = screen.getByText(`運んでいる付箋 ${color}`);
        expect(ghostText.style.color).toBe(
          hexColorToRgb(NOTE_COLOR_STYLES[color].foregroundColor),
        );
        expect(ghostText).not.toHaveClass("dark:text-slate-50");
        unmount();
      }
    },
  );

  it.each([
    ["通常ボード", buildPhaseStep(5)],
    ["2軸マップ", buildPhaseStep(5, 3)],
  ] as const)(
    "%sでは小さいstackOrderの決定付箋を最大値の一つ上へ出し、ドラッグはさらに上・候補外は0にする",
    (_label, phase) => {
      const notes = [
        buildNote({ id: "decided", stackOrder: 1 }),
        buildNote({ id: "front", stackOrder: 1500 }),
        buildNote({ id: "own", stackOrder: 4 }),
        buildNote({ id: "remote", stackOrder: 5 }),
        buildNote({ id: "excluded", stackOrder: 2000, excluded: true }),
      ];
      const { props, rerender } = setup({
        phase,
        permissions: getBoardPermissions(phase),
        notes,
        decision: buildDecision({ noteId: "decided", phase: phase.phase }),
        draggingNoteId: "own",
        remoteCursors: [
          {
            userId: "22222222-2222-4222-8222-222222222222",
            name: "Taro",
            color: "green",
            x: 50,
            y: 50,
            draggingNoteId: "remote",
            lastSeenAt: Date.now(),
            isIdle: false,
          },
        ],
      });
      const wrapper = (id: string) =>
        screen.getByTestId(
          phase.phase === 3
            ? `idea-value-feasibility-map-note-${id}`
            : `board-note-${id}`,
        );
      expect(wrapper("decided")).toHaveStyle({ zIndex: "2001" });
      expect(wrapper("front")).toHaveStyle({ zIndex: "1500" });
      expect(wrapper("own")).toHaveStyle({ zIndex: "2147483647" });
      expect(wrapper("remote")).toHaveStyle({ zIndex: "2147483647" });
      expect(wrapper("excluded")).toHaveStyle({ zIndex: "0" });
      rerender(
        <RoomBoardCanvas
          {...props}
          notes={notes.map((note) =>
            note.id === "front" ? { ...note, stackOrder: 2500 } : note,
          )}
        />,
      );
      expect(wrapper("decided")).toHaveStyle({ zIndex: "2501" });
    },
  );

  it("通常ボードでは永続順序を描画し own・名前付きカーソルの drag と ghost だけを一時最前面にする", () => {
    const notes = [
      { ...buildNote({ id: "back" }), stackOrder: 4 },
      { ...buildNote({ id: "own" }), stackOrder: 8 },
      { ...buildNote({ id: "remote" }), stackOrder: 12 },
    ];
    setup({
      notes,
      draggingNoteId: "own",
      remoteCursors: [
        {
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Taro",
          color: "green",
          x: 120,
          y: 120,
          draggingNoteId: "remote",
          lastSeenAt: Date.now(),
          isIdle: false,
        },
      ],
      dragGhost: {
        note: { ...notes[0], content: "通常ボードのゴースト" },
        x: 200,
        y: 220,
      },
    });

    const [back, own, remote] = screen.getAllByTestId("note-card");
    expect(back.parentElement).toHaveStyle({ zIndex: "4" });
    expect(own.parentElement).toHaveStyle({ zIndex: "2147483647" });
    expect(remote.parentElement).toHaveStyle({ zIndex: "2147483647" });
    expect(
      screen
        .getByText("通常ボードのゴースト")
        .closest("[data-slot='sticky-note']"),
    ).toHaveStyle({ zIndex: "2147483647" });
  });

  it("通常ボードでは選択状態ではなく確定待ちの付箋だけを一時最前面にする", () => {
    const phase = buildPhaseStep(2);
    const notes = [
      { ...buildNote({ id: "selected", content: "奥の付箋" }), stackOrder: 7 },
      { ...buildNote({ id: "front", content: "手前の付箋" }), stackOrder: 12 },
    ];
    const { props, rerender } = setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes,
      selectedNoteId: "selected",
    });

    const [selected, front] = screen.getAllByTestId("note-card");
    expect(selected.parentElement).toHaveStyle({ zIndex: "7" });
    expect(front.parentElement).toHaveStyle({ zIndex: "12" });

    rerender(
      <RoomBoardCanvas
        {...props}
        notes={notes}
        selectedNoteId="selected"
        draggingNoteId="selected"
      />,
    );

    expect(selected.parentElement).toHaveStyle({ zIndex: "2147483647" });
    expect(front.parentElement).toHaveStyle({ zIndex: "12" });
  });

  it("2軸マップでも選択・名前付きカーソルの drag・ghost を一時最前面にする", () => {
    const phase = buildPhaseStep(3, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [
        { ...buildNote({ id: "map-selected" }), stackOrder: 3 },
        { ...buildNote({ id: "map-remote" }), stackOrder: 9 },
      ],
      selectedNoteId: "map-selected",
      draggingNoteId: "map-selected",
      remoteCursors: [
        {
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Taro",
          color: "green",
          x: 50,
          y: 50,
          draggingNoteId: "map-remote",
          lastSeenAt: Date.now(),
          isIdle: false,
        },
      ],
      dragGhost: {
        note: {
          ...buildNote({ id: "map-ghost", content: "マップのゴースト" }),
          stackOrder: 1,
        },
        x: 50,
        y: 50,
      },
    });

    expect(
      screen.getByTestId("idea-value-feasibility-map-note-map-selected"),
    ).toHaveStyle({ zIndex: "2147483647" });
    expect(
      screen.getByTestId("idea-value-feasibility-map-note-map-remote"),
    ).toHaveStyle({ zIndex: "2147483647" });
    expect(screen.getByTestId("idea-map-drag-ghost")).toHaveStyle({
      zIndex: "2147483647",
    });
  });

  it("マイ付箋の入力欄から本文付きで onAddPrivateNote を呼ぶ", () => {
    const onAddPrivateNote = vi.fn();
    const phase = buildPhaseStep(1);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      onAddPrivateNote,
    });

    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    composer.focus();
    fireEvent.change(composer, { target: { value: "入力した本文" } });
    fireEvent.keyDown(composer, { key: "Enter" });

    expect(onAddPrivateNote).toHaveBeenCalledExactlyOnceWith("入力した本文");
  });

  it("未接続中（error）は付箋の操作が無効化される", () => {
    const phase = buildPhaseStep(1);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      isDisconnected: true,
    });

    expect(screen.getByRole("textbox", { name: "付箋を書く" })).toBeDisabled();
  });

  it("発想支援が利用できないステップではサイドバーを表示しない", () => {
    setup({
      phase: buildPhaseStep(1),
    });

    expect(
      screen.queryByRole("button", { name: "発想支援を開く" }),
    ).not.toBeInTheDocument();
  });

  // 補助パネルの表示・開閉は use-board-help / board-help-panel と
  // RoomBoardView の統合テストで検証する。Canvas はボード描画に専念する。
  it("Step3-1では価値×実現のしやすさの2軸マップを表示しない", () => {
    const phase = buildPhaseStep(1, 3);

    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [],
    });

    expect(
      screen.queryByRole("region", { name: "価値と実現のしやすさの2軸マップ" }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("board-scroller").parentElement).toHaveAttribute(
      "hidden",
    );
    expect(screen.getByTestId("board-canvas")).not.toBeVisible();
  });

  it("2軸マップ配置後にStep3-1へ戻った場合は共有済みのマップを閲覧できる", () => {
    const phase = buildPhaseStep(1, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [
        buildNote({
          id: "previously-mapped",
          visibility: "shared",
          x: 72,
          y: 28,
        }),
      ],
      ideaMapSizeInitialized: true,
    });

    expect(
      screen.getByRole("region", {
        name: "価値と実現のしやすさの2軸マップ",
        hidden: true,
      }),
    ).not.toBeVisible();
    expect(screen.getByTestId("private-notes-workspace")).toBeVisible();
    expect(
      screen.queryByTestId("idea-map-size-controls-hud"),
    ).not.toBeInTheDocument();
  });

  it.each([3, 4, 5])(
    "Step3-%iでも価値×実現のしやすさの2軸マップを表示する",
    (step) => {
      const phase = buildPhaseStep(step, 3);

      setup({ phase, permissions: getBoardPermissions(phase) });

      expect(
        screen.getByRole("region", {
          name: "価値と実現のしやすさの2軸マップ",
        }),
      ).toBeInTheDocument();
    },
  );

  it.each([4, 5])(
    "3-%iでもマップをボードの上に置き、周辺ツールの構成を維持する",
    (step) => {
      const phase = buildPhaseStep(step, 3);
      setup({
        phase,
        permissions: getBoardPermissions(phase),
        camera: { x: 30, y: -20, zoom: 0.75 },
        displayZoom: 0.75,
        notes: [buildNote({ id: "mapped-note", x: 72, y: 28 })],
      });
      expect(
        screen.getByRole("application", { name: "共有キャンバス" }),
      ).toHaveAttribute(
        "aria-description",
        "背景でVは選択、Hは手のひら。Spaceとドラッグで画面移動",
      );
      expect(screen.getByTestId("board-canvas")).toContainElement(
        screen.getByTestId("idea-value-feasibility-map-note-mapped-note"),
      );
      expect(
        screen.getByRole("button", { name: "手のひらツール" }),
      ).toBeInTheDocument();
      expect(screen.getByText("75%")).toBeInTheDocument();
      expect(
        screen.queryByTestId("idea-map-size-controls-hud"),
      ).not.toBeInTheDocument();
    },
  );

  it.each([
    { id: "bottom-left", x: 0, y: 0 },
    { id: "bottom-right", x: 100, y: 0 },
    { id: "top-left", x: 0, y: 100 },
    { id: "top-right", x: 100, y: 100 },
  ])(
    "2軸マップの四隅（$id）でも共有付箋を平面内に完全表示し、操作できる",
    ({ id, x, y }) => {
      const phase = buildPhaseStep(3, 3);
      const onNoteDragStart = vi.fn();
      setup({
        phase,
        permissions: getBoardPermissions(phase),
        notes: [buildNote({ id, x, y })],
        onNoteDragStart,
      });

      const mappedNote = screen.getByTestId(
        `idea-value-feasibility-map-note-${id}`,
      );
      const { plane } = getIdeaMapWorldLayout(0);
      const left = Number.parseFloat(mappedNote.style.left);
      const top = Number.parseFloat(mappedNote.style.top);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThanOrEqual(plane.width - 200);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThanOrEqual(plane.height - 150);

      const surface = within(mappedNote).getByRole("button", { name: "付箋" });
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 200,
        clientY: 200,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: 210,
        clientY: 210,
      });
      expect(onNoteDragStart).toHaveBeenCalledWith(id, expect.anything(), {
        clientX: 200,
        clientY: 200,
      });
    },
  );

  it("2軸マップの端でもドラッグゴーストを平面内に完全表示する", () => {
    const phase = buildPhaseStep(3, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      dragGhost: {
        note: buildNote({ id: "map-ghost", content: "移動中のアイデア" }),
        x: 0,
        y: 100,
      },
    });

    const ghost = screen
      .getByText("移動中のアイデア")
      .closest<HTMLElement>("[data-slot='sticky-note']");
    if (!ghost) throw new Error("ドラッグゴーストがありません");

    expect(ghost).toHaveStyle({ left: "0px", top: "0px" });
  });

  it("アイデアフェーズ以外では2軸マップを表示しない", () => {
    const phase = buildPhaseStep(2, 2);

    setup({ phase, permissions: getBoardPermissions(phase) });

    expect(
      screen.queryByRole("region", { name: "価値と実現のしやすさの2軸マップ" }),
    ).not.toBeInTheDocument();
  });

  it("Step1-1では個人付箋を削除できる", () => {
    const onPrivateNoteDelete = vi.fn();

    setup({
      phase: buildPhaseStep(1),
      permissions: getBoardPermissions(buildPhaseStep(1)),
      privateNotes: [buildNote({ id: "note-1", visibility: "private" })],
      onPrivateNoteDelete,
      selectedNoteId: "note-1",
    });

    const toolbar = openPrivateNotesToolbar();
    const surface = within(toolbar).getByRole("button", { name: "付箋" });

    fireEvent.keyDown(surface, { key: "Delete" });

    expect(onPrivateNoteDelete).toHaveBeenCalledWith("note-1");
  });

  it("Step1-2では個人付箋をBackspace/Deleteで削除できない", () => {
    const onPrivateNoteDelete = vi.fn();

    setup({
      phase: buildPhaseStep(2),
      permissions: getBoardPermissions(buildPhaseStep(2)),
      privateNotes: [buildNote({ visibility: "private" })],
      onPrivateNoteDelete,
    });

    const toolbar = openPrivateNotesToolbar();
    const surface = within(toolbar).getByRole("button", { name: "付箋" });

    fireEvent.keyDown(surface, { key: "Backspace" });
    fireEvent.keyDown(surface, { key: "Delete" });

    expect(onPrivateNoteDelete).not.toHaveBeenCalled();
  });

  it("Step2-2ではマイ付箋エリアを表示する", () => {
    const phase = buildPhaseStep(2, 2);

    setup({ phase, permissions: getBoardPermissions(phase) });

    expect(screen.getByTestId("private-notes-dock")).toBeInTheDocument();
  });

  it("Step1-2へ移行した直後はマイ付箋エリアを開いて表示する", () => {
    const phase = buildPhaseStep(2);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      privateNotes: [
        buildNote({
          id: "private-note",
          visibility: "private",
          content: "共有するアイデア",
        }),
      ],
    });

    const toolbar = screen.getByTestId("private-notes-toolbar");
    expect(toolbar).toHaveAttribute("data-expanded", "true");
    expect(
      within(toolbar).queryByRole("button", { name: "マイ付箋を閉じる" }),
    ).not.toBeInTheDocument();
    expect(within(toolbar).getByText("共有するアイデア")).toBeVisible();
    expect(
      within(toolbar).queryByRole("textbox", { name: "付箋を書く" }),
    ).not.toBeInTheDocument();
  });

  it("Step1-1では共有キャンバスを非操作の背景に表示し、個人付箋を一箇所だけに表示する", () => {
    const phase = buildPhaseStep(1, 1);
    const sharedNote = buildNote({
      id: "shared-background-note",
      visibility: "shared",
      content: "背景の共有付箋",
    });
    const privateNote = buildNote({
      id: "private-workspace-note",
      visibility: "private",
      content: "本人だけの下書き",
    });

    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [sharedNote],
      privateNotes: [privateNote],
    });

    expect(
      screen.getByTestId("board-scroller").parentElement,
    ).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("board-scroller")).toHaveAttribute("inert");
    expect(screen.getByText("背景の共有付箋")).toBeVisible();
    expect(screen.getAllByTestId("private-notes-toolbar")).toHaveLength(1);
    expect(screen.getByTestId("private-notes-workspace")).toBeVisible();
    expect(screen.queryByTestId("private-notes-dock")).not.toBeInTheDocument();
    expect(screen.getByText("本人だけの下書き")).toBeVisible();
  });

  it.each([
    { label: "Step2-1", phase: buildPhaseStep(1, 2) },
    { label: "Step3-1", phase: buildPhaseStep(1, 3) },
  ])(
    "$labelでは共有キャンバスを隠し、既存付箋の入力グリッドを表示する",
    ({ phase }) => {
      const { props, rerender } = setup({
        phase,
        permissions: getBoardPermissions(phase),
        privateNotes: [
          buildNote({
            id: "private-note",
            visibility: "private",
            content: "個人の考え",
          }),
        ],
      });

      const workspace = screen.getByTestId("private-notes-workspace");
      const note = within(workspace).getByTestId("note-card");
      const editor = within(note).getByRole("textbox");
      const composer = within(workspace).getByRole("textbox", {
        name: "付箋を書く",
      });

      expect(
        screen.getByTestId("board-scroller").parentElement,
      ).toHaveAttribute("hidden");
      expect(screen.getByTestId("board-canvas")).not.toBeVisible();
      expect(screen.getByTestId("board-tools-hud")).not.toBeVisible();
      expect(
        screen.queryByTestId("private-notes-dock"),
      ).not.toBeInTheDocument();
      expect(note).toHaveStyle({ width: "200px", height: "150px" });
      expect(editor).toHaveStyle({ fontSize: "14px", lineHeight: "21px" });
      expect(composer).toBeEnabled();
      expect(
        within(workspace).getByTestId("private-notes-header"),
      ).toContainElement(composer);

      fireEvent.change(composer, { target: { value: "新しい本文" } });
      fireEvent.keyDown(composer, { key: "Enter" });
      expect(props.onAddPrivateNote).toHaveBeenCalledWith("新しい本文");

      const sharingPhase = buildPhaseStep(2, phase.phase);
      rerender(
        <RoomBoardCanvas
          {...props}
          phase={sharingPhase}
          permissions={getBoardPermissions(sharingPhase)}
        />,
      );
      expect(screen.getByTestId("board-tools-hud")).toBeVisible();
    },
  );

  it("Step1-3ではマイ付箋ツールバーを表示しない", () => {
    setup({
      phase: buildPhaseStep(3),
      permissions: getBoardPermissions(buildPhaseStep(3)),
    });

    expect(screen.queryByTestId("private-notes-dock")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("private-notes-workspace"),
    ).not.toBeInTheDocument();
  });
  it("Step1-4では各付箋をシールのドロップ先として表示する", () => {
    setup({
      phase: buildPhaseStep(4),
      permissions: getBoardPermissions(buildPhaseStep(4)),
      selectedVoteKind: "subjective",
    });

    for (const note of screen.getAllByTestId("note-card")) {
      expect(note).toHaveAttribute("data-vote-drop-target", "true");
      expect(
        within(note).getByRole("button", {
          name: "付箋（「イチオシ！」シールを貼る）",
        }),
      ).toBeInTheDocument();
    }
  });

  it("Step2-3では各付箋をシールのドロップ先として表示する", () => {
    const phase = buildPhaseStep(3, 2);

    setup({
      phase,
      permissions: getBoardPermissions(phase),
    });

    for (const note of screen.getAllByTestId("note-card")) {
      expect(note).toHaveAttribute("data-vote-drop-target", "true");
    }
  });
});

it("採用選択中も候補をドラッグでき、ドラッグでは採用しない", () => {
  const phase = buildPhaseStep(5);
  const { props } = setup({
    phase,
    permissions: getBoardPermissions(phase),

    isAdoptMode: true,
  });
  const target = screen.getAllByRole("button", { name: /採用する付箋:/ })[0];
  fireEvent.pointerDown(target, {
    pointerId: 1,
    button: 0,
    isPrimary: true,
    clientX: 10,
    clientY: 10,
  });
  fireEvent.pointerMove(target, {
    pointerId: 1,
    buttons: 1,
    clientX: 100,
    clientY: 100,
  });
  fireEvent.pointerUp(target, { pointerId: 1, clientX: 100, clientY: 100 });
  fireEvent.click(target, { detail: 1 });
  expect(props.onNoteDragStart).toHaveBeenCalled();
  expect(props.onAdoptNote).not.toHaveBeenCalled();
});

it("採用選択中のドラッグは押した位置を起点に渡し、最初の動きも付箋に乗せる", () => {
  const phase = buildPhaseStep(5);
  const { props } = setup({
    phase,
    permissions: getBoardPermissions(phase),

    isAdoptMode: true,
  });
  const target = screen.getAllByRole("button", { name: /採用する付箋:/ })[0];
  fireEvent.pointerDown(target, {
    pointerId: 1,
    button: 0,
    isPrimary: true,
    clientX: 10,
    clientY: 10,
  });
  fireEvent.pointerMove(target, {
    pointerId: 1,
    buttons: 1,
    clientX: 160,
    clientY: 85,
  });
  expect(props.onNoteDragStart).toHaveBeenCalledWith(
    expect.any(String),
    expect.anything(),
    { clientX: 10, clientY: 10 },
  );
});

it.each(["secondary", "released", "cancelled"])(
  "採用overlayの%s pointerはhover移動からドラッグを開始しない",
  (kind) => {
    const phase = buildPhaseStep(5);
    const { props } = setup({
      phase,
      permissions: getBoardPermissions(phase),

      isAdoptMode: true,
    });
    const target = screen.getAllByRole("button", { name: /採用する付箋:/ })[0];
    fireEvent.pointerDown(target, {
      pointerId: 1,
      button: kind === "secondary" ? 2 : 0,
      isPrimary: true,
      clientX: 10,
      clientY: 10,
    });
    if (kind === "cancelled") fireEvent.pointerCancel(target, { pointerId: 1 });
    else fireEvent.pointerUp(target, { pointerId: 1 });
    fireEvent.pointerMove(target, {
      pointerId: 1,
      buttons: 0,
      clientX: 100,
      clientY: 100,
    });
    expect(props.onNoteDragStart).not.toHaveBeenCalled();
  },
);

it("極端長文mapカードを平面より小さく表示し、短い付箋も操作できる", () => {
  const phase = buildPhaseStep(3, 3);
  const onNoteDragStart = vi.fn();
  setup({
    phase,
    permissions: getBoardPermissions(phase),
    notes: [
      buildNote({ id: "long", content: "長文\n".repeat(1000) }),
      buildNote({ id: "short" }),
    ],
    onNoteDragStart,
  });
  const card = within(
    screen.getByTestId("idea-value-feasibility-map-note-long"),
  ).getByTestId("note-card");
  expect(Number.parseFloat(card.style.height)).toBe(220);
  const surface = within(
    screen.getByTestId("idea-value-feasibility-map-note-short"),
  ).getByRole("button", { name: "付箋" });
  fireEvent.pointerDown(surface, { pointerId: 1, clientX: 200, clientY: 200 });
  fireEvent.pointerMove(surface, {
    buttons: 1,
    pointerId: 1,
    clientX: 210,
    clientY: 210,
  });
  expect(onNoteDragStart).toHaveBeenCalledWith("short", expect.anything(), {
    clientX: 200,
    clientY: 200,
  });
});

it("共有付箋とマイ付箋に作者名のホバーヒントを表示しない", () => {
  const note = buildNote({
    id: "author-note",
    authorId: "writer",
    content: "本文は変えない",
  });
  setup({
    notes: [note],
    privateNotes: [{ ...note, id: "private-author", visibility: "private" }],
  });
  expect(screen.getAllByTestId("note-card")).toHaveLength(2);
  expect(screen.queryAllByTitle(/^作者:/)).toHaveLength(0);
  expect(screen.getAllByText(note.content).length).toBeGreaterThan(0);
});

describe("Step 3-2〜3-5（ボード上の2軸マップ）", () => {
  it.each([4, 5])(
    "3-3から3-%iへ進んでもマップと付箋の位置を引き継ぐ",
    (step) => {
      const note = buildNote({ id: "mapped-idea", x: 72, y: 64 });
      const { props, rerender } = setup({
        phase: buildPhaseStep(3, 3),
        permissions: getBoardPermissions(buildPhaseStep(3, 3)),
        notes: [note],
        ideaMapSizeLevel: 4,
        camera: { x: -300, y: -200, zoom: 0.2 },
      });
      const map = screen.getByTestId("idea-value-feasibility-map");
      const mapStyle = map.getAttribute("style");
      const mappedNote = screen.getByTestId(
        "idea-value-feasibility-map-note-mapped-idea",
      );
      const noteStyle = mappedNote.getAttribute("style");

      const phase = buildPhaseStep(step, 3);
      rerender(
        <RoomBoardCanvas
          {...props}
          phase={phase}
          permissions={getBoardPermissions(phase)}
        />,
      );

      expect(screen.getByTestId("idea-value-feasibility-map")).toBe(map);
      expect(map.getAttribute("style")).toBe(mapStyle);
      expect(
        screen.getByTestId("idea-value-feasibility-map-note-mapped-idea"),
      ).toBe(mappedNote);
      expect(mappedNote.getAttribute("style")).toBe(noteStyle);
      expect(
        screen.queryByTestId("private-notes-toolbar"),
      ).not.toBeInTheDocument();
    },
  );

  it("Step 3-2 はマイ付箋エリアを開いて表示する", () => {
    const phase = buildPhaseStep(2, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      privateNotes: [
        buildNote({
          id: "private-idea",
          visibility: "private",
          content: "共有前のアイデア",
        }),
      ],
    });

    const toolbar = screen.getByTestId("private-notes-toolbar");
    expect(toolbar).toHaveAttribute("data-expanded", "true");
    expect(
      within(toolbar).queryByRole("button", { name: "マイ付箋を閉じる" }),
    ).not.toBeInTheDocument();
    expect(within(toolbar).getByText("共有前のアイデア")).toBeVisible();
  });

  it("Step 3-2 は2軸マップとマイ付箋を表示し、共有付箋をマップに置く", () => {
    setup({
      phase: buildPhaseStep(2, 3),
      notes: [buildNote({ id: "shared-idea", x: 84, y: 52 })],
      privateNotes: [
        buildNote({
          id: "private-idea",
          visibility: "private",
          content: "共有前のアイデア",
        }),
      ],
    });

    const plane = screen.getByTestId("idea-value-feasibility-map-plane");
    expect(
      within(plane).getByTestId("idea-value-feasibility-map-note-shared-idea"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("private-notes-toolbar")).toBeInTheDocument();
    // 全体表示はマイ付箋の欄を避けてマップを収める。
    expect(screen.getByTestId("private-notes-dock")).toHaveAttribute(
      "data-board-fit-edge",
      "right",
    );
    expect(
      screen.queryByTestId("idea-map-unplaced-tray"),
    ).not.toBeInTheDocument();
  });

  it("Step 3-3 はマイ付箋だけを隠し、3-2と同じマップ領域に共有付箋を表示する", () => {
    const firstNote = buildNote({ id: "first-idea", x: 50, y: 50 });
    const secondNote = buildNote({ id: "second-idea", x: 75, y: 25 });
    setup({
      phase: buildPhaseStep(3, 3),
      permissions: getBoardPermissions(buildPhaseStep(3, 3)),
      notes: [firstNote, secondNote],
    });

    const plane = screen.getByTestId("idea-value-feasibility-map-plane");
    expect(
      within(plane).getByTestId("idea-value-feasibility-map-note-second-idea"),
    ).toBeInTheDocument();
    expect(
      within(plane).getByTestId("idea-value-feasibility-map-note-first-idea"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("private-notes-toolbar"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("idea-map-unplaced-tray"),
    ).not.toBeInTheDocument();
  });

  it("3-2から3-3へ進んでもボード上のマップの位置を変えない", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(2, 3),
      notes: [buildNote({ id: "shared-idea", x: 50, y: 50 })],
    });
    const mapStyle = screen
      .getByTestId("idea-value-feasibility-map")
      .getAttribute("style");

    rerender(
      <RoomBoardCanvas
        {...props}
        phase={buildPhaseStep(3, 3)}
        permissions={getBoardPermissions(buildPhaseStep(3, 3))}
      />,
    );

    expect(
      screen.getByTestId("idea-value-feasibility-map").getAttribute("style"),
    ).toBe(mapStyle);
    expect(
      screen.queryByTestId("private-notes-toolbar"),
    ).not.toBeInTheDocument();
  });

  it("マップの外側にもボードの背景を表示する", () => {
    const firstNote = buildNote({
      id: "shared-map-note",
      content: "マップ上の付箋",
    });
    const phase = buildPhaseStep(2, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [firstNote],
      gridStyle: { backgroundSize: "40px 40px" },
    });

    expect(screen.getByTestId("board-scroller")).toHaveStyle({
      backgroundSize: "40px 40px",
    });
  });
});

describe("追加執筆の共有ボード", () => {
  it.each([1, 2, 3] as const)(
    "フェーズ%dの追加執筆では縮小から始まり、共有付箋を読みながら追加できる",
    (phaseNumber) => {
      const phase = buildPhaseStep(1, phaseNumber);
      const { props } = setup({
        phase,
        permissions: getBoardPermissions(phase),
        isAdditionalWriting: true,
        boardInteractionBlocked: false,
        privateNotes: [
          buildNote({ id: "private-draft", visibility: "private" }),
        ],
      });
      expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
        "data-expanded",
        "false",
      );
      expect(screen.getByTestId("board-scroller")).not.toHaveAttribute("inert");
      const toolbar = screen.getByTestId("private-notes-toolbar");
      const composer = within(toolbar).getByRole("textbox", {
        name: "付箋を書く",
      });
      expect(composer).toBeEnabled();
      expect(screen.getByTestId("private-notes-header")).toContainElement(
        composer,
      );
      fireEvent.click(screen.getByTestId("private-notes-scroll"));
      expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
        "data-expanded",
        "true",
      );
      expect(screen.getByTestId("board-scroller")).toHaveAttribute("inert");
      expect(props.onNoteDragStart).not.toHaveBeenCalled();

      fireEvent.pointerDown(screen.getByTestId("board-scroller"), {
        button: 0,
        pointerId: 1,
        clientX: 200,
        clientY: 200,
      });
      expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
        "data-expanded",
        "false",
      );

      fireEvent.click(screen.getByTestId("private-notes-scroll"));
      expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
        "data-expanded",
        "true",
      );
      const privateNote = within(toolbar).getByRole("button", {
        name: "付箋",
      });
      fireEvent.pointerDown(privateNote, { button: 0, pointerId: 2 });
      expect(toolbar).toHaveAttribute("data-expanded", "true");
      fireEvent.click(privateNote);
      composer.focus();
      fireEvent.change(composer, { target: { value: "続けて入力する" } });
      fireEvent.keyDown(composer, { key: "Enter" });
      expect(toolbar).toHaveAttribute("data-expanded", "true");
      expect(props.onAddPrivateNote).toHaveBeenCalledWith("続けて入力する");
      expect(screen.getByRole("textbox", { name: "付箋を書く" })).toBeVisible();
      expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
        "data-expanded",
        "true",
      );
    },
  );
  it("共有付箋0枚でも縮小を維持して空状態を案内する", () => {
    const phase = buildPhaseStep(1);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      isAdditionalWriting: true,
      notes: [],
    });
    expect(screen.getByText("共有された付箋はまだありません")).toBeVisible();
    expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
      "data-expanded",
      "false",
    );
  });
  it("初回の個人作業では縮小操作を表示しない", () => {
    const phase = buildPhaseStep(1);
    setup({ phase, permissions: getBoardPermissions(phase), notes: [] });
    expect(
      screen.queryByRole("button", { name: "マイ付箋を展開" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("共有された付箋はまだありません"),
    ).not.toBeInTheDocument();
  });
});

it("追加執筆の共有付箋クリックは閲覧用ポップアップを開き、下書きの選択を変更しない", () => {
  const geometry = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === "private-notes-toolbar")
        return new DOMRect(20, 376, 1240, 260);
      if (this.dataset.testid === "note-card")
        return new DOMRect(100, 100, 200, 150);
      return new DOMRect(0, 80, 1280, 640);
    });
  try {
    const phase = buildPhaseStep(1);
    const { props } = setup({
      phase,
      permissions: getBoardPermissions(phase),
      isAdditionalWriting: true,
      notes: [
        buildNote({ id: "shared-reference", content: "参考にする共有本文" }),
      ],
    });
    const surface = screen
      .getByTestId("note-card")
      .querySelector("[data-canvas-note-surface]") as HTMLElement;
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 120,
      clientY: 120,
    });
    fireEvent.pointerUp(surface, {
      pointerId: 1,
      button: 0,
      clientX: 120,
      clientY: 120,
    });
    expect(
      screen.getByRole("region", { name: "共有付箋の全文" }),
    ).toHaveTextContent("参考にする共有本文");
    expect(props.onSelect).not.toHaveBeenCalled();
  } finally {
    geometry.mockRestore();
  }
});

it("追加執筆の共有グループは所属と名前を表示し、名前編集を許可しない", () => {
  const phase = buildPhaseStep(1);
  setup({
    phase,
    isAdditionalWriting: true,
    permissions: getBoardPermissions(phase),
    notes: [
      buildNote({ id: "group-a", x: 100, y: 100 }),
      buildNote({ id: "group-b", x: 320, y: 100 }),
    ],
    groups: [
      {
        id: "existing-group",
        name: "共有したまとまり",
        noteIds: ["group-a", "group-b"],
      },
    ],
  });
  expect(screen.getByTestId("note-group-card")).toHaveTextContent(
    "共有したまとまり",
  );
  fireEvent.doubleClick(screen.getByTestId("group-name-display"));
  expect(screen.queryByTestId("group-name-input")).not.toBeInTheDocument();
});

describe("票の札の置き方", () => {
  const votes = {
    subjective: { count: 2, votedByMe: false, ownCount: 0 },
    objective: { count: 1, votedByMe: false, ownCount: 0 },
  };

  it("右下に隣の付箋が掛かる付箋も、離れた付箋も、票の札を同じ右下に貼り、掛かる札だけ縁取る", () => {
    const phase = buildPhaseStep(5);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [
        buildNote({ id: "covered", x: 100, y: 100, dotVotes: votes }),
        buildNote({ id: "neighbor", x: 260, y: 240, dotVotes: votes }),
      ],
    });

    const badgeOf = (id: string) =>
      within(screen.getByTestId(`board-vote-badge-${id}`)).getByTestId(
        "note-vote-badge",
      );
    for (const id of ["covered", "neighbor"]) {
      expect(badgeOf(id)).not.toHaveAttribute("data-shift");
    }
    expect(badgeOf("covered")).toHaveAttribute("data-raised", "true");
    expect(badgeOf("neighbor")).not.toHaveAttribute("data-raised");
  });

  it("2軸マップでも票の札を付箋より前の層に描き、離れた付箋の札はずらさず、隣に掛かる札だけ縁取る", () => {
    const phase = buildPhaseStep(5, 3);
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [
        buildNote({ id: "far-a", x: 15, y: 85, dotVotes: votes }),
        buildNote({ id: "far-b", x: 85, y: 85, dotVotes: votes }),
        buildNote({ id: "covered", x: 50, y: 40, dotVotes: votes }),
        buildNote({ id: "neighbor", x: 55, y: 32, dotVotes: votes }),
      ],
    });

    const hostOf = (id: string) => screen.getByTestId(`board-vote-badge-${id}`);
    const badgeOf = (id: string) =>
      within(hostOf(id)).getByTestId("note-vote-badge");
    for (const id of ["far-a", "far-b", "covered", "neighbor"]) {
      expect(badgeOf(id)).not.toHaveAttribute("data-shift");
      expect(Number(hostOf(id).style.zIndex)).toBeGreaterThan(
        Number(
          screen.getByTestId(`idea-value-feasibility-map-note-${id}`).style
            .zIndex,
        ),
      );
    }
    expect(badgeOf("far-a")).not.toHaveAttribute("data-raised");
    expect(badgeOf("far-b")).not.toHaveAttribute("data-raised");
    expect(badgeOf("covered")).toHaveAttribute("data-raised", "true");
    expect(badgeOf("neighbor")).not.toHaveAttribute("data-raised");
  });

  it("右下が隣に掛かる付箋の札も、決定や除外で重なり順が変わっても、どの付箋より前に描く", () => {
    const phase = buildPhaseStep(5);
    const notes = [
      buildNote({
        id: "covered",
        x: 100,
        y: 100,
        stackOrder: 2,
        dotVotes: votes,
      }),
      // 上と下に重なる付箋で、四つの角をすべて塞ぐ。
      buildNote({ id: "above", x: 80, y: -40, stackOrder: 3 }),
      buildNote({ id: "below", x: 80, y: 240, stackOrder: 1 }),
      buildNote({
        id: "back",
        x: 400,
        y: 100,
        stackOrder: 4,
        excluded: true,
        dotVotes: votes,
      }),
    ];
    setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes,
      decision: buildDecision({ noteId: "below", phase: phase.phase }),
    });

    const zIndexOf = (element: HTMLElement) => Number(element.style.zIndex);
    const noteZIndexes = notes.map((note) =>
      zIndexOf(screen.getByTestId(`board-note-${note.id}`)),
    );
    for (const id of ["covered", "back"]) {
      const layer = screen.getByTestId(`board-vote-badge-${id}`);
      expect(within(layer).getByTestId("note-vote-badge")).toBeInTheDocument();
      expect(
        within(screen.getByTestId(`board-note-${id}`)).queryByTestId(
          "note-vote-badge",
        ),
      ).not.toBeInTheDocument();
      expect(zIndexOf(layer)).toBeGreaterThan(Math.max(...noteZIndexes));
    }
    // 札のために付箋の重なり順は変えない。
    expect(zIndexOf(screen.getByTestId("board-note-covered"))).toBe(2);
  });
});

describe("開始待ちで投票を外したフェーズ", () => {
  it("決定では票の結果を付箋に出さない。外していなければ出す", () => {
    const phase = buildPhaseStep(5);
    const notes = [
      buildNote({
        dotVotes: {
          subjective: { count: 2, votedByMe: false, ownCount: 0 },
          objective: { count: 0, votedByMe: false, ownCount: 0 },
        },
      }),
    ];
    setup({ phase, notes, permissions: getBoardPermissions(phase) });
    expect(screen.getAllByTestId("note-vote-badge").length).toBeGreaterThan(0);
    cleanup();
    setup(
      { phase, notes, permissions: getBoardPermissions(phase) },
      {
        wrapper: ({ children }) => (
          <SkippedStepsProvider skippedSteps={["1-4"]}>
            {children}
          </SkippedStepsProvider>
        ),
      },
    );
    expect(screen.queryByTestId("note-vote-badge")).not.toBeInTheDocument();
  });
});

describe("フリーボードの画面のカード", () => {
  it("画面のカードを押すと、選んでいた付箋の選びを外し、操作の列を重ねない", () => {
    const phase = { kind: "free" } as const;
    const { props } = setup({
      phase,
      permissions: getBoardPermissions(phase),
      notes: [buildNote({ id: "note-1" })],
      selectedNoteId: "note-1",
      boardImages: {
        layer: <div data-board-image="" data-testid="board-image-card" />,
        tool: () => null,
        actions: null,
      },
    });
    fireEvent.pointerDown(screen.getByTestId("board-image-card"));
    expect(props.onSelect).toHaveBeenCalledWith(null);
  });
});
