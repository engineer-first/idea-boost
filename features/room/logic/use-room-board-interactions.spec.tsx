import { act, renderHook } from "@testing-library/react";
import type { PointerEvent } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { RoomPhase } from "@/contracts/phase";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import type { SharingState } from "@/contracts/room-protocol";
import {
  buildNote,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { fitCanvasCamera } from "./canvas-camera";
import { getIdeaMapWorldLayout } from "./idea-value-feasibility-map";
import { ideaMapNoteWorldCenter } from "./presented-note";
import { IDEA_MAP_FIT_PADDING } from "./use-canvas-camera";
import { useRoomBoardInteractions } from "./use-room-board-interactions";
import { mockPhoneWidth } from "./use-wide-board.fixture";

function setup({
  phase = buildPhaseStep(2),
  withSharedDrag = false,
  movePending = false,
  moveBlocked = movePending,
  isDecided = false,
  isAdditionalWriting = false,
  withPrivateNote = false,
  sharedNotePosition = { x: 100, y: 100 },
  privateNotes,
  sharing,
  draggingNoteId = null,
  ideaMapSizeLevel = 0,
  ideaMapSizeInitialized = true,
  getFitInsets,
}: {
  getFitInsets?: () => {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  phase?: RoomPhase;
  withSharedDrag?: boolean;
  movePending?: boolean;
  moveBlocked?: boolean;
  isDecided?: boolean;
  isAdditionalWriting?: boolean;
  withPrivateNote?: boolean;
  sharedNotePosition?: { x: number; y: number };
  privateNotes?: ReturnType<typeof buildNote>[];
  sharing?: SharingState | null;
  draggingNoteId?: string | null;
  ideaMapSizeLevel?: number;
  ideaMapSizeInitialized?: boolean;
} = {}) {
  const onCursorMove = vi.fn();
  const onCursorLeave = vi.fn();
  const onNoteDragCancel = vi.fn();
  const onNoteDragStart = vi.fn();
  const onNoteDragMove = vi.fn();
  const onNoteDragEnd = vi.fn();
  const onPrivateNotePublish = vi.fn();
  const notes = withSharedDrag
    ? [
        buildNote({
          id: "shared-1",
          authorId: "11111111-1111-4111-8111-111111111111",
          ...sharedNotePosition,
        }),
      ]
    : [];
  const { result, rerender } = renderHook(
    ({ sharing }: { sharing?: SharingState | null }) =>
      useRoomBoardInteractions({
        notes,
        movePending,
        moveBlocked,
        privateNotes: withPrivateNote
          ? (privateNotes ?? [
              buildNote({ id: "private-1", visibility: "private" }),
            ])
          : (privateNotes ?? []),
        currentUserId: "11111111-1111-4111-8111-111111111111",
        draggingNoteId,
        phase,
        isDecided,
        isAdditionalWriting,
        sharing,
        ideaMapSizeLevel,
        ideaMapSizeInitialized,
        onNoteDragStart,
        onNoteDragMove,
        onNoteDragEnd,
        onNoteDragCancel,
        onPrivateNotePublish,
        onCursorMove,
        onCursorLeave,
        getFitInsets,
      }),
    { initialProps: { sharing } },
  );
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(10, 20, 800, 600);
  result.current.boardScrollerRef.current = viewport;
  const toolbar = document.createElement("div");
  toolbar.dataset.expanded = "true";
  toolbar.getBoundingClientRect = () => new DOMRect(600, 100, 200, 500);
  result.current.privateToolbarRef.current = toolbar;
  return {
    result,
    rerender,
    onCursorMove,
    onCursorLeave,
    onNoteDragCancel,
    onNoteDragStart,
    onNoteDragMove,
    onNoteDragEnd,
    onPrivateNotePublish,
    viewport,
    toolbar,
  };
}

// computed styleは文書につながった要素でしか読めない。倍率を持たせた要素は文書へ置く。
function attachToDocument(element: HTMLElement) {
  document.body.append(element);
  onTestFinished(() => element.remove());
}

// ボード上のマップ面。画面上の矩形と、ボードの拡大率から求まる元の幅を持つ。
function mapPlane(rect: DOMRect, zoom: number): HTMLDivElement {
  const plane = document.createElement("div");
  plane.style.setProperty("--idea-map-note-scale", "1");
  Object.defineProperty(plane, "clientWidth", { value: rect.width / zoom });
  plane.getBoundingClientRect = () => rect;
  attachToDocument(plane);
  return plane;
}

describe("useRoomBoardInteractions cursor input", () => {
  it("3-5では共有付箋をドラッグし、プレビューを重複させない", () => {
    const { result } = setup({
      phase: buildPhaseStep(5, 3),
      withSharedDrag: true,
    });
    const plane = document.createElement("div");
    plane.getBoundingClientRect = () => new DOMRect(0, 0, 1600, 900);
    result.current.ideaMapPlaneRef.current = plane;
    act(() =>
      result.current.onNoteDragStart("shared-1", {
        pointerId: 701,
        clientX: 200,
        clientY: 100,
        currentTarget: document.createElement("button"),
      } as unknown as PointerEvent<HTMLButtonElement>),
    );
    expect(result.current.isNoteDragging).toBe(true);
    expect(result.current.dragGhost).toBeNull();
  });

  it.each([false, true])(
    "保存待ち中も共有移動を開始でき、逆操作の待ちは止める blocked=%s",
    (moveBlocked) => {
      const { result, onNoteDragStart } = setup({
        withSharedDrag: true,
        movePending: true,
        moveBlocked,
      });
      act(() =>
        result.current.onNoteDragStart("shared-1", {
          pointerId: 1,
          clientX: 200,
          clientY: 200,
          currentTarget: document.createElement("button"),
        } as unknown as PointerEvent<HTMLButtonElement>),
      );
      expect(onNoteDragStart).toHaveBeenCalledTimes(moveBlocked ? 0 : 1);
    },
  );

  it("マイ付箋から素早く出したpreviewは押下した場所をポインターに合わせる", () => {
    const { result } = setup({ withPrivateNote: true });
    act(() =>
      result.current.onPrivateNoteDragStart(
        "private-1",
        {
          pointerId: 1,
          clientX: 470,
          clientY: 180,
          currentTarget: {
            getBoundingClientRect: () => new DOMRect(600, 100, 200, 150),
          },
        } as unknown as PointerEvent<HTMLButtonElement>,
        { clientX: 650, clientY: 180 },
      ),
    );
    expect(result.current.dragPreview).toMatchObject({ left: 420, top: 100 });
  });

  it("運んでいる間に本文の保存が確定したら、previewに確定後の本文を出す", () => {
    const before = buildNote({
      id: "private-1",
      visibility: "private",
      content: "直す前の本文",
    });
    const { result, rerender } = renderHook(
      ({ privateNotes }: { privateNotes: ReturnType<typeof buildNote>[] }) =>
        useRoomBoardInteractions({
          notes: [],
          movePending: false,
          moveBlocked: false,
          privateNotes,
          currentUserId: "11111111-1111-4111-8111-111111111111",
          draggingNoteId: null,
          phase: buildPhaseStep(2),
          isDecided: false,
          isAdditionalWriting: false,
          ideaMapSizeLevel: 0,
          ideaMapSizeInitialized: true,
          onNoteDragStart: vi.fn(),
          onNoteDragMove: vi.fn(),
          onNoteDragEnd: vi.fn(),
          onNoteDragCancel: vi.fn(),
          onPrivateNotePublish: vi.fn(),
          onCursorMove: vi.fn(),
          onCursorLeave: vi.fn(),
        }),
      { initialProps: { privateNotes: [before] } },
    );
    const toolbar = document.createElement("div");
    toolbar.dataset.expanded = "true";
    toolbar.getBoundingClientRect = () => new DOMRect(600, 100, 200, 500);
    result.current.privateToolbarRef.current = toolbar;
    act(() =>
      result.current.onPrivateNoteDragStart("private-1", {
        pointerId: 1,
        clientX: 650,
        clientY: 180,
        currentTarget: {
          getBoundingClientRect: () => new DOMRect(600, 100, 200, 150),
        },
      } as unknown as PointerEvent<HTMLButtonElement>),
    );

    rerender({ privateNotes: [{ ...before, content: "直した本文" }] });

    expect(result.current.dragPreview?.note.content).toBe("直した本文");
  });

  it("フリーボードで書いた付箋が見えない所に置かれたら、その付箋が見える所へ視点を動かす。見えていれば動かさない", async () => {
    const near = buildNote({
      id: "near",
      visibility: "shared",
      x: 100,
      y: 100,
    });
    const far = buildNote({
      id: "far",
      visibility: "shared",
      x: 3000,
      y: 2400,
    });
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 390, 700);
    const { result, rerender } = renderHook(
      ({
        notes,
        revealNoteId,
      }: {
        notes: (typeof near)[];
        revealNoteId: string | null;
      }) => {
        const interactions = useRoomBoardInteractions({
          notes,
          privateNotes: [],
          currentUserId: near.authorId,
          draggingNoteId: null,
          phase: { kind: "free" },
          revealNoteId,
          onNoteDragStart: vi.fn(),
          onNoteDragMove: vi.fn(),
          onNoteDragEnd: vi.fn(),
          onNoteDragCancel: vi.fn(),
          onPrivateNotePublish: vi.fn(),
          onCursorMove: vi.fn(),
          onCursorLeave: vi.fn(),
        });
        interactions.boardScrollerRef.current = viewport;
        return interactions;
      },
      { initialProps: { notes: [near], revealNoteId: null as string | null } },
    );
    act(() => rerender({ notes: [near], revealNoteId: "near" }));
    const before = result.current.camera;
    const isVisible = (note: typeof near) => {
      const { x, y, zoom } = result.current.camera;
      const left = x + note.x * zoom;
      const top = y + note.y * zoom;
      return (
        left >= 0 &&
        top >= 0 &&
        left + 200 * zoom <= 390 &&
        top + 150 * zoom <= 700
      );
    };
    if (isVisible(near)) expect(result.current.camera).toEqual(before);

    // 書いた付箋の受け取りが先に届き、付箋は後から届く。
    act(() => rerender({ notes: [near], revealNoteId: "far" }));
    act(() => rerender({ notes: [near, far], revealNoteId: "far" }));
    // 視点はなめらかに動くので、動き終わるまで待つ。
    await vi.waitFor(() => expect(isVisible(far)).toBe(true));
  });

  it("スマホ縦の 2 軸マップの共有では、ほかの人が出した付箋へ読める倍率で寄り、外している間は寄らない", async () => {
    mockPhoneWidth();
    const ME = "11111111-1111-4111-8111-111111111111";
    const OTHER = "22222222-2222-4222-8222-222222222222";
    const first = buildNote({ id: "first", authorId: OTHER, x: 10, y: 10 });
    const presented = buildNote({
      id: "presented",
      authorId: OTHER,
      x: 90,
      y: 90,
    });
    const later = buildNote({ id: "later", authorId: OTHER, x: 10, y: 90 });
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 390, 700);
    const { result, rerender } = renderHook(
      ({
        notes,
        isFollowingPresenter,
      }: {
        notes: (typeof first)[];
        isFollowingPresenter: boolean;
      }) => {
        const interactions = useRoomBoardInteractions({
          notes,
          privateNotes: [],
          currentUserId: ME,
          draggingNoteId: null,
          phase: buildPhaseStep(2, 3),
          sharing: buildSharingState({ status: "active", currentIndex: 1 }),
          isFollowingPresenter,
          onNoteDragStart: vi.fn(),
          onNoteDragMove: vi.fn(),
          onNoteDragEnd: vi.fn(),
          onNoteDragCancel: vi.fn(),
          onPrivateNotePublish: vi.fn(),
          onCursorMove: vi.fn(),
          onCursorLeave: vi.fn(),
        });
        interactions.boardScrollerRef.current = viewport;
        return interactions;
      },
      { initialProps: { notes: [first], isFollowingPresenter: true } },
    );
    const { plane } = getIdeaMapWorldLayout(0);
    const centerOnScreen = (note: typeof first) => {
      const { x, y, zoom } = result.current.camera;
      const center = ideaMapNoteWorldCenter(note, plane);
      return { x: x + center.x * zoom, y: y + center.y * zoom };
    };
    act(() =>
      rerender({ notes: [first, presented], isFollowingPresenter: true }),
    );
    await vi.waitFor(() => {
      expect(centerOnScreen(presented).x).toBeCloseTo(195, 0);
      expect(centerOnScreen(presented).y).toBeCloseTo(350, 0);
      // マップ全体から寄るので、倍率が落ち着くまで待つ。
      expect(result.current.camera.zoom).toBeGreaterThanOrEqual(
        160 / NOTE_WIDTH,
      );
    });

    // 外している間に出た付箋には寄らず、戻ると最後に出た付箋へ寄る。
    act(() =>
      rerender({ notes: [first, presented], isFollowingPresenter: false }),
    );
    act(() =>
      rerender({
        notes: [first, presented, later],
        isFollowingPresenter: false,
      }),
    );
    expect(centerOnScreen(presented).x).toBeCloseTo(195, 0);
    act(() =>
      rerender({
        notes: [first, presented, later],
        isFollowingPresenter: true,
      }),
    );
    await vi.waitFor(() => expect(centerOnScreen(later).x).toBeCloseTo(195, 0));
  });

  it("スマホ縦で前のフェーズの右の付箋を見ていても、次のフェーズでは付箋が見える所から始まる", () => {
    mockPhoneWidth();
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 402, 700);
    const issues = [0, 1, 2, 3].map((index) =>
      buildNote({ id: `issue-${index}`, x: 400 + index * 224, y: 300 }),
    );
    const question = buildNote({ id: "question", x: 400, y: 300 });
    const { result, rerender } = renderHook(
      ({ phase, notes }: { phase: RoomPhase; notes: typeof issues }) => {
        const interactions = useRoomBoardInteractions({
          notes,
          privateNotes: [],
          currentUserId: "11111111-1111-4111-8111-111111111111",
          draggingNoteId: null,
          phase,
          onNoteDragStart: vi.fn(),
          onNoteDragMove: vi.fn(),
          onNoteDragEnd: vi.fn(),
          onNoteDragCancel: vi.fn(),
          onPrivateNotePublish: vi.fn(),
          onCursorMove: vi.fn(),
          onCursorLeave: vi.fn(),
        });
        interactions.boardScrollerRef.current = viewport;
        return interactions;
      },
      { initialProps: { phase: buildPhaseStep(5, 1), notes: issues } },
    );
    act(() => result.current.onCenterOn?.({ x: issues[3].x + 100, y: 375 }));
    rerender({ phase: buildPhaseStep(2, 2), notes: [question] });
    const { x = Number.NaN, zoom = Number.NaN } =
      result.current.liveCamera?.get() ?? {};
    expect(x + question.x * zoom).toBeGreaterThanOrEqual(0);
    expect(x + (question.x + NOTE_WIDTH) * zoom).toBeLessThanOrEqual(402);
  });

  it("空のボードへ最初のマイ付箋をdropした後も本人のカメラを保つ", () => {
    const note = buildNote({ id: "private-first", visibility: "private" });
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 390, 600);
    const toolbar = document.createElement("div");
    toolbar.getBoundingClientRect = () => new DOMRect(140, 250, 240, 320);
    const { result, rerender } = renderHook(
      ({ notes }: { notes: (typeof note)[] }) => {
        const interactions = useRoomBoardInteractions({
          notes,
          privateNotes: notes.length === 0 ? [note] : [],
          currentUserId: note.authorId,
          draggingNoteId: null,
          phase: buildPhaseStep(2),
          sharing: buildSharingState({
            status: "active",
            currentIndex: 0,
            order: [{ userId: note.authorId, name: "作者", color: note.color }],
          }),
          onNoteDragStart: vi.fn(),
          onNoteDragMove: vi.fn(),
          onNoteDragEnd: vi.fn(),
          onNoteDragCancel: vi.fn(),
          onPrivateNotePublish: vi.fn(),
          onCursorMove: vi.fn(),
          onCursorLeave: vi.fn(),
        });
        interactions.boardScrollerRef.current = viewport;
        interactions.privateToolbarRef.current = toolbar;
        return interactions;
      },
      { initialProps: { notes: [] as (typeof note)[] } },
    );
    const camera = result.current.camera;
    act(() =>
      result.current.onPrivateNoteDragStart(note.id, {
        pointerId: 1,
        clientX: 180,
        clientY: 300,
        currentTarget: document.createElement("button"),
      } as unknown as PointerEvent<HTMLButtonElement>),
    );
    act(() =>
      result.current.onPointerEnd({
        pointerId: 1,
        clientX: 60,
        clientY: 100,
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    rerender({ notes: [{ ...note, visibility: "shared", x: 700, y: 300 }] });
    expect(result.current.camera).toEqual(camera);
  });

  // 付箋のコメントを書いている間（ADR 0070）。名前つきのカーソルが付箋の上に出ると、誰が書いたかの手がかりになる。
  it("カーソルを隠している間は、動かしても離しても位置を送らず、隠した時点でほかの人の盤面から消す", () => {
    const { result, onCursorMove, onCursorLeave, viewport } = setup({
      phase: buildPhaseStep(3, 3),
    });
    const plane = document.createElement("div");
    plane.getBoundingClientRect = () => new DOMRect(100, 200, 400, 200);
    result.current.ideaMapPlaneRef.current = plane;
    const event = {
      pointerId: 15,
      clientX: 550,
      clientY: 300,
      pointerType: "mouse",
      target: viewport,
      currentTarget: viewport,
    } as unknown as PointerEvent<HTMLDivElement>;
    act(() => result.current.onPresencePointerMove(event));
    expect(onCursorMove).toHaveBeenCalledTimes(1);

    act(() => result.current.onCursorHiddenChange?.(true));
    expect(onCursorLeave).toHaveBeenCalledTimes(1);
    act(() => result.current.onPresencePointerMove(event));
    act(() => result.current.onPointerEnd(event));
    expect(onCursorMove).toHaveBeenCalledTimes(1);

    act(() => result.current.onCursorHiddenChange?.(false));
    act(() => result.current.onPresencePointerMove(event));
    expect(onCursorMove).toHaveBeenCalledTimes(2);
  });

  it("共有drag中も余白の実カーソル座標と操作対象を送る", () => {
    const { result, onCursorMove, viewport } = setup({
      phase: buildPhaseStep(3, 3),
      withSharedDrag: true,
      draggingNoteId: "shared-1",
    });
    const plane = document.createElement("div");
    plane.getBoundingClientRect = () => new DOMRect(100, 200, 400, 200);
    result.current.ideaMapPlaneRef.current = plane;
    act(() =>
      result.current.onNoteDragStart("shared-1", {
        pointerId: 15,
        clientX: 300,
        clientY: 250,
        currentTarget: {
          getBoundingClientRect: () => new DOMRect(200, 200, 200, 150),
        },
      } as unknown as PointerEvent<HTMLButtonElement>),
    );
    act(() =>
      result.current.onPresencePointerMove({
        pointerId: 15,
        clientX: 550,
        clientY: 300,
        pointerType: "mouse",
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    expect(onCursorMove).toHaveBeenLastCalledWith(
      { x: 112.5, y: 50 },
      "shared-1",
    );
  });

  it.each([3, 5])(
    "3-%iのマップ四辺の外もcanvas上なら範囲を丸めず送信する",
    (step) => {
      const { result, onCursorMove, onCursorLeave, viewport } = setup({
        phase: buildPhaseStep(step, 3),
      });
      const plane = document.createElement("div");
      plane.getBoundingClientRect = () => new DOMRect(100, 200, 400, 200);
      result.current.ideaMapPlaneRef.current = plane;
      for (const [clientX, clientY, x, y] of [
        [550, 300, 112.5, 50],
        [50, 300, -12.5, 50],
        [300, 150, 50, 125],
        [300, 450, 50, -25],
      ]) {
        act(() =>
          result.current.onPresencePointerMove({
            clientX,
            clientY,
            pointerType: "mouse",
            target: viewport,
          } as unknown as PointerEvent<HTMLDivElement>),
        );
        expect(onCursorMove).toHaveBeenLastCalledWith({ x, y }, null);
      }
      expect(onCursorLeave).not.toHaveBeenCalled();
      act(() =>
        result.current.onPresencePointerMove({
          clientX: 850,
          clientY: 300,
          pointerType: "mouse",
          target: viewport,
        } as unknown as PointerEvent<HTMLDivElement>),
      );
      expect(onCursorLeave).toHaveBeenCalledOnce();
    },
  );

  it("共有キャンバスの client 座標を board 座標へ変換する", () => {
    const { result, onCursorMove, viewport } = setup();
    act(() =>
      result.current.onPresencePointerMove({
        clientX: 50,
        clientY: 60,
        pointerType: "mouse",
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    expect(onCursorMove).toHaveBeenCalledWith({ x: 40, y: 40 }, null);
  });

  it("パン・ズーム後も client 座標を同じ board 座標系へ変換する", () => {
    // ＋の拡大は滑らかに寄せるので、寄せ終わってから変換を確かめる。
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { result, onCursorMove, viewport } = setup();
    act(() => {
      result.current.onCanvasPointerDown({
        button: 1,
        clientX: 100,
        clientY: 100,
        currentTarget: viewport,
        pointerId: 1,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>);
      result.current.onCanvasPointerMove({
        clientX: 150,
        clientY: 120,
        currentTarget: viewport,
        pointerId: 1,
      } as unknown as PointerEvent<HTMLDivElement>);
      result.current.onCanvasPointerEnd({
        pointerId: 1,
      } as unknown as PointerEvent<HTMLDivElement>);
      result.current.onZoomIn();
      vi.advanceTimersByTime(600);
      result.current.onPresencePointerMove({
        clientX: 60,
        clientY: 60,
        pointerType: "mouse",
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>);
    });

    // 拡大で倍率が変わっても、表示中のカメラから逆算した盤面の座標を送る（盤面の左上は 10, 20）。
    const { x, y, zoom } = result.current.camera;
    expect(zoom).not.toBe(1);
    const [sent] = onCursorMove.mock.lastCall ?? [];
    expect(sent?.x).toBeCloseTo((60 - 10 - x) / zoom, 6);
    expect(sent?.y).toBeCloseTo((60 - 20 - y) / zoom, 6);
  });

  it("2軸マップでは左下を原点にした百分率へ変換する", () => {
    const { result, onCursorMove } = setup({ phase: buildPhaseStep(3, 3) });
    const plane = document.createElement("div");
    plane.getBoundingClientRect = () => new DOMRect(100, 200, 400, 200);
    result.current.ideaMapPlaneRef.current = plane;

    act(() =>
      result.current.onPresencePointerMove({
        clientX: 300,
        clientY: 250,
        pointerType: "mouse",
        target: plane,
      } as unknown as PointerEvent<HTMLDivElement>),
    );

    expect(onCursorMove).toHaveBeenCalledWith({ x: 50, y: 75 }, null);
  });

  it.each([2, 3, 5])(
    "3-%iの縮小して見ている付箋を上端・右端まで動かすと外側の辺を枠に合わせる",
    (step) => {
      const { result, onNoteDragEnd, onNoteDragMove, viewport } = setup({
        phase: buildPhaseStep(step, 3),
        withSharedDrag: true,
        sharedNotePosition: { x: 40, y: 40 },
        draggingNoteId: "shared-1",
        ideaMapSizeLevel: 2,
      });
      // ボード上のマップを0.5倍で見ている。付箋は200×150の半分に見える。
      const plane = mapPlane(new DOMRect(100, 100, 400, 200), 0.5);
      result.current.ideaMapPlaneRef.current = plane;

      act(() =>
        result.current.onNoteDragStart("shared-1", {
          pointerId: 16,
          clientX: 300,
          clientY: 200,
          currentTarget: {
            // 付箋の実表示寸法。理論上の200×150pxより縮小されている。
            getBoundingClientRect: () => new DOMRect(200, 125, 100, 75),
          },
        } as unknown as PointerEvent<HTMLButtonElement>),
      );

      act(() =>
        result.current.onPointerMove({
          pointerId: 16,
          clientX: 500,
          clientY: 100,
          target: viewport,
        } as unknown as PointerEvent<HTMLDivElement>),
      );

      expect(onNoteDragMove).toHaveBeenLastCalledWith("shared-1", 87.5, 81.25);

      act(() =>
        result.current.onPointerEnd({
          pointerId: 16,
          clientX: 500,
          clientY: 100,
          target: viewport,
        } as unknown as PointerEvent<HTMLDivElement>),
      );

      expect(onNoteDragEnd).toHaveBeenCalledWith("shared-1", 87.5, 81.25);
    },
  );

  it.each([0.6, 0.75])(
    "採用ボタンからのドラッグも拡大率%sでマップ端へ配置する",
    (zoom) => {
      const { result, onNoteDragEnd, viewport } = setup({
        phase: buildPhaseStep(5, 3),
        withSharedDrag: true,
        sharedNotePosition: { x: 40, y: 40 },
        ideaMapSizeLevel: 2,
      });
      const width = NOTE_WIDTH * zoom;
      const height =
        getNoteHeight(buildNote().content, buildNote().fontSize) * zoom;
      const plane = mapPlane(new DOMRect(100, 100, 400, 200), zoom);
      result.current.ideaMapPlaneRef.current = plane;
      act(() =>
        result.current.onNoteDragStart("shared-1", {
          pointerId: 17,
          clientX: 200 + width / 2,
          clientY: 125 + height / 2,
          currentTarget: {
            getBoundingClientRect: () => new DOMRect(200, 125, width, height),
          },
        } as unknown as PointerEvent<HTMLButtonElement>),
      );
      act(() =>
        result.current.onPointerEnd({
          pointerId: 17,
          clientX: 500,
          clientY: 100,
          target: viewport,
        } as unknown as PointerEvent<HTMLDivElement>),
      );
      expect(onNoteDragEnd).toHaveBeenCalledWith(
        "shared-1",
        expect.closeTo(100 - (width / 2 / 400) * 100),
        expect.closeTo(100 - (height / 2 / 200) * 100),
      );
    },
  );

  it.each([3, 4, 5])(
    "3-%iの全体表示は、ボード上のマップ全体に合わせる",
    (step) => {
      const { result, viewport } = setup({
        phase: buildPhaseStep(step, 3),
        ideaMapSizeLevel: 1,
        ideaMapSizeInitialized: true,
      });
      result.current.boardScrollerRef.current = viewport;

      act(() => expect(result.current.onFitToNotes()).toBe(true));

      expect(result.current.camera).toEqual(
        fitCanvasCamera(
          getIdeaMapWorldLayout(1).bounds,
          { width: 800, height: 600 },
          IDEA_MAP_FIT_PADDING,
        ),
      );
    },
  );

  it("3-2のprivate previewはpointerdownで他者配信されるlockを要求しない", () => {
    const { result, onNoteDragStart } = setup({
      phase: buildPhaseStep(2, 3),
      withPrivateNote: true,
    });

    act(() =>
      result.current.onPrivateNoteDragStart("private-1", {
        pointerId: 15,
        clientX: 700,
        clientY: 560,
        currentTarget: {
          getBoundingClientRect: () => ({
            left: 600,
            top: 500,
            right: 800,
            bottom: 650,
            width: 200,
            height: 150,
          }),
        },
      } as unknown as PointerEvent<HTMLButtonElement>),
    );

    expect(onNoteDragStart).not.toHaveBeenCalled();
  });

  it("3-2のマイ付箋はトレイ外でマップの見えている大きさに切り替わり、掴んだ位置を保つ", () => {
    const note = buildNote({
      id: "private-map-preview",
      content: "マップへ置く案",
      visibility: "private",
    });
    const { result, toolbar } = setup({
      phase: buildPhaseStep(2, 3),
      withPrivateNote: true,
      privateNotes: [note],
      sharing: buildSharingState({
        status: "active",
        currentIndex: 0,
        order: [
          {
            userId: "11111111-1111-4111-8111-111111111111",
            name: "本人",
            color: "yellow",
          },
        ],
      }),
      ideaMapSizeLevel: 2,
    });
    const mapPositionArea = mapPlane(new DOMRect(0, 0, 600, 500), 0.75);
    result.current.ideaMapPlaneRef.current = mapPositionArea;
    toolbar.getBoundingClientRect = () => new DOMRect(600, 100, 200, 500);
    act(() => {
      result.current.onFitToNotes();
    });
    const zoom = result.current.camera.zoom;
    expect(zoom).toBeLessThan(1);

    const noteCard = document.createElement("button");
    noteCard.getBoundingClientRect = () => new DOMRect(600, 200, 200, 150);
    const pointerDown = {
      pointerId: 23,
      clientX: 650,
      clientY: 240,
      currentTarget: noteCard,
    } as unknown as PointerEvent<HTMLButtonElement>;
    try {
      act(() => result.current.onPrivateNoteDragStart(note.id, pointerDown));
      expect(result.current.dragPreview).toMatchObject({
        width: 200,
        height: 150,
      });

      act(() =>
        result.current.onPointerMove({
          pointerId: 23,
          clientX: 500,
          clientY: 400,
        } as unknown as PointerEvent<HTMLDivElement>),
      );

      const preview = result.current.dragPreview;
      if (!preview) throw new Error("マイ付箋のドラッグプレビューがありません");
      const scale = zoom;
      const displayedHeight =
        getNoteHeight(note.content, note.fontSize) * scale;
      expect(preview.width).toBeCloseTo(NOTE_WIDTH * scale);
      expect(preview.height).toBeCloseTo(displayedHeight);
      expect(preview.left).toBeCloseTo(500 - (50 / 200) * preview.width);
      expect(preview.top).toBeCloseTo(400 - (40 / 150) * preview.height);
      expect(preview.noteDisplayScale).toBeCloseTo(scale);
      expect(preview.unscaledNoteHeight).toBe(
        getNoteHeight(note.content, note.fontSize),
      );
    } finally {
      mapPositionArea.remove();
    }
  });

  it("3-2でマイ付箋を縮小マップの右上端へ置くと端の座標で共有する", () => {
    const note = buildNote({ id: "private-edge", visibility: "private" });
    const { result, onPrivateNotePublish, toolbar, viewport } = setup({
      phase: buildPhaseStep(2, 3),
      withPrivateNote: true,
      privateNotes: [note],
      sharing: buildSharingState({
        status: "active",
        currentIndex: 0,
        order: [
          {
            userId: "11111111-1111-4111-8111-111111111111",
            name: "本人",
            color: "yellow",
          },
        ],
      }),
      ideaMapSizeLevel: 2,
    });
    const plane = mapPlane(new DOMRect(100, 100, 400, 200), 0.75);
    result.current.ideaMapPlaneRef.current = plane;
    toolbar.getBoundingClientRect = () => new DOMRect(600, 100, 200, 500);

    const noteCard = document.createElement("button");
    noteCard.getBoundingClientRect = () => new DOMRect(600, 200, 200, 150);
    act(() =>
      result.current.onPrivateNoteDragStart(note.id, {
        pointerId: 24,
        clientX: 650,
        clientY: 240,
        currentTarget: noteCard,
      } as unknown as PointerEvent<HTMLButtonElement>),
    );
    act(() =>
      result.current.onPointerEnd({
        pointerId: 24,
        clientX: 500,
        clientY: 100,
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>),
    );

    const [publishedId, x, y] = onPrivateNotePublish.mock.calls[0];
    const scale = 0.75;
    expect(publishedId).toBe(note.id);
    expect(x).toBeCloseTo(100 - ((NOTE_WIDTH * scale) / 2 / 400) * 100);
    expect(y).toBeCloseTo(
      100 -
        ((getNoteHeight(note.content, note.fontSize) * scale) / 2 / 200) * 100,
    );
  });

  it.each(["zoom-in", "zoom-out", "none"] as const)(
    "ボードの上ではマイ付箋をボードの倍率で運び、離した位置と大きさが運んでいた見た目に一致する（%s・パン後）",
    (zoomAction) => {
      // ＋−の拡大縮小は滑らかに寄せるので、寄せ終わってから運ぶ。
      vi.useFakeTimers({
        toFake: [
          "setTimeout",
          "clearTimeout",
          "requestAnimationFrame",
          "cancelAnimationFrame",
          "performance",
        ],
      });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const note = buildNote({
        id: "private-board",
        content: "ボードへ出す案",
        visibility: "private",
      });
      const { result, onPrivateNotePublish, viewport } = setup({
        withPrivateNote: true,
        privateNotes: [note],
        sharing: buildSharingState({
          status: "active",
          currentIndex: 0,
          order: [
            {
              userId: "11111111-1111-4111-8111-111111111111",
              name: "本人",
              color: "yellow",
            },
          ],
        }),
      });
      act(() => {
        // 中ボタンで盤面を動かしてから拡大・縮小する。
        result.current.onCanvasPointerDown({
          button: 1,
          clientX: 100,
          clientY: 100,
          currentTarget: viewport,
          pointerId: 1,
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          target: viewport,
        } as unknown as PointerEvent<HTMLDivElement>);
        result.current.onCanvasPointerMove({
          clientX: 170,
          clientY: 130,
          currentTarget: viewport,
          pointerId: 1,
        } as unknown as PointerEvent<HTMLDivElement>);
        result.current.onCanvasPointerEnd({
          pointerId: 1,
        } as unknown as PointerEvent<HTMLDivElement>);
        if (zoomAction === "zoom-in") result.current.onZoomIn();
        if (zoomAction === "zoom-out") result.current.onZoomOut();
        vi.advanceTimersByTime(600);
      });
      const camera = result.current.camera;
      if (zoomAction === "zoom-in") expect(camera.zoom).toBeGreaterThan(1);
      if (zoomAction === "zoom-out") expect(camera.zoom).toBeLessThan(1);
      if (zoomAction === "none") expect(camera.zoom).toBe(1);

      // 欄の中の付箋（200×150）を、左から 50・上から 40 の所で掴む。
      const noteCard = document.createElement("button");
      noteCard.getBoundingClientRect = () => new DOMRect(600, 200, 200, 150);
      act(() =>
        result.current.onPrivateNoteDragStart(note.id, {
          pointerId: 41,
          clientX: 650,
          clientY: 240,
          currentTarget: noteCard,
        } as unknown as PointerEvent<HTMLButtonElement>),
      );
      expect(result.current.dragPreview).toMatchObject({
        left: 600,
        top: 200,
        width: 200,
        height: 150,
      });
      expect(result.current.dragPreview?.boardZoom).toBeUndefined();

      act(() =>
        result.current.onPointerMove({
          pointerId: 41,
          clientX: 300,
          clientY: 320,
        } as unknown as PointerEvent<HTMLDivElement>),
      );
      const preview = result.current.dragPreview;
      if (!preview) throw new Error("マイ付箋のドラッグプレビューがありません");
      const noteHeight = getNoteHeight(note.content, note.fontSize);
      expect(preview.boardZoom).toBeCloseTo(camera.zoom);
      expect(preview.unscaledNoteHeight).toBe(noteHeight);
      expect(preview.width).toBeCloseTo(NOTE_WIDTH * camera.zoom);
      expect(preview.height).toBeCloseTo(noteHeight * camera.zoom);
      // 掴んだ所（幅の 1/4・高さの 40/150）がカーソルの下に残る。
      expect(preview.left).toBeCloseTo(300 - (50 / 200) * preview.width);
      expect(preview.top).toBeCloseTo(320 - (40 / 150) * preview.height);

      act(() =>
        result.current.onPointerEnd({
          pointerId: 41,
          clientX: 300,
          clientY: 320,
          target: viewport,
        } as unknown as PointerEvent<HTMLDivElement>),
      );
      expect(onPrivateNotePublish).toHaveBeenCalledTimes(1);
      const [, x, y] = onPrivateNotePublish.mock.calls[0] as [
        string,
        number,
        number,
      ];
      // 置いた付箋の左上は、運んでいた見た目の左上と同じ画面の位置に来る。
      const viewportRect = viewport.getBoundingClientRect();
      expect(viewportRect.left + camera.x + x * camera.zoom).toBeCloseTo(
        preview.left,
      );
      expect(viewportRect.top + camera.y + y * camera.zoom).toBeCloseTo(
        preview.top,
      );
    },
  );

  it("ボードの上で大きさを変えたマイ付箋を欄へ戻すと、欄の中の大きさに戻る", () => {
    const note = buildNote({ id: "private-back", visibility: "private" });
    const { result } = setup({
      withPrivateNote: true,
      privateNotes: [note],
      sharing: buildSharingState({
        status: "active",
        currentIndex: 0,
        order: [
          {
            userId: "11111111-1111-4111-8111-111111111111",
            name: "本人",
            color: "yellow",
          },
        ],
      }),
    });
    const noteCard = document.createElement("button");
    noteCard.getBoundingClientRect = () => new DOMRect(600, 200, 180, 120);
    act(() =>
      result.current.onPrivateNoteDragStart(note.id, {
        pointerId: 42,
        clientX: 650,
        clientY: 240,
        currentTarget: noteCard,
      } as unknown as PointerEvent<HTMLButtonElement>),
    );
    act(() =>
      result.current.onPointerMove({
        pointerId: 42,
        clientX: 300,
        clientY: 320,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    expect(result.current.dragPreview?.boardZoom).toBe(1);
    expect(result.current.dragPreview?.width).toBe(NOTE_WIDTH);

    act(() =>
      result.current.onPointerMove({
        pointerId: 42,
        clientX: 700,
        clientY: 300,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    const preview = result.current.dragPreview;
    expect(preview?.boardZoom).toBeUndefined();
    expect(preview).toMatchObject({ width: 180, height: 120 });
  });

  it("自分の発表順を待つ間もマイ付箋一覧内で並べ替えられる", () => {
    const first = buildNote({
      id: "private-a",
      visibility: "private",
      stackOrder: 0,
    });
    const second = buildNote({
      id: "private-b",
      visibility: "private",
      stackOrder: 1,
    });
    const { result, toolbar } = setup({
      phase: buildPhaseStep(2),
      withPrivateNote: true,
      privateNotes: [first, second],
      sharing: buildSharingState({
        status: "active",
        currentIndex: 1,
        order: [
          {
            userId: "11111111-1111-4111-8111-111111111111",
            name: "本人",
            color: "yellow",
          },
          {
            userId: "22222222-2222-4222-8222-222222222222",
            name: "発表者",
            color: "green",
          },
        ],
      }),
    });
    const otherCard = document.createElement("div");
    otherCard.dataset.testid = "note-card";
    otherCard.dataset.noteId = second.id;
    otherCard.getBoundingClientRect = () => new DOMRect(600, 200, 180, 100);
    toolbar.append(otherCard);

    act(() =>
      result.current.onPrivateNoteDragStart(first.id, {
        pointerId: 31,
        clientX: 650,
        clientY: 150,
        currentTarget: {
          getBoundingClientRect: () => new DOMRect(600, 100, 180, 140),
        },
      } as unknown as PointerEvent<HTMLButtonElement>),
    );
    act(() =>
      result.current.onPointerMove({
        pointerId: 31,
        clientX: 650,
        clientY: 280,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    act(() =>
      result.current.onPointerEnd({
        pointerId: 31,
        clientX: 650,
        clientY: 280,
        target: toolbar,
      } as unknown as PointerEvent<HTMLDivElement>),
    );

    expect(result.current.privateNotes.map((note) => note.id)).toEqual([
      second.id,
      first.id,
    ]);
  });

  it("他の参加者の発表中も共有付箋を動かして確定できる", () => {
    const note = buildNote({
      id: "shared-1",
      authorId: "11111111-1111-4111-8111-111111111111",
      visibility: "shared",
    });
    const { result, onNoteDragMove, onNoteDragEnd, toolbar } = setup({
      phase: buildPhaseStep(2),
      withSharedDrag: true,
      sharing: buildSharingState({
        status: "active",
        currentIndex: 1,
        order: [
          { userId: note.authorId, name: "本人", color: "yellow" },
          {
            userId: "22222222-2222-4222-8222-222222222222",
            name: "発表者",
            color: "green",
          },
        ],
      }),
    });
    toolbar.getBoundingClientRect = () => new DOMRect(600, 100, 200, 500);

    act(() =>
      result.current.onNoteDragStart(note.id, {
        pointerId: 32,
        clientX: 40,
        clientY: 50,
        currentTarget: {
          getBoundingClientRect: () => new DOMRect(20, 20, 180, 140),
        },
      } as unknown as PointerEvent<HTMLButtonElement>),
    );
    act(() =>
      result.current.onPointerMove({
        pointerId: 32,
        clientX: 450,
        clientY: 280,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    expect(onNoteDragMove).toHaveBeenCalledWith(
      note.id,
      expect.any(Number),
      expect.any(Number),
    );
    act(() =>
      result.current.onPointerMove({
        pointerId: 32,
        clientX: 650,
        clientY: 280,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    expect(onNoteDragMove).toHaveBeenCalledTimes(2);
    act(() =>
      result.current.onPointerEnd({
        pointerId: 32,
        clientX: 650,
        clientY: 280,
        target: toolbar,
      } as unknown as PointerEvent<HTMLDivElement>),
    );

    expect(onNoteDragEnd).toHaveBeenCalledWith(
      note.id,
      expect.any(Number),
      expect.any(Number),
    );
  });

  it.each([1, 2, 3] as const)(
    "フェーズ%iの発表終了後も共有付箋を動かして確定できる",
    (phase) => {
      const note = buildNote({
        id: "shared-1",
        authorId: "11111111-1111-4111-8111-111111111111",
        visibility: "shared",
      });
      const { result, onNoteDragMove, onNoteDragEnd, toolbar } = setup({
        phase: buildPhaseStep(2, phase),
        withSharedDrag: true,
        sharing: buildSharingState({
          status: "complete",
          currentIndex: null,
          order: [
            { userId: note.authorId, name: "本人", color: "yellow" },
            {
              userId: "22222222-2222-4222-8222-222222222222",
              name: "発表者",
              color: "green",
            },
          ],
        }),
      });
      const plane = document.createElement("div");
      plane.getBoundingClientRect = () => new DOMRect(10, 20, 800, 600);
      result.current.ideaMapPlaneRef.current = plane;
      toolbar.getBoundingClientRect = () => new DOMRect(600, 100, 200, 500);

      act(() =>
        result.current.onNoteDragStart(note.id, {
          pointerId: 32,
          clientX: 40,
          clientY: 50,
          currentTarget: {
            getBoundingClientRect: () => new DOMRect(20, 20, 180, 140),
          },
        } as unknown as PointerEvent<HTMLButtonElement>),
      );
      act(() =>
        result.current.onPointerMove({
          pointerId: 32,
          clientX: 450,
          clientY: 280,
        } as unknown as PointerEvent<HTMLDivElement>),
      );
      expect(onNoteDragMove).toHaveBeenCalledWith(
        note.id,
        expect.any(Number),
        expect.any(Number),
      );
      act(() =>
        result.current.onPointerMove({
          pointerId: 32,
          clientX: 650,
          clientY: 280,
        } as unknown as PointerEvent<HTMLDivElement>),
      );
      expect(onNoteDragMove).toHaveBeenCalledTimes(2);
      act(() =>
        result.current.onPointerEnd({
          pointerId: 32,
          clientX: 650,
          clientY: 280,
          target: toolbar,
        } as unknown as PointerEvent<HTMLDivElement>),
      );

      expect(onNoteDragEnd).toHaveBeenCalledWith(
        note.id,
        expect.any(Number),
        expect.any(Number),
      );
    },
  );

  it("入力欄と touch の位置は送信せず、キャンバス退出を通知する", () => {
    const { result, onCursorMove, onCursorLeave } = setup();
    const input = document.createElement("textarea");
    act(() =>
      result.current.onPresencePointerMove({
        clientX: 50,
        clientY: 60,
        pointerType: "mouse",
        target: input,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    act(() =>
      result.current.onPresencePointerMove({
        clientX: 50,
        clientY: 60,
        pointerType: "touch",
        target: document.createElement("div"),
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    expect(onCursorMove).not.toHaveBeenCalled();
    expect(onCursorLeave).toHaveBeenCalledTimes(2);
  });

  it("data-cursor-private 配下の個人UI位置は送信しない", () => {
    const { result, onCursorMove, onCursorLeave } = setup();
    const privateArea = document.createElement("div");
    privateArea.dataset.cursorPrivate = "true";
    const child = document.createElement("button");
    privateArea.append(child);

    act(() =>
      result.current.onPresencePointerMove({
        clientX: 50,
        clientY: 60,
        pointerType: "mouse",
        target: child,
      } as unknown as PointerEvent<HTMLDivElement>),
    );

    expect(onCursorMove).not.toHaveBeenCalled();
    expect(onCursorLeave).toHaveBeenCalledOnce();
  });

  it("pointer end では操作対象を null にして解除する", () => {
    const { result, onCursorMove, viewport } = setup();
    act(() =>
      result.current.onPointerEnd({
        pointerId: 1,
        clientX: 50,
        clientY: 60,
        pointerType: "mouse",
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    expect(onCursorMove).toHaveBeenLastCalledWith({ x: 40, y: 40 }, null);
  });

  it("shared drag 中に private toolbar へ入っても移動を続け、ドロップ位置で確定する", () => {
    const { result, onCursorLeave, onNoteDragCancel, onNoteDragEnd } = setup({
      withSharedDrag: true,
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    const toolbar = document.createElement("div");
    toolbar.getBoundingClientRect = () => new DOMRect(600, 0, 300, 600);
    result.current.privateToolbarRef.current = toolbar;
    act(() => {
      result.current.onNoteDragStart("shared-1", {
        pointerId: 7,
        clientX: 120,
        clientY: 130,
      } as unknown as PointerEvent<HTMLButtonElement>);
      result.current.onPresencePointerLeave({
        type: "pointerleave",
        pointerId: 7,
        clientX: 650,
        clientY: 120,
      } as unknown as PointerEvent<HTMLDivElement>);
    });

    expect(onNoteDragCancel).not.toHaveBeenCalled();
    // 掴んでいる間は離脱を送らない（RoomDO が、掴んでいる移動を取り消すため）。
    expect(onCursorLeave).not.toHaveBeenCalled();
    expect(result.current.isNoteDragging).toBe(true);

    act(() => {
      result.current.onPointerMove({
        pointerId: 7,
        clientX: 650,
        clientY: 120,
      } as unknown as PointerEvent<HTMLDivElement>);
      result.current.onPointerEnd({
        pointerId: 7,
        clientX: 650,
        clientY: 120,
        target: toolbar,
      } as unknown as PointerEvent<HTMLDivElement>);
    });

    expect(onNoteDragCancel).not.toHaveBeenCalled();
    expect(onNoteDragEnd).toHaveBeenCalledWith(
      "shared-1",
      expect.any(Number),
      expect.any(Number),
    );
    expect(result.current.isNoteDragging).toBe(false);
  });

  describe("共有ステップで、マイ付箋を出し切って欄が短い人が、欄の列の何も見えていない所で共有付箋を離す", () => {
    // 欄の列（600〜900 × 0〜600）の上のほうに、見出しだけの短い欄（下端 112）がある。
    // 付箋は (650,330) で離す。見えている欄には重ならない。
    function dropBelowShortPanel(
      sharing: SharingState,
      { collapsed = false }: { collapsed?: boolean } = {},
    ) {
      const { result, onNoteDragEnd } = setup({
        withSharedDrag: true,
        sharing,
      });
      const dock = document.createElement("div");
      dock.dataset.testid = "private-notes-dock";
      dock.getBoundingClientRect = () => new DOMRect(600, 0, 300, 600);
      const panel = document.createElement("div");
      panel.dataset.expanded = String(!collapsed);
      panel.getBoundingClientRect = () => new DOMRect(600, 0, 300, 112);
      dock.append(panel);
      result.current.privateToolbarRef.current = panel;
      act(() => {
        result.current.onNoteDragStart("shared-1", {
          pointerId: 7,
          clientX: 120,
          clientY: 130,
        } as unknown as PointerEvent<HTMLButtonElement>);
        result.current.onPointerEnd({
          pointerId: 7,
          clientX: 650,
          clientY: 330,
          target: dock,
        } as unknown as PointerEvent<HTMLDivElement>);
      });
      expect(onNoteDragEnd).toHaveBeenCalledOnce();
      const [, x, y] = onNoteDragEnd.mock.calls[0];
      return { x, y };
    }
    const othersTurn = buildSharingState({ status: "active", currentIndex: 1 });
    const ownTurn = buildSharingState({ status: "active", currentIndex: 0 });

    it("ほかの人の番のときは、離した位置に保存する", () => {
      // 欄を閉じているとき（どこも避けない）と同じ位置。
      expect(dropBelowShortPanel(othersTurn)).toEqual(
        dropBelowShortPanel(othersTurn, { collapsed: true }),
      );
    });

    it("自分が発表者の間は、聞き手の長い欄に隠れないよう、欄の列の手前に収める", () => {
      const released = dropBelowShortPanel(othersTurn);
      const saved = dropBelowShortPanel(ownTurn);
      expect(saved.y).toBe(released.y);
      expect(saved.x).toBeLessThan(released.x);
    });
  });

  it("shared drag 中の pointercancel による presence leave は付箋操作とカーソルを同時に解除する", () => {
    const { result, onCursorLeave, onNoteDragCancel } = setup({
      withSharedDrag: true,
    });
    act(() => {
      result.current.onNoteDragStart("shared-1", {
        pointerId: 7,
        clientX: 120,
        clientY: 130,
      } as unknown as PointerEvent<HTMLButtonElement>);
      result.current.onPresencePointerLeave({
        type: "pointercancel",
        pointerId: 7,
        clientX: 950,
        clientY: 700,
      } as unknown as PointerEvent<HTMLDivElement>);
    });

    expect(onCursorLeave).toHaveBeenCalledOnce();
    expect(onNoteDragCancel).toHaveBeenCalledWith("shared-1");
    expect(result.current.isNoteDragging).toBe(false);
  });

  it("shared drag 中は別 pointer の presence move と leave を無視する", () => {
    const { result, onCursorMove, onCursorLeave, onNoteDragCancel, viewport } =
      setup({ withSharedDrag: true });
    act(() => {
      result.current.onNoteDragStart("shared-1", {
        pointerId: 7,
        clientX: 120,
        clientY: 130,
      } as unknown as PointerEvent<HTMLButtonElement>);
      result.current.onPresencePointerMove({
        pointerId: 8,
        pointerType: "mouse",
        clientX: 50,
        clientY: 60,
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>);
      result.current.onPresencePointerLeave({
        pointerId: 8,
        clientX: 950,
        clientY: 700,
      } as unknown as PointerEvent<HTMLDivElement>);
    });

    expect(onCursorMove).not.toHaveBeenCalled();
    expect(onCursorLeave).not.toHaveBeenCalled();
    expect(onNoteDragCancel).not.toHaveBeenCalled();
    expect(result.current.isNoteDragging).toBe(true);
  });

  it("pointercancel は private toolbar 上でも shared drag を解除する", () => {
    const { result, onCursorLeave, onNoteDragCancel } = setup({
      withSharedDrag: true,
    });
    const toolbar = document.createElement("div");
    toolbar.getBoundingClientRect = () => new DOMRect(600, 0, 300, 600);
    result.current.privateToolbarRef.current = toolbar;
    act(() => {
      result.current.onNoteDragStart("shared-1", {
        pointerId: 7,
        clientX: 120,
        clientY: 130,
      } as unknown as PointerEvent<HTMLButtonElement>);
      result.current.onPresencePointerLeave({
        type: "pointercancel",
        pointerId: 7,
        clientX: 650,
        clientY: 120,
      } as unknown as PointerEvent<HTMLDivElement>);
      result.current.onPointerCancel({
        pointerId: 7,
        clientX: 650,
        clientY: 120,
      } as unknown as PointerEvent<HTMLDivElement>);
    });

    expect(onCursorLeave).toHaveBeenCalledOnce();
    expect(onNoteDragCancel).toHaveBeenCalledWith("shared-1");
    expect(result.current.isNoteDragging).toBe(false);
  });

  it("shared drag 中の境界外 pointermove では離脱を送らず、ドラッグを維持する", () => {
    const { result, onCursorLeave, onNoteDragCancel, viewport } = setup({
      withSharedDrag: true,
    });
    act(() => {
      result.current.onNoteDragStart("shared-1", {
        pointerId: 9,
        clientX: 120,
        clientY: 130,
      } as unknown as PointerEvent<HTMLButtonElement>);
      result.current.onPresencePointerMove({
        pointerId: 9,
        pointerType: "mouse",
        clientX: 900,
        clientY: 700,
        target: viewport,
      } as unknown as PointerEvent<HTMLDivElement>);
    });

    expect(onNoteDragCancel).not.toHaveBeenCalled();
    // 掴んでいる間は離脱を送らない（RoomDO が、掴んでいる移動を取り消すため）。
    expect(onCursorLeave).not.toHaveBeenCalled();
    expect(result.current.isNoteDragging).toBe(true);
  });
});
it("AT-030: viewの複数選択drag入口を固定集合付き移動へ接続する", () => {
  const { result, onNoteDragStart } = setup({ withSharedDrag: true });
  act(() =>
    result.current.onSharedNotesDragIntent?.(
      ["shared-1", "shared-2", "shared-3"],
      {
        pointerId: 12,
        clientX: 100,
        clientY: 100,
        currentTarget: {
          getBoundingClientRect: () => new DOMRect(100, 100, 200, 150),
        },
      } as unknown as PointerEvent<HTMLButtonElement>,
    ),
  );
  expect(onNoteDragStart).toHaveBeenCalledWith("shared-1", [
    "shared-1",
    "shared-2",
    "shared-3",
  ]);
});

it.each([
  [1, 5],
  [2, 4],
  [3, 5],
] as const)("%i-%iの採用後も共有付箋のドラッグを開始できる", (phase, step) => {
  const { result, onNoteDragStart } = setup({
    withSharedDrag: true,
    isDecided: true,
    phase: buildPhaseStep(step, phase),
  });
  act(() =>
    result.current.onNoteDragStart("shared-1", {
      pointerId: 33,
      clientX: 140,
      clientY: 150,
      currentTarget: document.createElement("button"),
    } as unknown as PointerEvent<HTMLButtonElement>),
  );
  expect(onNoteDragStart).toHaveBeenCalledWith("shared-1");
});

it("追加執筆の長文付箋のドラッグは元の大きさを維持してパネル外の表示だけを切り取る", () => {
  const { result, toolbar } = setup({
    phase: buildPhaseStep(1),
    withPrivateNote: true,
  });
  const surface = document.createElement("button");
  surface.getBoundingClientRect = () => new DOMRect(600, 100, 200, 800);
  act(() =>
    result.current.onPrivateNoteDragStart("private-1", {
      target: surface,
      currentTarget: surface,
      pointerId: 1,
      clientX: 650,
      clientY: 150,
    } as unknown as PointerEvent<HTMLButtonElement>),
  );
  const preview = result.current.dragPreview;
  expect(preview?.height).toBe(800);
  expect(preview?.top).toBeGreaterThanOrEqual(
    toolbar.getBoundingClientRect().top,
  );
  expect(preview?.clipPath).toBe("inset(0px 0px 300px 0px)");
});

it.each([1, 2] as const)(
  "フェーズ%dの追加執筆ではツールを変えずに背景をドラッグでき、共有付箋のクリックはパンにしない",
  (phase) => {
    const { result, viewport } = setup({
      phase: buildPhaseStep(1, phase),
      isAdditionalWriting: true,
    });
    const down = {
      target: viewport,
      currentTarget: viewport,
      button: 0,
      buttons: 1,
      pointerType: "mouse",
      pointerId: 1,
      clientX: 100,
      clientY: 100,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as PointerEvent<HTMLDivElement>;
    act(() => result.current.onCanvasPointerDown(down));
    expect(result.current.isPanning).toBe(true);
    act(() => result.current.onCanvasPointerEnd(down));
    const card = document.createElement("div");
    card.dataset.testid = "note-card";
    const surface = document.createElement("button");
    card.append(surface);
    viewport.append(card);
    act(() => result.current.onToolChange?.("hand"));
    act(() => result.current.onCanvasPointerDown({ ...down, target: surface }));
    expect(result.current.isPanning).toBe(false);
  },
);

it("shared drag 中に scroller から pointerleave しても離脱を送らず、付箋のドラッグは維持する", () => {
  const { result, onCursorLeave, onNoteDragCancel, onNoteDragEnd } = setup({
    withSharedDrag: true,
  });
  act(() => {
    result.current.onNoteDragStart("shared-1", {
      pointerId: 7,
      clientX: 120,
      clientY: 130,
    } as unknown as PointerEvent<HTMLButtonElement>);
    result.current.onPresencePointerLeave({
      type: "pointerleave",
      pointerId: 7,
      clientX: 950,
      clientY: 300,
    } as unknown as PointerEvent<HTMLDivElement>);
  });

  expect(onCursorLeave).not.toHaveBeenCalled();
  expect(onNoteDragCancel).not.toHaveBeenCalled();
  expect(result.current.isNoteDragging).toBe(true);

  act(() => {
    result.current.onPointerEnd({
      pointerId: 7,
      clientX: 700,
      clientY: 250,
      pointerType: "mouse",
      target: document.createElement("div"),
    } as unknown as PointerEvent<HTMLDivElement>);
  });
  expect(onNoteDragEnd).toHaveBeenCalledWith(
    "shared-1",
    expect.any(Number),
    expect.any(Number),
  );
  expect(result.current.isNoteDragging).toBe(false);
});

describe("マイ付箋を「出す」で見えている盤面の中央へ出す（スマホ縦の B1）", () => {
  const ownTurn = buildSharingState({
    status: "active",
    currentIndex: 0,
    order: [
      {
        userId: "11111111-1111-4111-8111-111111111111",
        name: "本人",
        color: "yellow",
      },
    ],
  });

  it("下のシートに隠れていない盤面の中央へ、付箋の中心を合わせて出す", () => {
    const note = buildNote({ id: "private-1", visibility: "private" });
    const { result, onPrivateNotePublish, toolbar } = setup({
      phase: buildPhaseStep(2),
      privateNotes: [note],
      sharing: ownTurn,
    });
    // 盤面は (10,20)-(810,620)。シートは y=420 から下を覆う。
    toolbar.getBoundingClientRect = () => new DOMRect(10, 420, 800, 200);
    const camera = result.current.camera;
    act(() => result.current.onPrivateNotePublishToView?.(note.id));

    expect(onPrivateNotePublish).toHaveBeenCalledTimes(1);
    const [id, x, y] = onPrivateNotePublish.mock.calls[0];
    expect(id).toBe(note.id);
    const center = {
      x: (400 - camera.x) / camera.zoom,
      y: (200 - camera.y) / camera.zoom,
    };
    expect(x + NOTE_WIDTH / 2).toBeCloseTo(center.x, 0);
    expect(y + getNoteHeight(note.content, note.fontSize) / 2).toBeCloseTo(
      center.y,
      0,
    );
  });

  it("上の案内に覆われた所も除いて、見えている盤面の中央へ出す", () => {
    const note = buildNote({ id: "private-1", visibility: "private" });
    const { result, onPrivateNotePublish, toolbar } = setup({
      phase: buildPhaseStep(2),
      privateNotes: [note],
      sharing: ownTurn,
      // 上の 200px は現在地・案内に覆われている。
      getFitInsets: () => ({ top: 200, right: 0, bottom: 0, left: 0 }),
    });
    toolbar.getBoundingClientRect = () => new DOMRect(10, 420, 800, 200);
    const camera = result.current.camera;
    act(() => result.current.onPrivateNotePublishToView?.(note.id));
    const [, , y] = onPrivateNotePublish.mock.calls[0];
    // 見えている範囲は y=220〜420 なので、中央は画面の y=320（盤面の中では 300）。
    expect(y + getNoteHeight(note.content, note.fontSize) / 2).toBeCloseTo(
      (300 - camera.y) / camera.zoom,
      0,
    );
  });

  it("スマホ縦でタイマーの段と発表の案内の下から、見えている盤面の中央へ出す", () => {
    const note = buildNote({ id: "private-1", visibility: "private" });
    const { result, onPrivateNotePublish, toolbar } = setup({
      phase: buildPhaseStep(2),
      privateNotes: [note],
      sharing: ownTurn,
    });
    toolbar.getBoundingClientRect = () => new DOMRect(10, 420, 800, 200);
    // 盤面の root は y=20 から。タイマーの段が 120px、発表の案内が 80px を占める。
    const root = document.createElement("div");
    root.getBoundingClientRect = () => new DOMRect(10, 20, 800, 600);
    root.style.setProperty("--board-timer-row-bottom", "120px");
    root.style.setProperty("--board-mobile-announcement-space", "80px");
    result.current.boardRootRef.current = root;
    const camera = result.current.camera;
    act(() => result.current.onPrivateNotePublishToView?.(note.id));
    const [, , y] = onPrivateNotePublish.mock.calls[0];
    // 見えている範囲は y=220〜420 なので、中央は画面の y=320（盤面の中では 300）。
    expect(y + getNoteHeight(note.content, note.fontSize) / 2).toBeCloseTo(
      (300 - camera.y) / camera.zoom,
      0,
    );
  });

  it("見えている盤面が付箋より狭いときは、案内の下に付箋の上端をそろえて隠さない", () => {
    const note = buildNote({ id: "private-1", visibility: "private" });
    const { result, onPrivateNotePublish, toolbar } = setup({
      phase: buildPhaseStep(2),
      privateNotes: [note],
      sharing: ownTurn,
    });
    // 案内の下端は y=220、シートは y=240 から。間は 20px しかない。
    toolbar.getBoundingClientRect = () => new DOMRect(10, 240, 800, 380);
    const root = document.createElement("div");
    root.getBoundingClientRect = () => new DOMRect(10, 20, 800, 600);
    root.style.setProperty("--board-timer-row-bottom", "120px");
    root.style.setProperty("--board-mobile-announcement-space", "80px");
    result.current.boardRootRef.current = root;
    const camera = result.current.camera;
    act(() => result.current.onPrivateNotePublishToView?.(note.id));
    const [, , y] = onPrivateNotePublish.mock.calls[0];
    // 付箋の上端が、案内の下端（盤面の中では y=200）より下に来る。
    expect(y).toBeGreaterThanOrEqual((200 - camera.y) / camera.zoom);
  });

  it("自分の番でなければ出さない", () => {
    const note = buildNote({ id: "private-1", visibility: "private" });
    const { result, onPrivateNotePublish } = setup({
      phase: buildPhaseStep(2),
      privateNotes: [note],
      // 既定の順番では本人が 1 番目なので、2 番目の人の番にする。
      sharing: buildSharingState({ status: "active", currentIndex: 1 }),
    });
    act(() => result.current.onPrivateNotePublishToView?.(note.id));
    expect(onPrivateNotePublish).not.toHaveBeenCalled();
  });
});

describe("2 軸マップで、選んだ付箋を置き先のタップで置く（スマホ縦の E1）", () => {
  const ownTurn = buildSharingState({
    status: "active",
    currentIndex: 0,
    order: [
      {
        userId: "11111111-1111-4111-8111-111111111111",
        name: "本人",
        color: "yellow",
      },
    ],
  });

  it("3-2 の自分の番に、マイ付箋をタップした所を中心に置いて出す", () => {
    const note = buildNote({ id: "private-1", visibility: "private" });
    const { result, onPrivateNotePublish } = setup({
      phase: buildPhaseStep(2, 3),
      privateNotes: [note],
      sharing: ownTurn,
      ideaMapSizeLevel: 2,
    });
    result.current.ideaMapPlaneRef.current = mapPlane(
      new DOMRect(100, 100, 400, 200),
      0.75,
    );
    let placed = false;
    act(() => {
      placed = result.current.onNotePlaceOnMap?.(note.id, 300, 200) ?? false;
    });
    expect(placed).toBe(true);
    const [id, x, y] = onPrivateNotePublish.mock.calls[0];
    expect(id).toBe(note.id);
    expect(x).toBeCloseTo(50);
    expect(y).toBeCloseTo(50);
  });

  it("3-2 で自分の番でなければ出さない", () => {
    const note = buildNote({ id: "private-1", visibility: "private" });
    const { result, onPrivateNotePublish } = setup({
      phase: buildPhaseStep(2, 3),
      privateNotes: [note],
      sharing: buildSharingState({ status: "active", currentIndex: 1 }),
      ideaMapSizeLevel: 2,
    });
    result.current.ideaMapPlaneRef.current = mapPlane(
      new DOMRect(100, 100, 400, 200),
      0.75,
    );
    act(() => {
      result.current.onNotePlaceOnMap?.(note.id, 300, 200);
    });
    expect(onPrivateNotePublish).not.toHaveBeenCalled();
  });

  it("3-3 では共有付箋を、タップした所を中心に動かす（ドラッグと同じ移動の経路）", () => {
    const { result, onNoteDragStart, onNoteDragEnd } = setup({
      phase: buildPhaseStep(3, 3),
      withSharedDrag: true,
      sharedNotePosition: { x: 10, y: 10 },
      ideaMapSizeLevel: 2,
    });
    result.current.ideaMapPlaneRef.current = mapPlane(
      new DOMRect(100, 100, 400, 200),
      0.75,
    );
    act(() => {
      result.current.onNotePlaceOnMap?.("shared-1", 350, 200);
    });
    expect(onNoteDragStart).toHaveBeenCalledWith("shared-1");
    const [id, x, y] = onNoteDragEnd.mock.calls[0];
    expect(id).toBe("shared-1");
    expect(x).toBeCloseTo(62.5);
    expect(y).toBeCloseTo(50);
  });
});

describe("選んだ付箋を決めた位置へ動かす（スマホ縦の D1 グループへ移動）", () => {
  it("1-3 では、ドラッグと同じ移動の経路で、渡した位置へ動かす", () => {
    const { result, onNoteDragStart, onNoteDragEnd } = setup({
      phase: buildPhaseStep(3),
      withSharedDrag: true,
      sharedNotePosition: { x: 10, y: 10 },
    });
    let moved = false;
    act(() => {
      moved = result.current.onNoteMoveTo?.("shared-1", 640, 320) ?? false;
    });
    expect(moved).toBe(true);
    expect(onNoteDragStart).toHaveBeenCalledWith("shared-1");
    expect(onNoteDragEnd).toHaveBeenCalledWith("shared-1", 640, 320);
  });

  it("動かせないステップ（投票）では動かさない", () => {
    const { result, onNoteDragStart, onNoteDragEnd } = setup({
      phase: buildPhaseStep(4),
      withSharedDrag: true,
      sharedNotePosition: { x: 10, y: 10 },
    });
    let moved = true;
    act(() => {
      moved = result.current.onNoteMoveTo?.("shared-1", 640, 320) ?? false;
    });
    expect(moved).toBe(false);
    expect(onNoteDragStart).not.toHaveBeenCalled();
    expect(onNoteDragEnd).not.toHaveBeenCalled();
  });
});
