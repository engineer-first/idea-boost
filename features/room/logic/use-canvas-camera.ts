"use client";

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { Note } from "@/features/notes";
import {
  CANVAS_FIT_PADDING,
  type CanvasBounds,
  type CanvasCamera,
  type CanvasCameraGoal,
  type CanvasFitInsets,
  type CanvasPoint,
  type CanvasViewport,
  cameraRevealingBounds,
  clampCanvasZoom,
  DEFAULT_CANVAS_ZOOM,
  fitCanvasCamera,
  getCanvasGridStyle,
  getDefaultCanvasCamera,
  isCanvasBoundsVisible,
  screenToWorld,
  stepCameraToward,
  steppedCanvasZoom,
  zoomAtScreenPoint,
} from "./canvas-camera";
import { getIdeaMapWorldLayout } from "./idea-value-feasibility-map";
import type { LiveCamera } from "./live-camera";
import type { CanvasTool } from "./use-canvas-selection";

// ＋／−・キーの拡大縮小は、表示の倍率（baseZoom が 100%）できりのいい段へ寄せる。
function steppedZoom(
  zoom: number,
  direction: "in" | "out",
  baseZoom: number,
): number {
  return clampCanvasZoom(
    steppedCanvasZoom(zoom / baseZoom, direction) * baseZoom,
    baseZoom,
  );
}

type CanvasPan = {
  pointerId: number;
  pointerType: string;
  startClientX: number;
  startClientY: number;
  /** 指を2本にしたときの拡大の起点にするため、最後に届いた位置を持つ。 */
  lastClientX: number;
  lastClientY: number;
  startCamera: CanvasCamera;
};

/**
 * 2本の指で広げる・すぼめる拡大縮小。1本目の指で背景をパンしている間に2本目が触れたら始める。
 * 盤面は touch-action: none なので、ブラウザがページ全体を拡大することはない。
 */
type CanvasPinch = {
  secondPointerId: number;
  points: Map<number, CanvasPoint>;
  startDistance: number;
  startMid: CanvasPoint;
  startCamera: CanvasCamera;
};

type ScheduledFrame =
  | { type: "animation"; id: number }
  | { type: "timeout"; id: ReturnType<typeof setTimeout> };

type UseCanvasCameraArgs = {
  viewportRef: RefObject<HTMLDivElement | null>;
  notes: Note[];
  // 付箋のほかに、最初の表示と全体表示で入れる物（成果から続けたルームの札など）。
  extraFitAreas?: readonly CanvasFitArea[];
  // 入った直後だけ合わせる範囲（成果の区画など）。null の間は合わせずに待つ。省けば付箋と extraFitAreas に合わせる。
  initialFitAreas?: readonly CanvasFitArea[] | null;
  // initialFitAreas を、全体ではなく画面の幅いっぱいに合わせる（スマホ縦の成果）。縦に入りきらなければ上端から見せる。
  initialFitToWidth?: boolean;
  // 今の盤面（フェーズ）。変わると付箋が入れ替わる。前の盤面で寄った位置に新しい盤面の付箋が
  // 1 枚も見えないときだけ、付箋が見える所へ合わせ直す。省けば、ずっと同じ盤面として扱う。
  boardKey?: string;
  // ユーザーがキャンバスを手動で移動し始めたときに通知する。
  onManualPanStart?: () => void;
  // ユーザー自身によるズーム変更後の倍率を通知する。
  onZoomChange?: (zoom: number) => void;
  // 追加執筆中の閲覧は既存の共有画面のカメラと分け、終了時に元へ戻す。
  temporaryView?: boolean;
  // 閲覧中のボードは選択ツールでも背景ドラッグで移動する。
  panOnBackground?: boolean;
  selectedNoteIds?: readonly string[];
  isViewportEnabled?: boolean;
  // 画面サイズで配置されたマップでは、0〜100の付箋座標をpxとしてフィットしない。
  fitViewport?: boolean;
  getFitInsets?: (viewport: HTMLDivElement) => CanvasFitInsets;
  ideaMapSizeLevel?: number;
  ideaMapSizeInitialized?: boolean;
  // パン・ズームの途中は camera（React の状態）を変えず、liveCamera だけを 1 フレームごとに進める。
  // 操作が止まってから camera をそろえる。盤面全体を毎フレーム描き直さないため。
  deferCameraRender?: boolean;
  // 2軸マップのステップ。変わったら、自分で動かした後でも全体表示に合わせ直す。
  ideaMapFitKey?: string;
  // 周りの案内が入れ替わる合図（発表の順番など）。まだ動かしていなければ合わせ直す。
  ideaMapRefitKey?: string;
  // 入ったときの倍率の下限（スマホ縦）。全体表示がこれより小さくなる画面では、この倍率で
  // 付箋の左上から見せる（2軸マップは軸と付箋の位置が読めるよう、マップ全体のまま）。
  // 渡すと、背景のダブルタップで寄る・全体へ戻る。
  readableZoom?: number;
  // 拡大縮小のボタン・キー（＋/−・100%・全体表示）で、倍率を段で変えず滑らかに寄せる。
  // ホイール・ピンチは手の動きに遅れないよう、これまでどおりすぐに変える。
  smoothZoom?: boolean;
};

type SmoothCamera = {
  goal: CanvasCameraGoal;
  frame: number;
  lastTime: number | null;
};

// 2本指のピンチ（トラックパッド・タッチ画面）の効きを強める倍率。ここだけ変えれば両方がそろって変わる。
// オーナーの頼みで、同じ指の動きで以前の3倍拡大縮小する。
export const PINCH_ZOOM_BOOST = 3;
// Ctrl+ホイールの deltaY 1 あたりの対数の変化量。マウスのホイールはこの効きのまま。
const WHEEL_ZOOM_SENSITIVITY = 0.003;
// トラックパッドのピンチは Ctrl つきの小さな px の deltaY が続けて届き、マウスのホイールの1段は約100px で届く。
// 強めた効きは、1回の変化量がホイールの1段（100px）分に届くところで頭打ちにする。
// 小さな値は3倍、中くらいはホイールの1段と同じ量、それより大きな値は今の効き。途切れず、大きく動かすほど大きく変わる。
const WHEEL_PINCH_MAX_LOG_STEP = 100 * WHEEL_ZOOM_SENSITIVITY;
// タッチの2本指は、指の間隔の比に掛ける指数。
const TOUCH_PINCH_ZOOM_EXPONENT = 1.5 * PINCH_ZOOM_BOOST;

function wheelZoomFactor(event: WheelEvent): number {
  const distance = Math.abs(event.deltaY);
  const step = distance * WHEEL_ZOOM_SENSITIVITY;
  // 行単位・ページ単位で届くホイールは強めない。
  const logStep =
    event.deltaMode === WheelEvent.DOM_DELTA_PIXEL
      ? Math.max(
          step,
          Math.min(step * PINCH_ZOOM_BOOST, WHEEL_PINCH_MAX_LOG_STEP),
        )
      : step;
  return Math.exp(-Math.sign(event.deltaY) * logStep);
}

// ボタン・キーの拡大縮小の動き。押した直後がいちばん速く、減速して止まる。
// 毎フレーム、残りの 1 - exp(-経過/時定数) だけ近づける。約 0.2 秒で 95% 進み、約 0.3 秒で止まる。
const SMOOTH_ZOOM_TIME_CONSTANT_MS = 65;
// 最初のフレームは経過時間が分からないので、1 フレーム分として動き出す。
const SMOOTH_ZOOM_FIRST_FRAME_MS = 16;
// タブが裏から戻ったときなどに、1 フレームで飛びすぎない上限。
const SMOOTH_ZOOM_MAX_FRAME_MS = 64;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function viewportSize(element: HTMLDivElement): {
  width: number;
  height: number;
} | null {
  const rect = element.getBoundingClientRect();
  const width = rect.width || element.clientWidth;
  const height = rect.height || element.clientHeight;
  return width > 0 && height > 0 ? { width, height } : null;
}

// 選んだ付箋の、打ち始めを待つ本文の欄（data-note-key-target）は文字の入力欄として扱わない。
// その欄にいる間も、Space の一時パンなど盤面のキーを受ける。
function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.dataset.noteKeyTarget === undefined &&
    (target.isContentEditable ||
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT")
  );
}

