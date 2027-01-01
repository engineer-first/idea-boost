"use client";

import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import {
  isIdeaMappingStep,
  isPersonalWritingStep,
  isPhaseStep,
  isPresenterViewFollowStep,
  type RoomPhase,
} from "@/contracts/phase";
import type { SharingState } from "@/contracts/room-protocol";
import { canPublishNoteInTurn } from "@/contracts/sharing";
import type { Note } from "@/features/notes";
import { getBoardPermissions } from "./board-permissions";
import {
  type CanvasBounds,
  type CanvasCamera,
  type CanvasFitInsets,
  type CanvasPoint,
  clampCanvasCoordinate,
  isCanvasBoundsVisible,
} from "./canvas-camera";
import type { CanvasFitArea } from "./canvas-fit";
import {
  clampIdeaValueFeasibilityMapCoordinate,
  getIdeaMapNoteDisplayMetrics,
  getIdeaMapNoteGeometry,
  getIdeaMapViewportNotePointFromClientPosition,
  getIdeaMapWorldLayout,
  getIdeaValueFeasibilityMapPointFromClientPosition,
  isIdeaMapViewportStep,
} from "./idea-value-feasibility-map";
import type { LiveCamera } from "./live-camera";
import {
  findNewlyPresentedNote,
  ideaMapNoteWorldCenter,
} from "./presented-note";
import { type BoardDrag, useBoardDrag } from "./use-board-drag";
import { useCanvasCamera } from "./use-canvas-camera";
import type { CanvasTool } from "./use-canvas-selection";
import { useIdeaValueFeasibilityMapInput } from "./use-idea-value-feasibility-map-input";
import type { RemotePresenterView } from "./use-presenter-view";
import { useReleaseWait } from "./use-release-wait";
import { usePhoneBoard } from "./use-wide-board";

// スマホ縦で付箋の本文を読める、画面上の付箋の幅（px）。
const PHONE_READABLE_NOTE_WIDTH = 160;

export type UseRoomBoardInteractionsArgs = {
  getFitInsets?: (viewport: HTMLDivElement) => CanvasFitInsets;
  notes: Note[];
  // 付箋のほかに、最初の表示と全体表示で入れる物（成果から続けたルームの札など）。
  extraFitAreas?: readonly CanvasFitArea[];
  /** 入った直後だけ合わせる範囲。null の間は合わせずに待つ（use-canvas-camera）。 */
  initialFitAreas?: readonly CanvasFitArea[] | null;
  /** initialFitAreas を画面の幅いっぱいに合わせる（use-canvas-camera）。 */
  initialFitToWidth?: boolean;
  selectedNoteIds?: readonly string[];
  movePending?: boolean;
  moveBlocked?: boolean;
  onPendingMoveInterrupt?: () => void;
  privateNotes: Note[];
  currentUserId: string;
  draggingNoteId: string | null;
  phase: RoomPhase;
  // フリーボードで始めた部屋。投票・決定へ進んでも2軸マップを使わず、付箋に合わせる。
  freeBoardRoom?: boolean;
  isAdditionalWriting?: boolean;
  sharing?: SharingState | null;
  isDecided?: boolean;
  ideaMapSizeLevel?: number;
  ideaMapSizeInitialized?: boolean;
  // フリーボードで自分が書いた付箋。見えない所に置かれたら、見える所へ視点を動かす。
  revealNoteId?: string | null;
  onNoteDragStart: (
    noteId: string,
    selectedNoteIds?: readonly string[],
  ) => void;
  onNoteDragMove: (noteId: string, x: number, y: number) => void;
  onNoteDragEnd: (noteId: string, x: number, y: number) => void;
  onNoteDragCancel: (noteId: string) => void;
  onPrivateNotePublish: (noteId: string, x: number, y: number) => void;
  onCursorMove: (
    point: { x: number; y: number },
    draggingNoteId: string | null,
  ) => void;
  onCursorLeave: () => void;
  presenterView?: RemotePresenterView | null;
  isFollowingPresenter?: boolean;
  onManualPanStart?: () => void;
};