// 付箋のほかに、全体表示で見せたい板の上の物（成果から続けたルームの札など）。
/** 全体表示に入れる範囲。幅を省くと付箋の幅とみなす。 */
export type CanvasFitArea = {
  x: number;
  y: number;
  height: number;
  width?: number;
};
const NO_FIT_AREAS: readonly CanvasFitArea[] = [];

// 最初の表示と全体表示だけの余白。共通の CANVAS_FIT_PADDING を付箋の外と画面の端に 2 つ重ねると
// 付箋が小さくなるので、ここだけ狭くする。選んだ物へ寄る表示などは CANVAS_FIT_PADDING のまま。
/** 付箋の外に残す余白（盤面の座標）。上は、グループの名前（2 行で 76 出る）が上の帯に掛からない広さにする。 */
const OVERVIEW_BOARD_PADDING = { top: 56, side: 40 };
/** 操作欄・画面の端との余白（画面の px）。 */
const OVERVIEW_SCREEN_PADDING = 16;

/** 最初の表示と全体表示で見せる範囲。 */
function overviewBounds(content: CanvasBounds): CanvasBounds {
  const { top, side } = OVERVIEW_BOARD_PADDING;
  return {
    x: content.x - side,
    y: content.y - top,
    width: content.width + side * 2,
    height: content.height + top + side,
  };
}

function notesBounds(
  notes: Note[],
  extra: readonly CanvasFitArea[] = [],
  padding = CANVAS_FIT_PADDING,
): CanvasBounds | null {
  const areas = [
    ...notes.map((note) => ({
      x: note.x,
      y: note.y,
      height: getNoteHeight(note.content, note.fontSize),
      width: NOTE_WIDTH,
    })),
    ...extra,
  ];
  if (areas.length === 0) return null;
  const minX = Math.min(...areas.map((area) => area.x));
  const minY = Math.min(...areas.map((area) => area.y));
  const maxX = Math.max(
    ...areas.map((area) => area.x + (area.width ?? NOTE_WIDTH)),
  );
  const maxY = Math.max(...areas.map((area) => area.y + area.height));
  return {
    x: minX - padding,
    y: minY - padding,
    width: maxX - minX + padding * 2,
    height: maxY - minY + padding * 2,
  };
}

// 幅いっぱいに合わせるときに、画面の端との間に残す余白（画面の px）。
const WIDTH_FIT_PADDING = 8;

/** 入った直後のカメラ。toWidth なら幅を優先し、縦は入る分だけを上端から見せる。 */
function initialFitCamera(
  notes: Note[],
  areas: readonly CanvasFitArea[],
  toWidth: boolean,
  size: CanvasViewport,
  insets: CanvasFitInsets | undefined,
  baseZoom: number,
  readableZoom?: number,
): CanvasCamera | null {
  const content = notesBounds(notes, areas, 0);
  if (!content) return null;
  if (!toWidth) {
    const fit = fitCanvasCamera(
      overviewBounds(content),
      size,
      OVERVIEW_SCREEN_PADDING,
      insets,
      baseZoom,
      baseZoom,
    );
    if (!fit || readableZoom === undefined || fit.zoom >= readableZoom)
      return fit;
    // 全体を入れると付箋が読めない（スマホ縦）。読める倍率で、付箋の左上から見せる。
    return {
      zoom: readableZoom,
      x:
        (insets?.left ?? 0) + CANVAS_READABLE_MARGIN - content.x * readableZoom,
      y:
        (insets?.top ?? 0) +
        CANVAS_READABLE_MARGIN +
        GROUP_NAME_SPACE -
        content.y * readableZoom,
    };
  }
  const margin = WIDTH_FIT_PADDING * 2;
  const { width, height } = content;
  const freeWidth =
    size.width - (insets?.left ?? 0) - (insets?.right ?? 0) - margin;
  const freeHeight =
    size.height - (insets?.top ?? 0) - (insets?.bottom ?? 0) - margin;
  const zoom = Math.min(freeWidth / width, baseZoom);
  return fitCanvasCamera(
    {
      x: content.x,
      y: content.y,
      width,
      height: Math.min(height, freeHeight / zoom),
    },
    size,
    WIDTH_FIT_PADDING,
    insets,
    baseZoom,
    baseZoom,
  );
}

// 2軸マップの全体表示で、軸の外側に残す余白。周りの操作欄は insets で避ける。
export const IDEA_MAP_FIT_PADDING = 24;
// パン・ズームが止まったとみなすまでの時間。止まったら camera（React の状態）をそろえる。
const CAMERA_SETTLE_DELAY_MS = 150;
// 付箋を見える所へ寄せるときの、画面の端との余白（画面の px）。
const CANVAS_REVEAL_MARGIN = 48;

// 2軸マップはボード上の決まった位置にあるので、画面の大きさに関係なく
// 軸まで含めたマップ全体を、周りの操作欄を除いた範囲へ収める。
function fitIdeaMapCamera(
  viewport: {
    width: number;
    height: number;
  },
  sizeLevel: number,
  insets?: CanvasFitInsets,
): CanvasCamera | null {
  return fitCanvasCamera(
    getIdeaMapWorldLayout(sizeLevel).bounds,
    viewport,
    IDEA_MAP_FIT_PADDING,
    insets,
  );
}

// スマホ縦で読める倍率から見せるときの、付箋・マップ面と画面の端の間（画面の px）。
export const CANVAS_READABLE_MARGIN = 8;

// 読める倍率で付箋の左上から見せるとき、一番上の付箋の上に残す、グループの名前の分の間（画面の px）。
const GROUP_NAME_SPACE = 40;

// 背景のダブルタップ（スマホ縦）。2 回のタップの間の時間と距離、1 回のタップとみなす指のずれ（画面の px）。
const DOUBLE_TAP_INTERVAL_MS = 380;
const DOUBLE_TAP_DISTANCE = 34;
const TAP_SLOP = 8;
// ダブルタップで寄る倍率は、読める倍率のこの倍。寄っている間にもう一度ダブルタップすると全体を表示する。
const DOUBLE_TAP_ZOOM_FACTOR = 1.35;

const NO_NOTES: Note[] = [];

// 避けたい物（右下の地図など）との間に空ける幅（px）。
const CLEAR_OF_GAP = 12;

export function useCanvasCamera({
  onManualPanStart,
  onZoomChange,
  viewportRef,
  notes,
  extraFitAreas = NO_FIT_AREAS,
  initialFitAreas,
  initialFitToWidth = false,
  boardKey,
  temporaryView = false,
  panOnBackground = false,
  selectedNoteIds,
  isViewportEnabled = true,
  fitViewport = false,
  getFitInsets,
  ideaMapSizeLevel = 0,
  ideaMapSizeInitialized = true,
  ideaMapFitKey,
  ideaMapRefitKey,
  readableZoom,
  deferCameraRender = false,
  smoothZoom = false,
}: UseCanvasCameraArgs) {
  const baseZoom = fitViewport ? 1 : DEFAULT_CANVAS_ZOOM;
  const [camera, setCamera] = useState<CanvasCamera>({
    x: 0,
    y: 0,
    zoom: 1,
  });
  const [isPanning, setIsPanning] = useState(false);
  const cameraRef = useRef(camera);
  // 画面に今出しているカメラ。描画を分けるときは camera より先に進む。
  const liveRef = useRef(camera);
  const liveListenersRef = useRef(new Set<() => void>());
  const deferCameraRenderRef = useRef(deferCameraRender);
  deferCameraRenderRef.current = deferCameraRender;
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const baseZoomRef = useRef(1);
  const notesRef = useRef(notes);
  const selectedNoteIdsRef = useRef<readonly string[]>(selectedNoteIds ?? []);
  if (selectedNoteIds) selectedNoteIdsRef.current = selectedNoteIds;
  const setSelectedNoteIds = useCallback((ids: readonly string[]): void => {
    selectedNoteIdsRef.current = ids;
  }, []);
  const getFitInsetsRef = useRef(getFitInsets);
  getFitInsetsRef.current = getFitInsets;
  const panRef = useRef<CanvasPan | null>(null);
  const pinchRef = useRef<CanvasPinch | null>(null);
  const pendingCameraRef = useRef<CanvasCamera | null>(null);
  const frameRef = useRef<ScheduledFrame | null>(null);
  const followTargetRef = useRef<CanvasCamera | null>(null);
  const followFrameRef = useRef<number | null>(null);
  const smoothZoomRef = useRef(smoothZoom);
  smoothZoomRef.current = smoothZoom;
  const smoothCameraRef = useRef<SmoothCamera | null>(null);

  const onManualPanStartRef = useRef(onManualPanStart);
  const onZoomChangeRef = useRef(onZoomChange);

  onManualPanStartRef.current = onManualPanStart;
  onZoomChangeRef.current = onZoomChange;
  const hasDefaultedRef = useRef(false);
  const hasFitRef = useRef(false);
  const boardKeyRef = useRef(boardKey);
  // 前の盤面のカメラのまま、新しい盤面の付箋が見えるかをまだ確かめていない間だけ true。
  const isCarriedOverRef = useRef(false);
  // 入った直後に決めた範囲へ合わせたカメラと、そのときの大きさ。まだ動かしていない間だけ合わせ直す。
  const initialFitRef = useRef<{
    camera: CanvasCamera;
    size: CanvasViewport;
  } | null>(null);
  // 合わせ直すときは、今の幅での範囲と合わせ方を使う（スマホ縦と広い画面で違う）。
  const initialFitTargetRef = useRef({ initialFitAreas, initialFitToWidth });
  initialFitTargetRef.current = { initialFitAreas, initialFitToWidth };
  const hasFitIdeaMapRef = useRef(false);
  // 最後に2軸マップへ合わせたカメラ。今のカメラと同じなら、まだ自分で動かしていない。
  const ideaMapFitCameraRef = useRef<CanvasCamera | null>(null);
  // 最後に2軸マップへ合わせたときの表示領域の大きさ。今の大きさと違えば合わせ直す。
  const ideaMapFitSizeRef = useRef<{ width: number; height: number } | null>(
    null,
  );
  const ideaMapSizeLevelRef = useRef(ideaMapSizeLevel);
  const readableZoomRef = useRef(readableZoom);
  readableZoomRef.current = readableZoom;
  ideaMapSizeLevelRef.current = ideaMapSizeLevel;
  const spacePressedRef = useRef(false);
  const toolRef = useRef<CanvasTool>("select");
  const gestureBlockedRef = useRef(false);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);
  const extraFitAreasRef = useRef(extraFitAreas);
  extraFitAreasRef.current = extraFitAreas;

  // 滑らかな動きを途中でやめる。倍率は伝え直さない（追従やアンマウントのように、呼ぶ側が倍率を決めるとき）。
  const abortSmoothCamera = useCallback((): SmoothCamera | null => {
    const smooth = smoothCameraRef.current;
    if (!smooth) return null;
    smoothCameraRef.current = null;
    if (typeof window !== "undefined")
      window.cancelAnimationFrame(smooth.frame);
    return smooth;
  }, []);

  // 手の操作などで途中でやめる。押した時に伝えた行き先の倍率ではなく、止まった倍率を伝え直す
  // （発表者の追従は伝えた倍率との比率で寄せるため）。
  const stopSmoothCamera = useCallback(() => {
    onZoomChangeRef.current?.(cameraRef.current.zoom);
  }, []);

  const cancelSmoothCamera = useCallback(() => {
    if (abortSmoothCamera()) stopSmoothCamera();
  }, [abortSmoothCamera, stopSmoothCamera]);

  const setCameraImmediately = useCallback(
    (next: CanvasCamera) => {
      cancelSmoothCamera();
      cameraRef.current = next;
      pendingCameraRef.current = null;
      setCamera(next);
    },
    [cancelSmoothCamera],
  );

  const showLiveCamera = useCallback((next: CanvasCamera) => {
    if (liveRef.current === next) return;
    liveRef.current = next;
    for (const listener of liveListenersRef.current) listener();
  }, []);

  // 操作が止まってから、camera（React の状態）を表示中のカメラにそろえる。
  const settleCamera = useCallback(() => {
    if (settleTimerRef.current !== null) {
      globalThis.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    setCamera(cameraRef.current);
  }, []);

  const scheduleSettleCamera = useCallback(() => {
    if (settleTimerRef.current !== null)
      globalThis.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = globalThis.setTimeout(
      settleCamera,
      CAMERA_SETTLE_DELAY_MS,
    );
  }, [settleCamera]);

  const liveCamera = useMemo<LiveCamera>(
    () => ({
      get: () => liveRef.current,
      subscribe: (listener) => {
        liveListenersRef.current.add(listener);
        return () => {
          liveListenersRef.current.delete(listener);
        };
      },
      toDisplayZoom: (zoom) => zoom / baseZoomRef.current,
    }),
    [],
  );

  // React の状態で変えたカメラ（全体表示・追従など）も、表示中のカメラとして知らせる。
  useLayoutEffect(() => {
    showLiveCamera(camera);
  }, [camera, showLiveCamera]);

  useEffect(
    () => () => {
      if (settleTimerRef.current !== null)
        globalThis.clearTimeout(settleTimerRef.current);
    },
    [],
  );

  const scheduleCamera = useCallback(
    (next: CanvasCamera) => {
      // 以降の付箋追加・公開で初期フィットが走り、ユーザーの操作位置を
      // 不意に上書きしないよう、明示的なカメラ操作を記録する。
      hasFitRef.current = true;
      cameraRef.current = next;
      if (deferCameraRenderRef.current) {
        // React を通さないので、次のフレームを待たずにその場で画面へ出す
        // （ブラウザはホイールやポインターの移動を 1 フレームに 1 回へまとめて届ける）。
        pendingCameraRef.current = null;
        showLiveCamera(next);
        scheduleSettleCamera();
        return;
      }
      pendingCameraRef.current = next;
      if (frameRef.current !== null) return;
      const applyPendingCamera = () => {
        frameRef.current = null;
        const pending = pendingCameraRef.current;
        pendingCameraRef.current = null;
        if (pending) setCamera(pending);
      };
      if (typeof window !== "undefined" && window.requestAnimationFrame) {
        frameRef.current = {
          type: "animation",
          id: window.requestAnimationFrame(applyPendingCamera),
        };
      } else {
        frameRef.current = {
          type: "timeout",
          id: globalThis.setTimeout(applyPendingCamera, 0),
        };
      }
    },
    [scheduleSettleCamera, showLiveCamera],
  );

  const cancelFollowAnimation = useCallback(() => {
    followTargetRef.current = null;

    if (followFrameRef.current !== null) {
      if (typeof window !== "undefined") {
        window.cancelAnimationFrame(followFrameRef.current);
      }
      followFrameRef.current = null;
    }
  }, []);

  const cancelScheduledCamera = useCallback(() => {
    const frame = frameRef.current;
    if (frame === null) return;

    if (frame.type === "animation") {
      if (typeof window !== "undefined") {
        window.cancelAnimationFrame(frame.id);
      }
    } else {
      globalThis.clearTimeout(frame.id);
    }

    frameRef.current = null;
    pendingCameraRef.current = null;
  }, []);

  // 滑らかに寄せる途中のカメラを画面へ出す。描画を分けるときは React を通さず表示中のカメラだけを進め、
  // 止まってから camera をそろえる（パン・ホイールと同じ道）。
  const showSmoothCamera = useCallback(
    (next: CanvasCamera) => {
      hasFitRef.current = true;
      cameraRef.current = next;
      pendingCameraRef.current = null;
      if (deferCameraRenderRef.current) {
        showLiveCamera(next);
        scheduleSettleCamera();
        return;
      }
      setCamera(next);
    },
    [scheduleSettleCamera, showLiveCamera],
  );

  // ボタン・キーの拡大縮小。動きの途中でもう一度押されたら、止めずに目標だけを差し替える。
  // 「視差効果を減らす」設定や、滑らかにしない画面では、これまでどおりすぐに変える。
  const moveCameraSmoothly = useCallback(
    (goal: CanvasCameraGoal) => {
      cancelFollowAnimation();
      const canAnimate =
        smoothZoomRef.current &&
        typeof window !== "undefined" &&
        typeof window.requestAnimationFrame === "function" &&
        !prefersReducedMotion();
      if (!canAnimate) {
        cancelSmoothCamera();
        scheduleCamera(
          "camera" in goal
            ? goal.camera
            : zoomAtScreenPoint(
                cameraRef.current,
                goal.zoom,
                goal.anchor,
                baseZoom,
              ),
        );
        return;
      }
      const running = smoothCameraRef.current;
      if (running) {
        running.goal = goal;
        return;
      }
      cancelScheduledCamera();
      const tick = (now: number) => {
        const smooth = smoothCameraRef.current;
        if (!smooth) return;
        if (panRef.current || gestureBlockedRef.current) {
          smoothCameraRef.current = null;
          stopSmoothCamera();
          return;
        }
        const elapsed =
          smooth.lastTime === null
            ? SMOOTH_ZOOM_FIRST_FRAME_MS
            : Math.min(
                SMOOTH_ZOOM_MAX_FRAME_MS,
                Math.max(0, now - smooth.lastTime),
              );
        smooth.lastTime = now;
        const { camera: next, done } = stepCameraToward(
          cameraRef.current,
          smooth.goal,
          1 - Math.exp(-elapsed / SMOOTH_ZOOM_TIME_CONSTANT_MS),
          baseZoom,
        );
        showSmoothCamera(next);
        if (done) {
          smoothCameraRef.current = null;
          return;
        }
        smooth.frame = window.requestAnimationFrame(tick);
      };
      smoothCameraRef.current = {
        goal,
        lastTime: null,
        frame: window.requestAnimationFrame(tick),
      };
    },
    [
      baseZoom,
      cancelFollowAnimation,
      cancelScheduledCamera,
      cancelSmoothCamera,
      scheduleCamera,
      showSmoothCamera,
      stopSmoothCamera,
    ],
  );

  // 滑らかに寄せている途中なら、その行き先の倍率。続けて＋を押したときはここから掛ける。
  const targetZoom = useCallback((): number => {
    const goal = smoothCameraRef.current?.goal;
    if (!goal) return cameraRef.current.zoom;
    return "camera" in goal ? goal.camera.zoom : goal.zoom;
  }, []);

  // 外すときは動きを止めるだけにし、親へ倍率を伝え直さない。
  useEffect(
    () => () => {
      abortSmoothCamera();
    },
    [abortSmoothCamera],
  );

  const followWorldCenter = useCallback(
    (center: CanvasPoint, requestedZoom: number) => {
      const element = viewportRef.current;
      if (!element || panRef.current) return;
      // 追従は伝えられた倍率へ寄せるので、途中の倍率を追従へ伝え直さない。
      abortSmoothCamera();

      const size = viewportSize(element);
      if (!size) return;

      const insets = getFitInsetsRef.current?.(element);
      const centerScreen = {
        x: ((insets?.left ?? 0) + size.width - (insets?.right ?? 0)) / 2,
        y: ((insets?.top ?? 0) + size.height - (insets?.bottom ?? 0)) / 2,
      };

      const zoom = clampCanvasZoom(requestedZoom, baseZoom);

      // 追従先も明示的なカメラ位置として扱う。最初の付箋が届いたときの
      // 初期フィットで、発表者の視点から外れないようにする。
      hasFitRef.current = true;
      hasDefaultedRef.current = true;

      followTargetRef.current = {
        x: centerScreen.x - center.x * zoom,
        y: centerScreen.y - center.y * zoom,
        zoom,
      };

      if (
        typeof window === "undefined" ||
        typeof window.requestAnimationFrame !== "function"
      ) {
        cameraRef.current = followTargetRef.current;
        setCamera(followTargetRef.current);
        followTargetRef.current = null;
        return;
      }

      // 追従アニメーションの開始時だけ、予約済みのカメラ更新を止める。
      if (followFrameRef.current !== null) return;
      cancelScheduledCamera();

      const animate = () => {
        followFrameRef.current = null;

        const target = followTargetRef.current;
        if (!target || panRef.current) return;

        const current = cameraRef.current;
        const dx = target.x - current.x;
        const dy = target.y - current.y;
        const dz = target.zoom - current.zoom;

        if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) < 0.3) {
          cameraRef.current = target;
          pendingCameraRef.current = null;
          setCamera(target);
          followTargetRef.current = null;
          return;
        }

        const next: CanvasCamera = {
          x: current.x + dx * 0.22,
          y: current.y + dy * 0.22,
          zoom: current.zoom + dz * 0.22,
        };

        cameraRef.current = next;
        pendingCameraRef.current = null;
        setCamera(next);

        followFrameRef.current = window.requestAnimationFrame(animate);
      };

      followFrameRef.current = window.requestAnimationFrame(animate);
    },
    [baseZoom, cancelScheduledCamera, viewportRef, abortSmoothCamera],
  );

  const getViewportPoint = useCallback(
    (clientX: number, clientY: number): CanvasPoint | null => {
      const element = viewportRef.current;
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    },
    [viewportRef],
  );

  const worldPointFromClient = useCallback(
    (clientX: number, clientY: number): CanvasPoint | null => {
      const point = getViewportPoint(clientX, clientY);
      return point ? screenToWorld(point, cameraRef.current) : null;
    },
    [getViewportPoint],
  );

  const fitToNotes = useCallback(
    (insets?: CanvasFitInsets, options: { smooth?: boolean } = {}): boolean => {
      const element = viewportRef.current;
      if (!element || gestureBlockedRef.current || panRef.current) return false;
      const size = viewportSize(element);
      if (!size) return false;
      const safeInsets = insets ?? getFitInsetsRef.current?.(element);
      const content = fitViewport
        ? null
        : notesBounds(notesRef.current, extraFitAreasRef.current, 0);
      const next = fitViewport
        ? fitIdeaMapCamera(size, ideaMapSizeLevelRef.current, safeInsets)
        : content
          ? fitCanvasCamera(
              overviewBounds(content),
              size,
              OVERVIEW_SCREEN_PADDING,
              safeInsets,
              baseZoom,
              baseZoom,
            )
          : getDefaultCanvasCamera(size);
      if (!next) return false;
      hasFitRef.current = true;
      if (fitViewport) {
        ideaMapFitCameraRef.current = next;
        ideaMapFitSizeRef.current = size;
      }
      if (options.smooth) moveCameraSmoothly({ camera: next });
      else setCameraImmediately(next);
      onZoomChangeRef.current?.(next.zoom);
      return true;
    },
    [
      baseZoom,
      fitViewport,
      moveCameraSmoothly,
      setCameraImmediately,
      viewportRef,
    ],
  );

  const fitToSelection = useCallback((): boolean => {
    const element = viewportRef.current;
    if (!element || fitViewport || gestureBlockedRef.current || panRef.current)
      return false;
    const size = viewportSize(element);
    const bounds = notesBounds(
      notesRef.current.filter((note) =>
        selectedNoteIdsRef.current.includes(note.id),
      ),
    );
    if (!size || !bounds) return false;
    const next = fitCanvasCamera(
      bounds,
      size,
      undefined,
      getFitInsetsRef.current?.(element),
      baseZoom * 2,
      baseZoom,
    );
    if (!next) return false;
    hasFitRef.current = true;
    setCameraImmediately(next);
    onZoomChangeRef.current?.(next.zoom);
    return true;
  }, [baseZoom, fitViewport, setCameraImmediately, viewportRef]);

  // 範囲（書いている付箋・キーで選んだ付箋）が見えなければ、倍率を変えずに見える所まで寄せる。
  // surroundings（決めた付箋のグループの名前）を渡したときだけ、一緒に入る所まで引くことがある。
  const revealBounds = useCallback(
    (
      bounds: CanvasBounds,
      margin = CANVAS_REVEAL_MARGIN,
      surroundings?: CanvasBounds,
    ): void => {
      const element = viewportRef.current;
      if (!element || panRef.current || gestureBlockedRef.current) return;
      const size = viewportSize(element);
      if (!size) return;
      const next = cameraRevealingBounds(
        bounds,
        cameraRef.current,
        size,
        getFitInsetsRef.current?.(element),
        margin,
        surroundings,
      );
      if (!next) return;
      hasFitRef.current = true;
      const zoomChanged = next.zoom !== cameraRef.current.zoom;
      moveCameraSmoothly({ camera: next });
      if (zoomChanged) onZoomChangeRef.current?.(next.zoom);
    },
    [moveCameraSmoothly, viewportRef],
  );

  // 地図で指した点を、今の倍率のまま画面の真ん中にする。引きずる間は毎回呼ばれるので、
  // パンと同じく React を通さずに画面へ出す（止まってから camera をそろえる）。
  const centerOn = useCallback(
    (center: CanvasPoint): void => {
      const element = viewportRef.current;
      if (!element || panRef.current || gestureBlockedRef.current) return;
      const size = viewportSize(element);
      if (!size) return;
      abortSmoothCamera();
      const zoom = cameraRef.current.zoom;
      scheduleCamera({
        x: size.width / 2 - center.x * zoom,
        y: size.height / 2 - center.y * zoom,
        zoom,
      });
    },
    [abortSmoothCamera, scheduleCamera, viewportRef],
  );

  // 範囲（地図で選んだ区画・探した付箋）が丸ごと見えるように合わせる。拡大は表示の 100% までにする。
  // 動かす先のカメラを返す（動かせなければ null）。
  const fitBounds = useCallback(
    (
      bounds: CanvasBounds,
      // clearOf は、盤面の箱の中で範囲を隠したくない物（右下の地図など）。
      options: { smooth?: boolean; clearOf?: CanvasBounds } = {},
    ): CanvasCamera | null => {
      const element = viewportRef.current;
      if (!element || panRef.current || gestureBlockedRef.current) return null;
      const size = viewportSize(element);
      if (!size) return null;
      const insets = getFitInsetsRef.current?.(element);
      const fit = (fitInsets: CanvasFitInsets | undefined) =>
        fitCanvasCamera(bounds, size, 0, fitInsets, baseZoom, baseZoom);
      let next = fit(insets);
      const { clearOf } = options;
      // 狭い画面では右の余白を半分までしか数えないので、地図の下に隠れることがある。そのときは地図の上に収める。
      if (
        next &&
        clearOf &&
        next.x + (bounds.x + bounds.width) * next.zoom > clearOf.x &&
        next.x + bounds.x * next.zoom < clearOf.x + clearOf.width &&
        next.y + (bounds.y + bounds.height) * next.zoom > clearOf.y
      )
        next =
          fit({
            left: insets?.left ?? 0,
            right: insets?.right ?? 0,
            top: insets?.top ?? 0,
            bottom: size.height - clearOf.y + CLEAR_OF_GAP,
          }) ?? next;
      if (!next) return null;
      hasFitRef.current = true;
      if (options.smooth) moveCameraSmoothly({ camera: next });
      else setCameraImmediately(next);
      onZoomChangeRef.current?.(next.zoom);
      return next;
    },
    [baseZoom, moveCameraSmoothly, setCameraImmediately, viewportRef],
  );

  // 控えておいた位置と倍率へ滑らかに戻す。動かせなければ false。
  const moveTo = useCallback(
    (next: CanvasCamera): boolean => {
      if (!viewportRef.current || panRef.current || gestureBlockedRef.current)
        return false;
      hasFitRef.current = true;
      moveCameraSmoothly({ camera: next });
      onZoomChangeRef.current?.(next.zoom);
      return true;
    },
    [moveCameraSmoothly, viewportRef],
  );

  const zoomTo = useCallback(
    (
      requestedZoom: number,
      point?: CanvasPoint,
      options: { smooth?: boolean } = {},
    ) => {
      const element = viewportRef.current;
      if (
        !element ||
        !Number.isFinite(requestedZoom) ||
        gestureBlockedRef.current ||
        panRef.current
      )
        return;
      const size = viewportSize(element);
      const insets = getFitInsetsRef.current?.(element);
      const anchor = point ?? {
        x:
          ((insets?.left ?? 0) + (size?.width ?? 0) - (insets?.right ?? 0)) / 2,
        y:
          ((insets?.top ?? 0) + (size?.height ?? 0) - (insets?.bottom ?? 0)) /
          2,
      };
      if (options.smooth) {
        const zoom = clampCanvasZoom(requestedZoom, baseZoom);
        moveCameraSmoothly({ zoom, anchor });
        onZoomChangeRef.current?.(zoom);
        return;
      }
      const next = zoomAtScreenPoint(
        cameraRef.current,
        requestedZoom,
        anchor,
        baseZoom,
      );
      cancelFollowAnimation();
      cancelSmoothCamera();
      scheduleCamera(next);
      onZoomChangeRef.current?.(next.zoom);
    },
    [
      baseZoom,
      cancelFollowAnimation,
      cancelSmoothCamera,
      moveCameraSmoothly,
      scheduleCamera,
      viewportRef,
    ],
  );

  const endPan = useCallback(() => {
    const pan = panRef.current;
    if (!pan) return;
    const pinch = pinchRef.current;
    panRef.current = null;
    pinchRef.current = null;
    setIsPanning(false);
    if (deferCameraRenderRef.current) settleCamera();
    const viewport = viewportRef.current;
    for (const pointerId of pinch
      ? [pan.pointerId, pinch.secondPointerId]
      : [pan.pointerId]) {
      if (viewport?.hasPointerCapture?.(pointerId)) {
        viewport.releasePointerCapture(pointerId);
      }
    }
  }, [settleCamera, viewportRef]);

  const savedViewRef = useRef<{
    camera: CanvasCamera;
    hasFit: boolean;
    hasDefaulted: boolean;
    hasFitIdeaMap: boolean;
    wasIdeaMapFit: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    if (boardKey === undefined || boardKeyRef.current === boardKey) return;
    const isFirstBoard = boardKeyRef.current === undefined;
    boardKeyRef.current = boardKey;
    if (isFirstBoard) return;
    isCarriedOverRef.current = true;
    hasFitRef.current = false;
    initialFitRef.current = null;
    // 書き足しの途中で盤面が変わったら、戻したカメラも前の盤面のものとして扱う。
    if (savedViewRef.current) savedViewRef.current.hasFit = false;
  }, [boardKey]);
  useLayoutEffect(() => {
    if (temporaryView) {
      if (!savedViewRef.current)
        savedViewRef.current = {
          camera: { ...cameraRef.current },
          hasFit: hasFitRef.current,
          hasDefaulted: hasDefaultedRef.current,
          hasFitIdeaMap: hasFitIdeaMapRef.current,
          wasIdeaMapFit: ideaMapFitCameraRef.current === cameraRef.current,
        };
      return;
    }
    const saved = savedViewRef.current;
    if (!saved) return;
    savedViewRef.current = null;
    // 一時閲覧中に始めたパンが復元後のカメラを上書きしないよう先に終える。
    endPan();
    cancelScheduledCamera();
    cancelFollowAnimation();
    hasFitRef.current = saved.hasFit;
    hasDefaultedRef.current = saved.hasDefaulted;
    hasFitIdeaMapRef.current = saved.hasFitIdeaMap;
    setCameraImmediately(saved.camera);
    // 全体表示のまま書き足しへ入ったなら、戻した後も「まだ動かしていない」として扱う。
    if (saved.wasIdeaMapFit) ideaMapFitCameraRef.current = cameraRef.current;
  }, [
    temporaryView,
    endPan,
    cancelScheduledCamera,
    cancelFollowAnimation,
    setCameraImmediately,
  ]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement;
      const pan = panRef.current;
      if (
        pan &&
        !pinchRef.current &&
        event.pointerType === "touch" &&
        pan.pointerType === "touch" &&
        pan.pointerId !== event.pointerId
      ) {
        // 2本目の指は付箋の上でも掴みへ届けず、拡大縮小に使う。
        // 1本目の指の押下で盤面の操作は止まっている（gestureBlocked）が、その押下はこのパン自身なので見ない。
        event.preventDefault();
        event.stopPropagation();
        const first = getViewportPoint(pan.lastClientX, pan.lastClientY);
        const second = getViewportPoint(event.clientX, event.clientY);
        if (!first || !second) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        pinchRef.current = {
          secondPointerId: event.pointerId,
          points: new Map([
            [pan.pointerId, first],
            [event.pointerId, second],
          ]),
          startDistance: Math.hypot(second.x - first.x, second.y - first.y),
          startMid: {
            x: (first.x + second.x) / 2,
            y: (first.y + second.y) / 2,
          },
          startCamera: cameraRef.current,
        };
        return;
      }
      if (panRef.current && panRef.current.pointerId !== event.pointerId) {
        // パン中のほかの押下（ペンでのパン中の指、拡大縮小中の3本目の指）は、付箋の掴みへ届けない。
        event.stopPropagation();
        return;
      }
      if (!panRef.current) suppressClickRef.current = false;
      if (
        panRef.current ||
        gestureBlockedRef.current ||
        isEditableTarget(target) ||
        target.closest("[data-board-native-control]")
      )
        return;
      if (target.closest("[data-testid='note-card']")) {
        // 最初の個人付箋をボードへ出す操作中に初期フィットが重なると、
        // ドロップ位置が飛んで見えるため、この時点で初期フィットを終える。
        hasFitRef.current = true;
      }
      const isBackground =
        event.target === event.currentTarget ||
        target.dataset.canvasBackground === "true";
      if (isBackground && (event.button === 0 || event.button === 1))
        hasFitRef.current = true;
      const shouldPan =
        event.button === 1 ||
        (event.button === 0 &&
          (spacePressedRef.current ||
            (toolRef.current === "hand" &&
              (!panOnBackground || isBackground)) ||
            (isBackground &&
              (panOnBackground ||
                event.pointerType === "touch" ||
                event.pointerType === "pen"))));
      if (!shouldPan) return;
      cancelFollowAnimation();
      cancelSmoothCamera();
      onManualPanStartRef.current?.();
      event.preventDefault();
      // captureフェーズで付箋への伝播を止め、パンと付箋ドラッグの同時開始を防ぐ。
      event.stopPropagation();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      panRef.current = {
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        startClientX: event.clientX,
        startClientY: event.clientY,
        lastClientX: event.clientX,
        lastClientY: event.clientY,
        startCamera: cameraRef.current,
      };
      suppressClickRef.current = true;
      setIsPanning(true);
    },
    [
      cancelFollowAnimation,
      getViewportPoint,
      panOnBackground,
      cancelSmoothCamera,
    ],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const pan = panRef.current;
      const pinch = pinchRef.current;
      if (pan && pinch?.points.has(event.pointerId)) {
        if (event.buttons === 0) {
          endPan();
          return;
        }
        const point = getViewportPoint(event.clientX, event.clientY);
        if (!point) return;
        pinch.points.set(event.pointerId, point);
        const first = pinch.points.get(pan.pointerId);
        const second = pinch.points.get(pinch.secondPointerId);
        if (!first || !second || pinch.startDistance <= 0) return;
        const zoom = clampCanvasZoom(
          pinch.startCamera.zoom *
            (Math.hypot(second.x - first.x, second.y - first.y) /
              pinch.startDistance) **
              TOUCH_PINCH_ZOOM_EXPONENT,
          baseZoom,
        );
        // 指を開き始めた中点の下にあった位置を、今の中点の下に保つ。
        const world = screenToWorld(pinch.startMid, pinch.startCamera);
        const mid = {
          x: (first.x + second.x) / 2,
          y: (first.y + second.y) / 2,
        };
        scheduleCamera({
          x: mid.x - world.x * zoom,
          y: mid.y - world.y * zoom,
          zoom,
        });
        onZoomChangeRef.current?.(zoom);
        return;
      }
      if (!pan || pan.pointerId !== event.pointerId) return;
      if (event.buttons === 0) {
        endPan();
        return;
      }
      pan.lastClientX = event.clientX;
      pan.lastClientY = event.clientY;
      scheduleCamera({
        x: pan.startCamera.x + event.clientX - pan.startClientX,
        y: pan.startCamera.y + event.clientY - pan.startClientY,
        zoom: pan.startCamera.zoom,
      });
    },
    [baseZoom, endPan, getViewportPoint, scheduleCamera],
  );

  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(
    null,
  );
  const handlePointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const pan = panRef.current;
      // 拡大縮小中はどちらの指を離しても終える。残った指でパンを続けると視野が跳ぶ。
      if (
        !pan ||
        (pan.pointerId !== event.pointerId &&
          pinchRef.current?.secondPointerId !== event.pointerId)
      )
        return;
      const readable = readableZoomRef.current;
      const tapped =
        readable !== undefined &&
        !pinchRef.current &&
        pan.pointerType === "touch" &&
        Math.hypot(
          pan.lastClientX - pan.startClientX,
          pan.lastClientY - pan.startClientY,
        ) < TAP_SLOP;
      endPan();
      if (!tapped) {
        lastTapRef.current = null;
        return;
      }
      // 背景（付箋の外）のダブルタップで、そこへ寄る。寄っている間なら全体を表示する（案 B）。
      const now = Date.now();
      const last = lastTapRef.current;
      if (
        !last ||
        now - last.time > DOUBLE_TAP_INTERVAL_MS ||
        Math.hypot(pan.startClientX - last.x, pan.startClientY - last.y) >
          DOUBLE_TAP_DISTANCE
      ) {
        lastTapRef.current = {
          time: now,
          x: pan.startClientX,
          y: pan.startClientY,
        };
        return;
      }
      lastTapRef.current = null;
      const target = readable * DOUBLE_TAP_ZOOM_FACTOR;
      const point = getViewportPoint(last.x, last.y);
      // 指を離した時点では、盤面はまだ操作中として止まっている。止まりが解けてから寄せる。
      const run = (frames: number) => {
        if (gestureBlockedRef.current || panRef.current) {
          if (frames > 0 && typeof window !== "undefined")
            window.requestAnimationFrame(() => run(frames - 1));
          return;
        }
        if (cameraRef.current.zoom < target - 0.02)
          // 1 回目に押した所を動かさずに寄る。
          zoomTo(target, point ?? undefined, { smooth: true });
        else fitToNotes(undefined, { smooth: true });
      };
      run(10);
    },
    [endPan, fitToNotes, getViewportPoint, zoomTo],
  );

  const handleWheel = useCallback(
    (event: WheelEvent) => {
      // 盤面の上で書ける札（data-board-zoom-through）の中でも、ピンチ・Ctrl+ホイールは盤面の拡大にする。
      // 札の中の入力欄・スクロールに任せると、ブラウザがページ全体を拡大してしまう。
      const onCard = (attribute: string) =>
        event.target instanceof Element &&
        event.target.closest(`[${attribute}]`) !== null;
      const zoomThrough =
        (event.ctrlKey || event.metaKey) && onCard("data-board-zoom-through");
      // 中が動かない札（data-board-wheel-through。高さが中身で決まる PRD の札）の上では、ただのホイールも盤面を動かす。
      // 札の中に動かせる所（メニューなど）があれば、下の確かめでそこに任せる。
      const through = zoomThrough || onCard("data-board-wheel-through");
      if (gestureBlockedRef.current || panRef.current) return;
      if (!through && isEditableTarget(event.target)) return;
      if (
        !through &&
        event.target instanceof HTMLElement &&
        event.target.closest("[data-board-native-control]")
      )
        return;
      for (
        let inner =
          !zoomThrough && event.target instanceof HTMLElement
            ? event.target
            : null;
        inner && inner !== viewportRef.current;
        inner = inner.parentElement
      ) {
        const style = getComputedStyle(inner);
        if (
          (/auto|scroll/.test(style.overflowY || style.overflow) &&
            inner.scrollHeight > inner.clientHeight) ||
          (/auto|scroll/.test(style.overflowX || style.overflow) &&
            inner.scrollWidth > inner.clientWidth)
        )
          return;
      }
      event.preventDefault();
      const point = getViewportPoint(event.clientX, event.clientY);
      if (!point) return;
      // ホイール・ピンチは手の動きにそのまま合わせる。ボタンで寄せている途中なら、そこで止める。
      cancelSmoothCamera();
      if (event.ctrlKey || event.metaKey) {
        zoomTo(cameraRef.current.zoom * wheelZoomFactor(event), point);
        return;
      }
      const deltaX =
        event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;

      cancelFollowAnimation();
      onManualPanStartRef.current?.();
      scheduleCamera({
        ...cameraRef.current,
        x: cameraRef.current.x - deltaX,
        y: cameraRef.current.y - (event.shiftKey ? 0 : event.deltaY),
      });
    },
    [
      cancelFollowAnimation,
      cancelSmoothCamera,
      getViewportPoint,
      scheduleCamera,
      zoomTo,
      viewportRef,
    ],
  );

  useEffect(() => {
    if (
      temporaryView ||
      !isViewportEnabled ||
      !fitViewport ||
      !ideaMapSizeInitialized ||
      hasFitIdeaMapRef.current
    ) {
      return;
    }
    const element = viewportRef.current;
    const size = element ? viewportSize(element) : null;
    if (size && element) {
      const next = fitIdeaMapCamera(
        size,
        ideaMapSizeLevelRef.current,
        getFitInsetsRef.current?.(element),
      );
      if (next) {
        ideaMapFitCameraRef.current = next;
        ideaMapFitSizeRef.current = size;
        setCameraImmediately(next);
        hasFitIdeaMapRef.current = true;
      }
    }
  }, [
    temporaryView,
    fitViewport,
    ideaMapSizeInitialized,
    isViewportEnabled,
    setCameraImmediately,
    viewportRef,
  ]);

  // 広さ・周りの案内・ステップが変わったときに全体表示へ合わせ直す。
  // ステップが変わったときは周りの操作欄（マイ付箋の欄・投票の欄など）が入れ替わるので
  // 自分で動かした後でも合わせ直し、広さや案内だけが変わったときは、まだ動かしていない場合に限る。
  const ideaMapRefitRef = useRef({
    sizeLevel: ideaMapSizeLevel,
    fitKey: ideaMapFitKey,
    refitKey: ideaMapRefitKey,
  });
  useEffect(() => {
    // 3-1の書き足し中は覚えているステップを変えず、戻ったときに書き足し前と比べる。
    // 同じステップへ戻ったなら、保存から戻したカメラを全体表示で上書きしない。
    if (temporaryView) return;
    const previous = ideaMapRefitRef.current;
    if (
      previous.sizeLevel === ideaMapSizeLevel &&
      previous.fitKey === ideaMapFitKey &&
      previous.refitKey === ideaMapRefitKey
    )
      return;
    ideaMapRefitRef.current = {
      sizeLevel: ideaMapSizeLevel,
      fitKey: ideaMapFitKey,
      refitKey: ideaMapRefitKey,
    };
    if (
      !isViewportEnabled ||
      !fitViewport ||
      !hasFitIdeaMapRef.current ||
      typeof window === "undefined"
    )
      return;
    if (previous.fitKey !== ideaMapFitKey)
      ideaMapFitCameraRef.current = cameraRef.current;
    if (ideaMapFitCameraRef.current !== cameraRef.current) return;
    // 描画と周りの操作欄の配置が終わった次の描画で測る。
    const frame = window.requestAnimationFrame(() => {
      if (ideaMapFitCameraRef.current !== cameraRef.current) return;
      const element = viewportRef.current;
      const size = element ? viewportSize(element) : null;
      if (!element || !size || panRef.current || gestureBlockedRef.current)
        return;
      const next = fitIdeaMapCamera(
        size,
        ideaMapSizeLevel,
        getFitInsetsRef.current?.(element),
      );
      if (!next) return;
      ideaMapFitCameraRef.current = next;
      ideaMapFitSizeRef.current = size;
      setCameraImmediately(next);
      onZoomChangeRef.current?.(next.zoom);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    temporaryView,
    isViewportEnabled,
    fitViewport,
    ideaMapSizeLevel,
    ideaMapFitKey,
    ideaMapRefitKey,
    setCameraImmediately,
    viewportRef,
  ]);

  // 窓を狭める・iPad を回すなどで表示領域の大きさが変わったら、
  // まだ自分で動かしていない場合に限り全体表示へ合わせ直す。
  // 最後に合わせたときの大きさと比べるので、3-1の書き足し中に変わった分も、
  // 戻ったときに合わせ直す。
  useEffect(() => {
    if (
      temporaryView ||
      !isViewportEnabled ||
      !fitViewport ||
      typeof window === "undefined" ||
      typeof ResizeObserver === "undefined"
    )
      return;
    const element = viewportRef.current;
    if (!element) return;
    let frame: number | null = null;
    const refit = () => {
      frame = null;
      if (
        !hasFitIdeaMapRef.current ||
        ideaMapFitCameraRef.current !== cameraRef.current ||
        panRef.current ||
        gestureBlockedRef.current
      )
        return;
      const size = viewportSize(element);
      if (!size) return;
      const next = fitIdeaMapCamera(
        size,
        ideaMapSizeLevelRef.current,
        getFitInsetsRef.current?.(element),
      );
      if (!next) return;
      ideaMapFitCameraRef.current = next;
      ideaMapFitSizeRef.current = size;
      setCameraImmediately(next);
      onZoomChangeRef.current?.(next.zoom);
    };
    const scheduleRefit = () => {
      const size = viewportSize(element);
      const fitSize = ideaMapFitSizeRef.current;
      if (
        !size ||
        !fitSize ||
        (fitSize.width === size.width && fitSize.height === size.height)
      )
        return;
      // 周りの操作欄の配置が新しい大きさへ落ち着いた次の描画で測る。
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(refit);
    };
    const observer = new ResizeObserver(scheduleRefit);
    observer.observe(element);
    scheduleRefit();
    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [
    temporaryView,
    isViewportEnabled,
    fitViewport,
    setCameraImmediately,
    viewportRef,
  ]);

  useEffect(() => {
    if (!isViewportEnabled) return;
    const element = viewportRef.current;
    if (!element) return;
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", handleWheel);
    };
  }, [handleWheel, isViewportEnabled, viewportRef]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // 選んだ付箋の待っている欄では、日本語入力がオンでも Space は一時パンにする
      // （変換の印 229 で届く。空白は付箋の側で欄に入れない）。
      const imeSpaceOnNoteKeyTarget =
        !event.isComposing &&
        event.code === "Space" &&
        event.target instanceof HTMLElement &&
        event.target.dataset.noteKeyTarget !== undefined;
      if (
        ((event.isComposing || event.keyCode === 229) &&
          !imeSpaceOnNoteKeyTarget) ||
        isEditableTarget(event.target) ||
        gestureBlockedRef.current
      )
        return;
      const target = event.target;
      const viewport = viewportRef.current;
      const isCanvasTarget =
        target instanceof HTMLElement &&
        viewport?.contains(target) &&
        (target === viewport ||
          target.dataset.canvasBackground === "true" ||
          target.dataset.canvasNoteSurface === "true" ||
          target.dataset.noteKeyTarget !== undefined);
      if (event.defaultPrevented && !(event.code === "Space" && isCanvasTarget))
        return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const isHudTarget =
        target instanceof HTMLElement &&
        target.closest("[data-testid='canvas-zoom-controls']") &&
        (
          viewport?.closest("[data-testid='board-frame']") ??
          viewport?.parentElement
        )?.contains(target);
      // 文字キーで編集できる付箋表面では、本文入力の操作を優先する。
      const isZoomTarget =
        isViewportEnabled &&
        (isHudTarget ||
          (isCanvasTarget &&
            target instanceof HTMLElement &&
            target.dataset.canvasNoteSurface !== "true" &&
            target.dataset.noteKeyTarget === undefined));
      if (isZoomTarget && !panRef.current) {
        const fit =
          event.shiftKey && (event.code === "Digit1" || event.key === "1");
        const selection =
          event.shiftKey && (event.code === "Digit2" || event.key === "2");
        const reset =
          event.shiftKey && (event.code === "Digit0" || event.key === "0");
        if (fit || selection || reset || ["+", "=", "-"].includes(event.key)) {
          if (
            selection &&
            (fitViewport || selectedNoteIdsRef.current.length === 0)
          )
            return;
          event.preventDefault();
          if (fit) fitToNotes(undefined, { smooth: true });
          else if (selection) fitToSelection();
          else if (reset) zoomTo(baseZoom, undefined, { smooth: true });
          else
            zoomTo(
              steppedZoom(
                targetZoom(),
                event.key === "-" ? "out" : "in",
                baseZoom,
              ),
              undefined,
              { smooth: true },
            );
          return;
        }
      }
      if (event.code === "Space" && isCanvasTarget) {
        event.preventDefault();
        spacePressedRef.current = true;
        return;
      }
      // このボードの表示操作にフォーカスした場合だけ読書用のキー操作を受ける。
      // 付箋・投票・メニュー・入力欄のキー操作を横取りしない。
      if (
        !viewport ||
        !(event.target instanceof HTMLElement) ||
        !event.target.closest("[data-testid='canvas-zoom-controls']") ||
        !(
          viewport.closest<HTMLElement>("[data-testid='board-frame']") ??
          viewport.parentElement
        )?.contains(event.target) ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      const size = viewportSize(viewport);
      const step = 80;
      const pageStep = (size?.height ?? step) * 0.8;
      const offsets: Partial<Record<string, CanvasPoint>> = {
        ArrowLeft: { x: step, y: 0 },
        ArrowRight: { x: -step, y: 0 },
        ArrowUp: { x: 0, y: step },
        ArrowDown: { x: 0, y: -step },
        PageUp: { x: 0, y: pageStep },
        PageDown: { x: 0, y: -pageStep },
      };
      const delta = offsets[event.key];
      if (!delta) return;

      event.preventDefault();

      // キーボード操作による手動パンでも発表者の追従を解除し、滑らかな拡大縮小もやめる。
      cancelFollowAnimation();
      cancelSmoothCamera();
      onManualPanStartRef.current?.();

      scheduleCamera({
        ...cameraRef.current,
        x: cameraRef.current.x + delta.x,
        y: cameraRef.current.y + delta.y,
      });
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        spacePressedRef.current = false;
        endPan();
      }
    };
    const handleWindowBlur = () => {
      spacePressedRef.current = false;
      endPan();
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
      if (frameRef.current !== null) {
        const frame = frameRef.current;
        frameRef.current = null;
        if (frame.type === "animation") {
          window.cancelAnimationFrame(frame.id);
        } else {
          globalThis.clearTimeout(frame.id);
        }
      }
    };
  }, [
    baseZoom,
    cancelFollowAnimation,
    endPan,
    fitToNotes,
    fitToSelection,
    fitViewport,
    isViewportEnabled,
    scheduleCamera,
    viewportRef,
    zoomTo,
    targetZoom,
    cancelSmoothCamera,
  ]);

  useEffect(() => {
    if (temporaryView || !isViewportEnabled || fitViewport) return;
    // 最初の位置を決め終えた後は、することが無い。付箋が動くたびに大きさを測り直さない。
    if (
      !isCarriedOverRef.current &&
      hasFitRef.current &&
      (hasDefaultedRef.current ||
        (initialFitAreas ?? extraFitAreas).length > 0 ||
        (!initialFitAreas && notes.length > 0))
    )
      return;
    const element = viewportRef.current;
    if (!element) return;
    const size = viewportSize(element);
    if (!size) return;
    if (isCarriedOverRef.current && (hasFitRef.current || notes.length > 0)) {
      isCarriedOverRef.current = false;
      const insets = getFitInsetsRef.current?.(element);
      // 自分で動かした後か、付箋が 1 枚でも見えていれば、カメラを保つ。
      const next =
        hasFitRef.current ||
        notes.some((note) =>
          isCanvasBoundsVisible(
            {
              x: note.x,
              y: note.y,
              width: NOTE_WIDTH,
              height: getNoteHeight(note.content, note.fontSize),
            },
            cameraRef.current,
            size,
            insets,
          ),
        )
          ? null
          : initialFitCamera(
              notes,
              NO_FIT_AREAS,
              false,
              size,
              insets,
              baseZoom,
              readableZoomRef.current,
            );
      if (next) setCameraImmediately(next);
      hasFitRef.current = true;
      hasDefaultedRef.current = true;
      return;
    }
    // 新しい盤面がまだ空の間は、確かめるのを付箋が届くまで待つ。
    if (
      isCarriedOverRef.current &&
      (hasDefaultedRef.current || initialFitAreas || extraFitAreas.length > 0)
    )
      return;
    if (initialFitAreas === null) return;
    const firstNotes = initialFitAreas ? NO_NOTES : notes;
    const firstAreas = initialFitAreas ?? extraFitAreas;
    if (
      (firstNotes.length > 0 || firstAreas.length > 0) &&
      !hasFitRef.current
    ) {
      const next = initialFitCamera(
        firstNotes,
        firstAreas,
        initialFitToWidth && initialFitAreas !== undefined,
        size,
        getFitInsetsRef.current?.(element),
        baseZoom,
        readableZoomRef.current,
      );
      if (next) {
        setCameraImmediately(next);
        hasFitRef.current = true;
        // 入った直後に決めた範囲（成果）へ合わせたときは、大きさが変わったら合わせ直せるよう覚える。
        initialFitRef.current = initialFitAreas ? { camera: next, size } : null;
      }
    } else if (
      firstNotes.length === 0 &&
      firstAreas.length === 0 &&
      !hasDefaultedRef.current
    ) {
      setCameraImmediately(getDefaultCanvasCamera(size));
      hasDefaultedRef.current = true;
    }
  }, [
    temporaryView,
    baseZoom,
    fitViewport,
    isViewportEnabled,
    notes,
    extraFitAreas,
    initialFitAreas,
    initialFitToWidth,
    setCameraImmediately,
    viewportRef,
  ]);

  // 入った直後に成果へ合わせた後、窓を狭める・端末を回すなどで表示領域の大きさが変わったら、
  // まだ自分で動かしていない場合に限り、その幅での範囲へ合わせ直す。
  useEffect(() => {
    if (
      temporaryView ||
      !isViewportEnabled ||
      fitViewport ||
      typeof window === "undefined" ||
      typeof ResizeObserver === "undefined"
    )
      return;
    const element = viewportRef.current;
    if (!element) return;
    let frame: number | null = null;
    const refit = () => {
      frame = null;
      const fitted = initialFitRef.current;
      if (
        !fitted ||
        fitted.camera !== cameraRef.current ||
        panRef.current ||
        gestureBlockedRef.current
      )
        return;
      const size = viewportSize(element);
      const target = initialFitTargetRef.current;
      if (!size || !target.initialFitAreas) return;
      const next = initialFitCamera(
        NO_NOTES,
        target.initialFitAreas,
        target.initialFitToWidth,
        size,
        getFitInsetsRef.current?.(element),
        baseZoom,
      );
      if (!next) return;
      initialFitRef.current = { camera: next, size };
      setCameraImmediately(next);
    };
    const scheduleRefit = () => {
      const fitted = initialFitRef.current;
      const size = viewportSize(element);
      if (
        !fitted ||
        !size ||
        (fitted.size.width === size.width && fitted.size.height === size.height)
      )
        return;
      // 周りの操作欄の配置が新しい大きさへ落ち着いた次の描画で測る。
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(refit);
    };
    const observer = new ResizeObserver(scheduleRefit);
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [
    temporaryView,
    isViewportEnabled,
    fitViewport,
    baseZoom,
    setCameraImmediately,
    viewportRef,
  ]);

  useEffect(
    () => () => {
      cancelFollowAnimation();
    },
    [cancelFollowAnimation],
  );

  const gridStyle = useMemo(() => getCanvasGridStyle(camera), [camera]);

  baseZoomRef.current = baseZoom;

  return {
    camera,
    liveCamera,
    displayZoom: camera.zoom / baseZoom,
    cameraRef,
    preserveCamera: () => {
      hasFitRef.current = true;
    },
    isPanning,
    gridStyle,
    worldPointFromClient,
    followWorldCenter,
    cancelFollowAnimation,
    fitToNotes,
    fitToSelection,
    revealBounds,
    fitBounds,
    moveTo,
    centerOn,
    setSelectedNoteIds,
    setDisplayZoom: (zoom: number) => zoomTo(zoom * baseZoom),
    zoomTo,
    zoomIn: () =>
      zoomTo(steppedZoom(targetZoom(), "in", baseZoom), undefined, {
        smooth: true,
      }),
    zoomOut: () =>
      zoomTo(steppedZoom(targetZoom(), "out", baseZoom), undefined, {
        smooth: true,
      }),
    resetZoom: () => zoomTo(baseZoom, undefined, { smooth: true }),
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
    handlePointerCancel: handlePointerEnd,
    handleWheel,
    setInteractionTool: (tool: CanvasTool) => {
      toolRef.current = tool;
    },
    setGestureBlocked: (blocked: boolean) => {
      gestureBlockedRef.current = blocked;
    },
    hasPan: () => panRef.current !== null,
    cancelPan: endPan,
    consumePanClick: () => {
      const suppressed = suppressClickRef.current;
      suppressClickRef.current = false;
      return suppressed;
    },
  };
}