export type RoomBoardInteractions = {
  boardRootRef: RefObject<HTMLDivElement | null>;
  boardScrollerRef: RefObject<HTMLDivElement | null>;
  ideaMapPlaneRef: RefObject<HTMLDivElement | null>;
  privateToolbarRef: RefObject<HTMLDivElement | null>;
  notes: Note[];
  privateNotes: Note[];
  dragGhost: { note: Note; x: number; y: number } | null;
  dragPreview?: {
    note: Note;
    left: number;
    top: number;
    width: number;
    height: number;
    noteDisplayScale?: number;
    /** ボードの上にある間の倍率。置いた後の付箋と同じ形（幅・高さ・文字）をこの倍率で描く。 */
    boardZoom?: number;
    unscaledNoteHeight?: number;
    clipPath?: string;
  } | null;
  privateDropPlaceholder?: { noteId: string };
  /** 自分の番でない人がマイ付箋を一覧の外へ運ぼうとしている間 true。 */
  privateNotePublishBlocked?: boolean;
  isNoteDragging: boolean;
  hasActiveNoteDrag?: (pointerId: number) => boolean;
  localDraggingNoteId?: string | null;
  camera: CanvasCamera;
  // パン・ズームの途中に進む表示中のカメラ（camera は操作が止まってからそろう）。
  liveCamera?: LiveCamera;
  displayZoom?: number;
  onSelectionChange?: (ids: readonly string[]) => void;
  gridStyle: CSSProperties;
  isPanning: boolean;
  onCanvasPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onCanvasPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onCanvasPointerEnd: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onToolChange?: (tool: CanvasTool) => void;
  onGestureBlockedChange?: (blocked: boolean) => void;
  /**
   * 自分のカーソルをほかの人の盤面から隠すかを伝える。付箋のコメントを書いている間に使う
   * （名前つきのカーソルが、誰が書いたかの手がかりになるため。ADR 0070）。
   */
  onCursorHiddenChange?: (hidden: boolean) => void;
  hasPan?: () => boolean;
  cancelPan?: () => void;
  consumePanClick?: () => boolean;
  onSharedNotesDragIntent: (
    noteIds: readonly string[],
    event: ReactPointerEvent<HTMLElement>,
    origin?: { clientX: number; clientY: number },
    anchorId?: string,
  ) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  /** 範囲が見えなければ、倍率を変えずに見える所まで寄せる（書いている付箋・キーで選んだ付箋）。
   * surroundings を渡すと、それも一緒に入る所まで引くことがある（決めた付箋のグループの名前）。 */
  onRevealBounds?: (
    bounds: CanvasBounds,
    margin?: number,
    surroundings?: CanvasBounds,
  ) => void;
  /** 範囲が丸ごと見えるように合わせる（右下の地図で区画へ移る）。 */
  onFitBounds?: (
    bounds: CanvasBounds,
    options?: { smooth?: boolean; clearOf?: CanvasBounds },
  ) => CanvasCamera | null;
  /** 控えておいた位置と倍率へ滑らかに戻す（付箋の検索の「元の場所」）。 */
  onMoveTo?: (camera: CanvasCamera) => boolean;
  /** 板の 1 点を、今の倍率のまま画面の真ん中にする（右下の地図を引きずる）。 */
  onCenterOn?: (center: CanvasPoint) => void;
  onFitToNotes: (
    insets?: CanvasFitInsets,
    options?: { smooth?: boolean },
  ) => boolean | undefined;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerEnd: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCaptureLost?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  cancelCurrentNoteDrag: (includePrivate?: boolean) => void;
  revealWorldCenter?: (center: { x: number; y: number }) => void;
  onPresencePointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPresencePointerLeave: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onNoteDragStart: (
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
    origin?: { clientX: number; clientY: number },
  ) => void;
  onPrivateNoteDragStart: (
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
    origin?: { clientX: number; clientY: number },
  ) => void;
  /**
   * マイ付箋を、マイ付箋の欄に隠れていない盤面の中央へ出す（スマホ縦の「出す」、B1）。
   * 2 軸マップのステップでは置き先を選ぶ必要があるので使わない。
   */
  onPrivateNotePublishToView?: (noteId: string) => void;
  /**
   * 2 軸マップで、選んだ付箋をタップした所を中心に置く（スマホ縦の E1）。マイ付箋は
   * 自分の番に出し、共有付箋はドラッグと同じ移動の経路で動かす。置けたら true。
   */
  onNotePlaceOnMap?: (
    noteId: string,
    clientX: number,
    clientY: number,
  ) => boolean;
  /**
   * 共有付箋を、盤面の座標で決めた位置へ動かす（スマホ縦の D1 グループへ移動）。
   * ドラッグと同じ移動の経路を使う。動かせたら true。
   */
  onNoteMoveTo?: (noteId: string, x: number, y: number) => boolean;
};

function readPixels(element: HTMLElement, name: string): number {
  const value = Number.parseFloat(element.style.getPropertyValue(name));
  return Number.isFinite(value) ? value : 0;
}

export function useRoomBoardInteractions({
  getFitInsets,
  notes,
  extraFitAreas,
  initialFitAreas,
  initialFitToWidth,
  selectedNoteIds,
  movePending = false,
  moveBlocked = movePending,
  onPendingMoveInterrupt,
  privateNotes,
  currentUserId,
  draggingNoteId,
  phase,
  freeBoardRoom = false,
  isAdditionalWriting = false,
  sharing = null,
  isDecided = false,
  ideaMapSizeLevel = 0,
  ideaMapSizeInitialized = true,
  revealNoteId = null,
  onNoteDragStart,
  onNoteDragMove,
  onNoteDragEnd,
  onNoteDragCancel,
  onPrivateNotePublish,
  onCursorMove,
  onCursorLeave,
  presenterView = null,
  isFollowingPresenter = true,
  onManualPanStart,
}: UseRoomBoardInteractionsArgs): RoomBoardInteractions {
  const boardRootRef = useRef<HTMLDivElement>(null);
  const boardScrollerRef = useRef<HTMLDivElement>(null);
  const privateToolbarRef = useRef<HTMLDivElement>(null);
  const usesIdeaMapViewport = isIdeaMapViewportStep(phase, freeBoardRoom);
  const isPhoneBoard = usePhoneBoard();
  const presenterViewRef = useRef<RemotePresenterView | null>(presenterView);
  presenterViewRef.current = presenterView;

  const isFollowingPresenterRef = useRef(isFollowingPresenter);
  isFollowingPresenterRef.current = isFollowingPresenter;

  const zoomRatioRef = useRef<number | null>(null);
  const lastPresenterUserIdRef = useRef<string | null>(null);
  const wasFollowingRef = useRef(false);

  const handleCameraZoomChange = useCallback((zoom: number) => {
    const view = presenterViewRef.current?.view;

    if (
      !isFollowingPresenterRef.current ||
      !view ||
      view.coordinateSpace !== "canvas" ||
      view.zoom <= 0
    ) {
      return;
    }

    zoomRatioRef.current = zoom / view.zoom;
  }, []);
  const isIdeaValueFeasibilityMapVisible =
    !freeBoardRoom &&
    phase.kind === "step" &&
    ((phase.phase === 3 &&
      (!isPersonalWritingStep(phase) || notes.length > 0)) ||
      isIdeaMappingStep(phase));

  const {
    camera,
    liveCamera,
    displayZoom,
    setSelectedNoteIds,
    preserveCamera,
    gridStyle,
    isPanning,
    worldPointFromClient,
    fitToNotes,
    revealBounds,
    fitBounds,
    moveTo,
    centerOn,
    zoomIn,
    zoomOut,
    resetZoom,
    setInteractionTool,
    setGestureBlocked,
    hasPan,
    cancelPan,
    consumePanClick,
    cameraRef,
    followWorldCenter,
    cancelFollowAnimation,
    handlePointerDown: onCanvasPointerDown,
    handlePointerMove: onCanvasPointerMove,
    handlePointerEnd: onCanvasPointerEnd,
  } = useCanvasCamera({
    viewportRef: boardScrollerRef,
    isViewportEnabled: isAdditionalWriting || !isPersonalWritingStep(phase),
    getFitInsets,
    notes,
    extraFitAreas,
    initialFitAreas,
    initialFitToWidth,
    // フェーズが変わると別の盤面になる。フリーボードは 1 枚の板を使い続ける。
    boardKey:
      !freeBoardRoom && phase.kind === "step" ? `${phase.phase}` : undefined,
    selectedNoteIds,
    // 2軸マップの枠に合わせる。フリーボードで始めた部屋は付箋に合わせる。
    fitViewport:
      !freeBoardRoom &&
      phase.kind === "step" &&
      ((phase.phase === 3 &&
        (!isPersonalWritingStep(phase) || notes.length > 0)) ||
        isIdeaMappingStep(phase)),
    ideaMapFitKey:
      usesIdeaMapViewport && phase.kind === "step"
        ? `${phase.phase}-${phase.step}`
        : undefined,
    // 発表の順番が変わると上の案内が入れ替わるので、まだ動かしていなければ合わせ直す。
    // スマホ縦は全体表示だと付箋が読めないので、付箋の幅が画面で約160pxになる倍率から見せる。
    // 2軸マップだけは、軸の名前と位置が読めるようマップ全体から始める。
    // 背景のダブルタップで寄る・全体へ戻る（案 B）。
    readableZoom: isPhoneBoard
      ? PHONE_READABLE_NOTE_WIDTH / NOTE_WIDTH
      : undefined,
    ideaMapRefitKey: usesIdeaMapViewport
      ? `${sharing?.status ?? "none"}:${sharing?.currentIndex ?? "none"}`
      : undefined,
    temporaryView: isAdditionalWriting,
    panOnBackground: isAdditionalWriting,
    ideaMapSizeLevel,
    ideaMapSizeInitialized,
    onManualPanStart,
    onZoomChange: handleCameraZoomChange,
    // 2軸マップは倍率で付箋の文字の大きさを変えるので、操作の途中も描き直す。
    deferCameraRender:
      !isIdeaValueFeasibilityMapVisible && !usesIdeaMapViewport,
    // ボタン・キーの拡大縮小は、倍率と数字を滑らかに変える（本流の盤面・フリーボード共通）。
    smoothZoom: true,
  });
  useEffect(() => {
    if (usesIdeaMapViewport) preserveCamera();
  }, [usesIdeaMapViewport, preserveCamera]);
  useEffect(() => {
    if (
      !isFollowingPresenter ||
      !presenterView ||
      usesIdeaMapViewport ||
      presenterView.view.coordinateSpace !== "canvas"
    ) {
      if (!isFollowingPresenter || !presenterView || usesIdeaMapViewport) {
        wasFollowingRef.current = false;
        cancelFollowAnimation();
      }
      return;
    }

    const presenterChanged =
      lastPresenterUserIdRef.current !== presenterView.userId;

    // 初回フォロー、または発表者が変わった時点で、
    // 現在の個人ズームを維持する比率を初期化する。
    if (
      presenterChanged ||
      !wasFollowingRef.current ||
      zoomRatioRef.current === null
    ) {
      zoomRatioRef.current = cameraRef.current.zoom / presenterView.view.zoom;
    }

    lastPresenterUserIdRef.current = presenterView.userId;
    wasFollowingRef.current = true;

    const localZoom = presenterView.view.zoom * (zoomRatioRef.current ?? 1);

    followWorldCenter(
      {
        x: presenterView.view.centerX,
        y: presenterView.view.centerY,
      },
      localZoom,
    );
  }, [
    isFollowingPresenter,
    presenterView?.userId,
    presenterView?.view.coordinateSpace,
    presenterView?.view.centerX,
    presenterView?.view.centerY,
    presenterView?.view.zoom,
    usesIdeaMapViewport,
    cameraRef,
    followWorldCenter,
    cancelFollowAnimation,
    presenterView,
  ]);
  // スマホ縦の 2 軸マップの共有では、発表者の視点を追わない代わりに、出た付箋へ読める倍率で寄る。
  // 自分で盤面を動かすと止まり、「発表に戻る」で最後に出た付箋へ戻る（案 B）。
  const followsPresentedNotes =
    isPhoneBoard && usesIdeaMapViewport && sharing?.status === "active";
  const knownNoteIdsRef = useRef<Set<string> | null>(null);
  const lastPresentedNoteIdRef = useRef<string | null>(null);
  const wasFollowingPresentedRef = useRef(isFollowingPresenter);
  const revealPresentedNote = useCallback(
    (note: Note) => {
      followWorldCenter(
        ideaMapNoteWorldCenter(
          note,
          getIdeaMapWorldLayout(ideaMapSizeLevel).plane,
        ),
        Math.max(
          cameraRef.current.zoom,
          PHONE_READABLE_NOTE_WIDTH / NOTE_WIDTH,
        ),
      );
    },
    [followWorldCenter, ideaMapSizeLevel, cameraRef],
  );
  useEffect(() => {
    if (!followsPresentedNotes) {
      knownNoteIdsRef.current = null;
      lastPresentedNoteIdRef.current = null;
      return;
    }
    const known = knownNoteIdsRef.current;
    knownNoteIdsRef.current = new Set(notes.map(({ id }) => id));
    // 入った時点で盤面にある付箋には寄らない。
    if (known === null) return;
    const note = findNewlyPresentedNote(known, notes, currentUserId);
    if (!note) return;
    lastPresentedNoteIdRef.current = note.id;
    if (isFollowingPresenterRef.current) revealPresentedNote(note);
  }, [followsPresentedNotes, notes, currentUserId, revealPresentedNote]);
  useEffect(() => {
    const resumed = isFollowingPresenter && !wasFollowingPresentedRef.current;
    wasFollowingPresentedRef.current = isFollowingPresenter;
    if (!resumed || !followsPresentedNotes) return;
    const note = notes.find(({ id }) => id === lastPresentedNoteIdRef.current);
    if (note) revealPresentedNote(note);
  }, [isFollowingPresenter, followsPresentedNotes, notes, revealPresentedNote]);
  // フリーボードでは置き場所をアプリが決めるので、書いた付箋が画面の外や書く欄の下に出ることがある。
  // 書いた本人の視点だけを、その付箋が見える所へ 1 回動かす。届く前に受け取りが来ても、届いてから動かす。
  const revealedNoteIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      phase.kind !== "free" ||
      !revealNoteId ||
      revealedNoteIdRef.current === revealNoteId
    )
      return;
    const note = notes.find(({ id }) => id === revealNoteId);
    const viewport = boardScrollerRef.current;
    if (!note || !viewport) return;
    revealedNoteIdRef.current = revealNoteId;
    const rect = viewport.getBoundingClientRect();
    const size = {
      width: rect.width || viewport.clientWidth,
      height: rect.height || viewport.clientHeight,
    };
    if (size.width <= 0 || size.height <= 0) return;
    const bounds = {
      x: note.x,
      y: note.y,
      width: NOTE_WIDTH,
      height: getNoteHeight(note.content, note.fontSize),
    };
    if (
      isCanvasBoundsVisible(
        bounds,
        cameraRef.current,
        size,
        getFitInsets?.(viewport),
      )
    )
      return;
    followWorldCenter(
      { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      cameraRef.current.zoom,
    );
  }, [
    phase.kind,
    revealNoteId,
    notes,
    cameraRef,
    followWorldCenter,
    getFitInsets,
  ]);
  const mapNoteGeometry = useMemo(
    () =>
      getIdeaMapNoteGeometry(
        ideaMapSizeLevel,
        notes.map((note) => getNoteHeight(note.content, note.fontSize)),
      ),
    [ideaMapSizeLevel, notes],
  );
  const {
    ideaMapPlaneRef,
    isIdeaValueFeasibilityMappingStep,
    pointFromClient,
  } = useIdeaValueFeasibilityMapInput({
    phase,
    geometry: usesIdeaMapViewport ? undefined : mapNoteGeometry,
    fallbackPointFromClient: worldPointFromClient,
  });
  // マップの上の画面座標から、付箋の位置（実現のしやすさ・価値）を求める。
  // grab は付箋のどこを持っているかの割合（0〜1）。
  const mapNotePointFromClient = useCallback(
    (
      clientX: number,
      clientY: number,
      note: Note,
      grab: { x: number; y: number },
    ): CanvasPoint | null => {
      if (!usesIdeaMapViewport) return null;
      const plane = ideaMapPlaneRef.current;
      if (!plane) return null;
      const rect = plane.getBoundingClientRect();
      const responsiveScaleValue = window
        .getComputedStyle(plane)
        .getPropertyValue("--idea-map-note-scale");
      const parsedResponsiveScale = Number.parseFloat(responsiveScaleValue);
      const responsiveScale =
        Number.isFinite(parsedResponsiveScale) && parsedResponsiveScale > 0
          ? parsedResponsiveScale
          : 1;
      const mapZoom =
        plane.clientWidth > 0 ? rect.width / plane.clientWidth : 1;
      // ボード上のマップでは付箋の大きさを広さで変えない。拡大率は mapZoom に含まれる。
      const metrics = getIdeaMapNoteDisplayMetrics(
        note,
        ideaMapSizeLevel,
        responsiveScale,
        1,
      );
      const noteWidth = metrics.displayWidth * mapZoom;
      const noteHeight = metrics.displayHeight * mapZoom;
      const point = getIdeaMapViewportNotePointFromClientPosition(
        clientX,
        clientY,
        {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
        },
        { width: noteWidth, height: noteHeight },
        { x: grab.x * noteWidth, y: grab.y * noteHeight },
      );
      return point ? { x: point.feasibility, y: point.value } : null;
    },
    [ideaMapSizeLevel, usesIdeaMapViewport, ideaMapPlaneRef.current],
  );
  const notePositionFromClient = useCallback(
    (clientX: number, clientY: number, drag: BoardDrag): CanvasPoint | null =>
      mapNotePointFromClient(clientX, clientY, drag.note, {
        x: drag.previewWidth > 0 ? drag.previewOffsetX / drag.previewWidth : 0,
        y:
          drag.previewHeight > 0 ? drag.previewOffsetY / drag.previewHeight : 0,
      }),
    [mapNotePointFromClient],
  );
  // 固定マップ以外はdevelopの移動権限と、付箋が収まる高さの制約を維持する。
  const canMoveSharedNotes =
    !moveBlocked &&
    getBoardPermissions(phase, isDecided).canMoveNote &&
    (usesIdeaMapViewport ||
      !isIdeaValueFeasibilityMappingStep ||
      mapNoteGeometry.height > mapNoteGeometry.maxNoteHeight);
  const canPublish = canPublishNoteInTurn(phase, sharing, currentUserId);
  const isIdeaMapCursorSurface = isIdeaValueFeasibilityMapVisible;

  const {
    drag,
    publishBlocked,
    renderedNotes,
    renderedPrivateNotes,
    handleSharedNoteDragStart,
    handlePrivateDragStart,
    handlePointerMove,
    handlePointerEnd,
    handlePointerCancel,
    cancelCurrentNoteDrag,
    isCurrentDragPointer,
    hasActiveDragPointer,
  } = useBoardDrag({
    notes,
    selectedNoteIds,
    privateNotes,
    boardScrollerRef,
    worldPointFromClient: pointFromClient,
    privateToolbarRef,
    preservePrivateGrabOffset: !isIdeaValueFeasibilityMappingStep,
    clampCoordinate: isIdeaValueFeasibilityMappingStep
      ? clampIdeaValueFeasibilityMapCoordinate
      : undefined,
    notePositionFromClient: usesIdeaMapViewport
      ? notePositionFromClient
      : undefined,
    canMoveSharedNotes,
    keepPrivateDragInList: isPersonalWritingStep(phase),
    canPublish,
    // 聞き手が発表者の視点で見るステップで、自分が発表者の間。
    avoidPrivatePanelColumn: canPublish && isPresenterViewFollowStep(phase),
    onNoteDragStart,
    onNoteDragMove,
    onNoteDragEnd,
    onNoteDragCancel,
    onPrivateNotePublish,
  });

  useEffect(() => {
    const interrupt = () => {
      cancelCurrentNoteDrag(true);
      if (movePending) onPendingMoveInterrupt?.();
      onCursorLeave();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") interrupt();
    };
    window.addEventListener("keydown", keydown);
    window.addEventListener("blur", interrupt);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("blur", interrupt);
    };
  }, [
    cancelCurrentNoteDrag,
    movePending,
    onPendingMoveInterrupt,
    onCursorLeave,
  ]);

  const dragGhost =
    drag?.status === "shared" && !notes.some((note) => note.id === drag.note.id)
      ? { note: drag.note, x: drag.x, y: drag.y }
      : null;
  const dragPreview =
    drag?.status === "private"
      ? (() => {
          const preview: NonNullable<RoomBoardInteractions["dragPreview"]> = {
            // 掴んだ後に保存が確定した本文も、運んでいる途中で反映する。
            note:
              privateNotes.find((note) => note.id === drag.note.id) ??
              drag.note,
            left: drag.clientX - drag.previewOffsetX,
            top: drag.clientY - drag.previewOffsetY,
            width: drag.previewWidth,
            height: drag.previewHeight,
          };
          const toolbarBounds =
            privateToolbarRef.current?.getBoundingClientRect();
          const isPointerOverToolbar =
            toolbarBounds !== undefined &&
            drag.clientX >= toolbarBounds.left &&
            drag.clientX <= toolbarBounds.right &&
            drag.clientY >= toolbarBounds.top &&
            drag.clientY <= toolbarBounds.bottom;
          if (
            isPhaseStep(phase, 3, 2) &&
            !isPointerOverToolbar &&
            typeof window !== "undefined"
          ) {
            // マップ上で見える大きさ（ボードの拡大率）で運ぶ。
            const responsiveScale =
              Number.isFinite(camera.zoom) && camera.zoom > 0 ? camera.zoom : 1;
            const {
              displayHeight,
              unscaledHeight,
              displayScale,
              displayWidth,
            } = getIdeaMapNoteDisplayMetrics(
              drag.note,
              ideaMapSizeLevel,
              responsiveScale,
              1,
            );
            const horizontalGrabRatio = drag.previewWidth
              ? drag.previewOffsetX / drag.previewWidth
              : 0;
            const verticalGrabRatio = drag.previewHeight
              ? drag.previewOffsetY / drag.previewHeight
              : 0;

            return {
              ...preview,
              left: drag.clientX - horizontalGrabRatio * displayWidth,
              top: drag.clientY - verticalGrabRatio * displayHeight,
              width: displayWidth,
              height: displayHeight,
              noteDisplayScale: displayScale * responsiveScale,
              unscaledNoteHeight: unscaledHeight,
            };
          }
          const boardBounds = boardScrollerRef.current?.getBoundingClientRect();
          const isPointerOverBoard =
            boardBounds !== undefined &&
            drag.clientX >= boardBounds.left &&
            drag.clientX <= boardBounds.right &&
            drag.clientY >= boardBounds.top &&
            drag.clientY <= boardBounds.bottom;
          if (
            !usesIdeaMapViewport &&
            !isIdeaValueFeasibilityMappingStep &&
            !isPersonalWritingStep(phase) &&
            canPublish &&
            !isPointerOverToolbar &&
            isPointerOverBoard
          ) {
            // ボードの上では、離した後に盤面へ描く大きさ（ボードの倍率）で運ぶ。
            // 掴んだ割合は離したときの位置の計算と同じなので、置いた付箋は見た目の所に来る。
            const boardZoom =
              Number.isFinite(cameraRef.current.zoom) &&
              cameraRef.current.zoom > 0
                ? cameraRef.current.zoom
                : 1;
            const unscaledHeight = getNoteHeight(
              drag.note.content,
              drag.note.fontSize,
            );
            const width = NOTE_WIDTH * boardZoom;
            const height = unscaledHeight * boardZoom;
            return {
              ...preview,
              left:
                drag.clientX -
                (drag.previewWidth
                  ? drag.previewOffsetX / drag.previewWidth
                  : 0) *
                  width,
              top:
                drag.clientY -
                (drag.previewHeight
                  ? drag.previewOffsetY / drag.previewHeight
                  : 0) *
                  height,
              width,
              height,
              boardZoom,
              unscaledNoteHeight: unscaledHeight,
            };
          }
          if (
            !toolbarBounds ||
            (!isPointerOverToolbar && !isPersonalWritingStep(phase))
          )
            return preview;

          const listBounds = privateToolbarRef.current
            ?.querySelector<HTMLElement>("[data-testid='private-notes-scroll']")
            ?.getBoundingClientRect();
          const bounds =
            listBounds && listBounds.width > 0 && listBounds.height > 0
              ? listBounds
              : toolbarBounds;
          const clampWithin = (
            position: number,
            start: number,
            end: number,
            size: number,
          ) => Math.min(Math.max(position, start), Math.max(start, end - size));

          const clipRight = Math.max(
            0,
            preview.width - (bounds.right - bounds.left),
          );
          const clipBottom = Math.max(
            0,
            preview.height - (bounds.bottom - bounds.top),
          );
          return {
            ...preview,
            ...(isPersonalWritingStep(phase) &&
            (clipRight > 0 || clipBottom > 0)
              ? { clipPath: `inset(0px ${clipRight}px ${clipBottom}px 0px)` }
              : {}),
            left: clampWithin(
              preview.left,
              bounds.left,
              bounds.right,
              preview.width,
            ),
            top: clampWithin(
              preview.top,
              bounds.top,
              bounds.bottom,
              preview.height,
            ),
          };
        })()
      : null;

  const toolbarNotes = renderedPrivateNotes.filter(
    (note) =>
      !(
        note.id === drag?.note.id &&
        drag.status === "private" &&
        drag.privateDropIndex === null
      ),
  );

  // 共有付箋を掴んでいる間は「カーソルが盤面を離れた」を送らない。
  // RoomDO はこの通知で、その接続が掴んでいる移動を取り消す。
  const holdsSharedNote = (pointerId: number | undefined) =>
    pointerId !== undefined &&
    hasActiveDragPointer(pointerId) &&
    drag?.status !== "private";

  const presencePointFromPointer = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const target = event.target as HTMLElement;
    if (
      event.pointerType === "touch" ||
      target.closest(
        "input, textarea, select, [contenteditable='true'], [data-cursor-private='true']",
      )
    ) {
      return null;
    }
    const bounds = boardScrollerRef.current?.getBoundingClientRect();
    if (
      !bounds ||
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    ) {
      return null;
    }
    const mapBounds = ideaMapPlaneRef.current?.getBoundingClientRect();
    const mapPoint =
      isIdeaMapCursorSurface && mapBounds
        ? getIdeaValueFeasibilityMapPointFromClientPosition(
            event.clientX,
            event.clientY,
            mapBounds,
            false,
          )
        : null;
    const point = isIdeaMapCursorSurface
      ? mapPoint
        ? { x: mapPoint.feasibility, y: mapPoint.value }
        : null
      : pointFromClient(event.clientX, event.clientY);
    if (!point) return null;
    // presenceだけはマップ外を許可する。付箋の評価座標の制約とは分ける。
    return {
      x: clampCanvasCoordinate(point.x),
      y: clampCanvasCoordinate(point.y),
    };
  };

  // 隠している間は位置を送らない。隠した時点で、ほかの人の盤面から自分のカーソルを消す。
  const cursorHiddenRef = useRef(false);
  const onCursorLeaveRef = useRef(onCursorLeave);
  onCursorLeaveRef.current = onCursorLeave;
  const setCursorHidden = useCallback((hidden: boolean) => {
    if (hidden && !cursorHiddenRef.current) onCursorLeaveRef.current();
    cursorHiddenRef.current = hidden;
  }, []);

  const handlePresencePointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (!isCurrentDragPointer(event.pointerId)) return;
    const point = cursorHiddenRef.current
      ? null
      : presencePointFromPointer(event);
    if (!point) {
      if (!holdsSharedNote(event.pointerId)) onCursorLeave();
      return;
    }
    onCursorMove(
      point,
      drag?.status === "shared" && draggingNoteId === drag.note.id
        ? drag.note.id
        : null,
    );
  };

  // 速く振りながら離すと、盤面が捕捉を失い、ボタンが離れた移動が離す合図より先に届く。
  // 離す合図を待つ間は付箋の掴みを取り消さず、待っても届かなければ取り消す。
  const { wait: waitForRelease, stop: stopReleaseWait } = useReleaseWait(
    (pointerId) => {
      if (!hasActiveDragPointer(pointerId)) return;
      cancelCurrentNoteDrag(true);
      onCursorLeave();
    },
  );

  const handleBoardPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    // ボタンが離れた移動でも、付箋は進める。離す合図が続けて届けば、その位置で確定する。
    if (event.buttons === 0 && hasActiveDragPointer(event.pointerId))
      waitForRelease(event.pointerId);
    handlePointerMove(event);
  };

  const handleBoardPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (hasActiveDragPointer(event.pointerId)) stopReleaseWait();
    handlePointerEnd(event);
    const point = cursorHiddenRef.current
      ? null
      : presencePointFromPointer(event);
    if (point) {
      // ドラッグ終了は次の pointermove を待たず、操作対象を即座に解除する。
      onCursorMove(point, null);
    } else {
      onCursorLeave();
    }
  };

  function handlePresencePointerLeave(
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    if (!isCurrentDragPointer(event.pointerId)) return;
    // ドラッグの終了・中断は pointerup / pointercancel / lostpointercapture / blur / Escape で扱う。
    // scroller からの pointerleave だけでは共有付箋の移動を中断しない。
    if (event.type === "pointercancel") {
      onCursorLeave();
      cancelCurrentNoteDrag();
      return;
    }
    if (!holdsSharedNote(event.pointerId)) onCursorLeave();
  }

  const placeNoteOnMap = (
    noteId: string,
    clientX: number,
    clientY: number,
  ): boolean => {
    const privateNote = privateNotes.find((note) => note.id === noteId);
    const sharedNote = notes.find((note) => note.id === noteId);
    const note = privateNote ?? sharedNote;
    if (!note || note.excluded) return false;
    if (privateNote ? !canPublish : !canMoveSharedNotes) return false;
    const point = mapNotePointFromClient(clientX, clientY, note, {
      x: 0.5,
      y: 0.5,
    });
    if (!point) return false;
    if (privateNote) {
      // 出した後の自動の全体表示で、見ている場所を動かさない。
      preserveCamera();
      onPrivateNotePublish(noteId, point.x, point.y);
      return true;
    }
    onNoteDragStart(noteId);
    onNoteDragEnd(noteId, point.x, point.y);
    return true;
  };

  const moveNoteTo = (noteId: string, x: number, y: number): boolean => {
    const note = notes.find((candidate) => candidate.id === noteId);
    if (!note || note.excluded || !canMoveSharedNotes) return false;
    onNoteDragStart(noteId);
    onNoteDragEnd(noteId, clampCanvasCoordinate(x), clampCanvasCoordinate(y));
    return true;
  };

  const publishPrivateNoteToView = (noteId: string) => {
    if (!canPublish || usesIdeaMapViewport || isIdeaValueFeasibilityMapVisible)
      return;
    const note = privateNotes.find((candidate) => candidate.id === noteId);
    const scroller = boardScrollerRef.current;
    if (!note || !scroller) return;
    const rect = scroller.getBoundingClientRect();
    // 上の現在地・案内と、マイ付箋の欄（下のシート）に覆われた所を除いた、見えている盤面の中央。
    const insets = getFitInsets?.(scroller);
    // スマホ縦の発表の案内は押せない表示なので全体表示の占有に数えない。タイマーの段と案内の
    // 下端（use-floating-timer が root に書く）からを、見えている盤面とする。
    const root = boardRootRef.current;
    const reservedTop = root
      ? root.getBoundingClientRect().top +
        readPixels(root, "--board-timer-row-bottom") +
        readPixels(root, "--board-mobile-announcement-space")
      : rect.top;
    const visibleTop = Math.max(rect.top + (insets?.top ?? 0), reservedTop);
    // 「この付箋を出す」の段は出した直後に消えるので、シートの上端からその高さを除く。
    const toolbar = privateToolbarRef.current;
    const toolbarTop =
      (toolbar?.getBoundingClientRect().top ?? rect.bottom) +
      (toolbar
        ?.querySelector?.<HTMLElement>("[data-private-notes-publish]")
        ?.getBoundingClientRect().height ?? 0);
    const visibleBottom = Math.max(
      visibleTop,
      Math.min(rect.bottom - (insets?.bottom ?? 0), toolbarTop),
    );
    const noteHeight = getNoteHeight(note.content, note.fontSize);
    // 見えている盤面が付箋より狭いときは、中央ではなく案内のすぐ下に上端をそろえる。
    const noteScreenHeight = noteHeight * camera.zoom;
    const centerClientY = Math.max(
      (visibleTop + visibleBottom) / 2,
      visibleTop + noteScreenHeight / 2 + 8,
    );
    const center = worldPointFromClient(
      rect.left + rect.width / 2,
      centerClientY,
    );
    if (!center) return;
    let x = Math.round(center.x - NOTE_WIDTH / 2);
    let y = Math.round(center.y - noteHeight / 2);
    // 続けて出した付箋がぴったり重ならないよう、同じ場所に付箋があれば斜めにずらす。
    for (
      let attempt = 0;
      attempt < 10 &&
      notes.some(
        (shared) => Math.abs(shared.x - x) < 16 && Math.abs(shared.y - y) < 16,
      );
      attempt += 1
    ) {
      x += 24;
      y += 24;
    }
    // 出した後の自動の全体表示で、見ている場所を動かさない。
    preserveCamera();
    onPrivateNotePublish(
      noteId,
      clampCanvasCoordinate(x),
      clampCanvasCoordinate(y),
    );
  };

  return {
    boardRootRef,
    boardScrollerRef,
    ideaMapPlaneRef,
    privateToolbarRef,
    notes: renderedNotes,
    privateNotes: toolbarNotes,
    dragGhost,
    dragPreview,
    privateDropPlaceholder:
      drag?.status === "private" && drag.privateDropIndex !== null
        ? { noteId: drag.note.id }
        : undefined,
    privateNotePublishBlocked: publishBlocked,
    isNoteDragging: drag !== null,
    hasActiveNoteDrag: hasActiveDragPointer,
    localDraggingNoteId: drag?.note.id ?? null,
    camera,
    liveCamera,
    displayZoom,
    onSelectionChange: setSelectedNoteIds,
    gridStyle,
    isPanning,
    onCanvasPointerDown,
    onCanvasPointerMove,
    onCanvasPointerEnd,
    onToolChange: setInteractionTool,
    onGestureBlockedChange: setGestureBlocked,
    onCursorHiddenChange: setCursorHidden,
    hasPan,
    cancelPan,
    consumePanClick,
    onZoomIn: zoomIn,
    onZoomOut: zoomOut,
    onResetZoom: resetZoom,
    onFitToNotes: fitToNotes,
    onRevealBounds: revealBounds,
    onFitBounds: fitBounds,
    onMoveTo: moveTo,
    onCenterOn: centerOn,
    onPointerMove: handleBoardPointerMove,
    onPointerEnd: handleBoardPointerEnd,
    onPointerCancel: (event) => {
      if (hasActiveDragPointer(event.pointerId)) stopReleaseWait();
      handlePointerCancel(event);
    },
    onPointerCaptureLost: (event) => {
      // NoteCardからscrollerへの通常移管はchildのlostcaptureがbubbleする。
      if (event.target !== event.currentTarget) return;
      if (hasActiveDragPointer(event.pointerId)) {
        // 掴みは取り消さず、続いて届く離す合図で離した位置を確定する。
        // カーソルが離れた通知も送らない（RoomDO が掴んでいる移動を取り消すため）。
        waitForRelease(event.pointerId);
        return;
      }
      onCursorLeave();
    },
    cancelCurrentNoteDrag,
    /** 板の 1 点を、今の拡大率のまま画面の中央へ動かす（続きのキャンバスの PRD の札へ移る、ADR 0052）。 */
    revealWorldCenter: (center: { x: number; y: number }) =>
      followWorldCenter(center, cameraRef.current.zoom),
    onPresencePointerMove: handlePresencePointerMove,
    onPresencePointerLeave: handlePresencePointerLeave,
    onSharedNotesDragIntent: (ids, event, origin, anchorId) => {
      const id = anchorId ?? ids[0];
      if (!id) return;
      stopReleaseWait();
      handleSharedNoteDragStart(id, event, origin, ids);
    },
    onNoteDragStart: (noteId, event, origin) => {
      // 前の掴みの「離す合図待ち」を、新しい掴みへ持ち越さない。
      stopReleaseWait();
      handleSharedNoteDragStart(noteId, event, origin);
    },
    onPrivateNotePublishToView: publishPrivateNoteToView,
    onNotePlaceOnMap: placeNoteOnMap,
    onNoteMoveTo: moveNoteTo,
    onPrivateNoteDragStart: (noteId, event, origin) => {
      stopReleaseWait();
      // マイ付箋はviewport外にあるためcameraのpointerdownを通らない。
      // 最初のdrop後の自動fitで本人の指定位置と視野を動かさない。
      preserveCamera();
      handlePrivateDragStart(noteId, event, origin);
    },
  };
}
