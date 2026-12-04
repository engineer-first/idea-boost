"use client";

import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type ReactElement,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { IDEA_MAP_SIZE_LEVEL_RANGE } from "@/contracts/board";
import {
  getIdeaMapSizeLevelFromResizePointer,
  getIdeaMapWorldLayout,
  type IdeaMapResizeHandle,
} from "../logic/idea-value-feasibility-map";

// つまみの当たり判定は、拡大・縮小しても画面上でこの大きさを保つ（タッチで 24px 以上）。
const EDGE_HIT_SCREEN_SIZE = 24;
const CORNER_HIT_SCREEN_SIZE = 32;
// 角の L 字の見た目（画面上の px）。マップ面の外側に置き、角の付箋と軸の文字に重ねない。
const CORNER_GRIP_SCREEN_LENGTH = 16;
const CORNER_GRIP_SCREEN_THICKNESS = 4;
const CORNER_GRIP_SCREEN_GAP = 4;
const PREVIEW_LABEL_SCREEN_FONT_SIZE = 14;
const FOCUS_RING_SCREEN_WIDTH = 2;
// PageUp・PageDown で動かす段階の数。
const PAGE_STEP = 4;

const HANDLE_CURSORS: Record<IdeaMapResizeHandle, string> = {
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  nw: "nwse-resize",
  se: "nwse-resize",
};

const EDGE_HANDLES = ["n", "s", "e", "w"] as const;
const CORNER_HANDLES = ["nw", "ne", "sw", "se"] as const;

type Rect = { left: number; top: number; width: number; height: number };

function edgeHitRect(
  handle: (typeof EDGE_HANDLES)[number],
  plane: { width: number; height: number },
  thickness: number,
): Rect {
  switch (handle) {
    case "n":
      return {
        left: 0,
        top: -thickness,
        width: plane.width,
        height: thickness,
      };
    case "s":
      return {
        left: 0,
        top: plane.height,
        width: plane.width,
        height: thickness,
      };
    case "w":
      return {
        left: -thickness,
        top: 0,
        width: thickness,
        height: plane.height,
      };
    case "e":
      return {
        left: plane.width,
        top: 0,
        width: thickness,
        height: plane.height,
      };
  }
}

function cornerHitRect(
  handle: (typeof CORNER_HANDLES)[number],
  plane: { width: number; height: number },
  size: number,
): Rect {
  return {
    left: handle.endsWith("e") ? plane.width : -size,
    top: handle.startsWith("s") ? plane.height : -size,
    width: size,
    height: size,
  };
}

// 角の L 字。マップ面の角から斜め外側の区画に置き、外側の角を指す形にする。
// 縦軸・横軸の文字はマップ面の縦横の範囲の中にあるので、この区画に置けば縮小しても重ならない。
function cornerGripStyle(
  handle: (typeof CORNER_HANDLES)[number],
  zoom: number,
  size: number,
): CSSProperties {
  const length = CORNER_GRIP_SCREEN_LENGTH / zoom;
  const thickness = CORNER_GRIP_SCREEN_THICKNESS / zoom;
  const gap = CORNER_GRIP_SCREEN_GAP / zoom;
  const east = handle.endsWith("e");
  const south = handle.startsWith("s");
  return {
    position: "absolute",
    width: length,
    height: length,
    // 当たり判定の箱の中で、マップ面の角に近い側へ寄せる。
    left: east ? gap : size - gap - length,
    top: south ? gap : size - gap - length,
    borderStyle: "solid",
    borderColor: "currentColor",
    borderTopWidth: south ? 0 : thickness,
    borderBottomWidth: south ? thickness : 0,
    borderLeftWidth: east ? 0 : thickness,
    borderRightWidth: east ? thickness : 0,
    borderRadius: thickness / 2,
  };
}

export type IdeaMapResizeFrameProps = {
  sizeLevel: number;
  cameraZoom: number;
  // 変えられない理由。null なら変えられる。
  disabledReason: string | null;
  // 手のひらツールの間は、目に見えない端の帯でボードの移動を奪わないよう、角のつまみだけにする。
  panTool?: boolean;
  onResize: (sizeLevel: number) => void;
};

/**
 * 2軸マップ面の端と角のつまみ。引いて離すと、全員で共有する広さの段階を送る。
 * ボードの座標（原点＝マップ面の中心）に置き、ボードのカメラで一緒に拡大・移動する。
 */
export function IdeaMapResizeFrame({
  sizeLevel,
  cameraZoom,
  disabledReason,
  panTool = false,
  onResize,
}: IdeaMapResizeFrameProps): ReactElement {
  const t = useTranslations("app.boardMapSize");
  const descriptionId = useId();
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    handle: IdeaMapResizeHandle;
    // 掴んだ位置と、そのときの端（角）の位置。動かした分だけ端を動かす。
    start: { x: number; y: number };
    edge: { x: number; y: number };
    // 押したときの段階。
    startLevel: number;
    // 押したときの段階から変わるまで null。変えていなければ離しても送らず、
    // 押している間にほかの人が変えた広さを、古い段階で上書きしない。
    level: number | null;
  } | null>(null);
  const [previewLevel, setPreviewLevel] = useState<number | null>(null);
  const { min, max } = IDEA_MAP_SIZE_LEVEL_RANGE;
  const level = Math.min(max, Math.max(min, sizeLevel));
  const total = max - min + 1;
  const zoom = Number.isFinite(cameraZoom) && cameraZoom > 0 ? cameraZoom : 1;
  const { plane } = getIdeaMapWorldLayout(level);
  const disabled = disabledReason !== null;
  const edgeThickness = EDGE_HIT_SCREEN_SIZE / zoom;
  const cornerSize = CORNER_HIT_SCREEN_SIZE / zoom;

  // 画面上の位置を、マップ面の中心を原点にしたボード上の位置へ変える。
  const worldFromClient = (
    clientX: number,
    clientY: number,
  ): { x: number; y: number } | null => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || plane.width <= 0) return null;
    // 表示中の倍率は、マップ面の画面上の幅とボード上の幅の比で測る。
    const screenZoom = rect.width / plane.width;
    return {
      x: (clientX - (rect.left + rect.width / 2)) / screenZoom,
      y: (clientY - (rect.top + rect.height / 2)) / screenZoom,
    };
  };

  const finishDrag = useCallback(
    (commit: boolean) => {
      const next = dragRef.current?.level ?? null;
      dragRef.current = null;
      setPreviewLevel(null);
      if (commit && next !== null && next !== level && !disabled)
        onResize(next);
    },
    [disabled, level, onResize],
  );

  // 引いている途中で変えられなくなったら（ほかの人の付箋のドラッグ・切断）、変えずにやめる。
  // 手のひらツールに変わって掴んでいた端の帯が消えたときも、捕捉の終わりが届かないのでここでやめる。
  useEffect(() => {
    const drag = dragRef.current;
    if (!drag) return;
    if (!disabled && !(panTool && drag.handle.length === 1)) return;
    dragRef.current = null;
    setPreviewLevel(null);
  }, [disabled, panTool]);

  // 引いている間の Escape は、フォーカスがボードにあっても受けて取り消す。
  // ボードの Escape（選択の解除など）より先に capture で止める。
  const isResizing = previewLevel !== null;
  useEffect(() => {
    if (!isResizing) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !dragRef.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      finishDrag(false);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [isResizing, finishDrag]);

  const handlePointerDown = (
    handle: IdeaMapResizeHandle,
    event: ReactPointerEvent<HTMLElement>,
  ) => {
    if (disabled || event.button !== 0 || dragRef.current) return;
    const start = worldFromClient(event.clientX, event.clientY);
    if (!start) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      handle,
      start,
      edge: {
        x: handle.includes("e")
          ? plane.width / 2
          : handle.includes("w")
            ? -plane.width / 2
            : 0,
        y: handle.includes("s")
          ? plane.height / 2
          : handle.includes("n")
            ? -plane.height / 2
            : 0,
      },
      startLevel: level,
      level: null,
    };
    setPreviewLevel(level);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = worldFromClient(event.clientX, event.clientY);
    if (!point) return;
    const next = getIdeaMapSizeLevelFromResizePointer(drag.handle, {
      x: drag.edge.x + point.x - drag.start.x,
      y: drag.edge.y + point.y - drag.start.y,
    });
    drag.level = next === drag.startLevel ? null : next;
    setPreviewLevel(drag.level ?? level);
  };

  const handlePointerEnd = (
    event: ReactPointerEvent<HTMLElement>,
    commit: boolean,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    finishDrag(commit);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.currentTarget.getAttribute("role") !== "slider") return;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? level + 1
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? level - 1
          : event.key === "PageUp"
            ? level + PAGE_STEP
            : event.key === "PageDown"
              ? level - PAGE_STEP
              : event.key === "Home"
                ? min
                : event.key === "End"
                  ? max
                  : null;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    const bounded = Math.min(max, Math.max(min, next));
    if (disabled || bounded === level) return;
    onResize(bounded);
  };

  const handleProps = (handle: IdeaMapResizeHandle) => ({
    "data-board-native-control": "true",
    "data-testid": `idea-map-resize-handle-${handle}`,
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) =>
      handlePointerDown(handle, event),
    onPointerMove: handlePointerMove,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) =>
      handlePointerEnd(event, true),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) =>
      handlePointerEnd(event, false),
    onLostPointerCapture: (event: ReactPointerEvent<HTMLElement>) =>
      handlePointerEnd(event, false),
    onKeyDown: handleKeyDown,
  });

  const preview =
    previewLevel !== null
      ? {
          level: previewLevel,
          plane: getIdeaMapWorldLayout(previewLevel).plane,
        }
      : null;

  return (
    <div
      ref={frameRef}
      className="pointer-events-none absolute z-20 select-none"
      data-testid="idea-map-resize-frame"
      style={{
        left: plane.x,
        top: plane.y,
        width: plane.width,
        height: plane.height,
      }}
    >
      <span id={descriptionId} className="sr-only">
        {disabledReason ?? t("resizeDescription")}
      </span>
      {/* 段階のラベルは上の案内（発表中の人など）に隠れないよう、マップの中央に出す。 */}
      {preview ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-lg border-dashed border-primary bg-primary/5"
          data-testid="idea-map-resize-preview"
          style={{
            left: preview.plane.x - plane.x,
            top: preview.plane.y - plane.y,
            width: preview.plane.width,
            height: preview.plane.height,
            borderWidth: 2 / zoom,
          }}
        >
          <span
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-primary font-semibold text-primary-foreground shadow-tool"
            style={{
              fontSize: PREVIEW_LABEL_SCREEN_FONT_SIZE / zoom,
              padding: `${4 / zoom}px ${10 / zoom}px`,
            }}
          >
            {t("resizePreview", { level: preview.level + 1 - min, total })}
          </span>
        </div>
      ) : null}
      {/* 端の帯は目に見えないので、手のひらツールの間と指（粗いポインター）では出さず、
          ボードの移動を奪わない。指では見える角のつまみで変える。 */}
      {disabled || panTool
        ? null
        : EDGE_HANDLES.map((handle) => (
            <div
              key={handle}
              aria-hidden="true"
              className="group pointer-events-auto absolute touch-none pointer-coarse:hidden"
              style={{
                ...edgeHitRect(handle, plane, edgeThickness),
                cursor: HANDLE_CURSORS[handle],
              }}
              {...handleProps(handle)}
            >
              {/* 端に触れたときだけ、つかめる線を出す。 */}
              <span
                className="absolute rounded-full bg-primary opacity-0 transition-opacity group-hover:opacity-60"
                style={
                  handle === "n" || handle === "s"
                    ? {
                        left: 0,
                        right: 0,
                        height: 3 / zoom,
                        [handle === "n" ? "bottom" : "top"]: 0,
                      }
                    : {
                        top: 0,
                        bottom: 0,
                        width: 3 / zoom,
                        [handle === "w" ? "right" : "left"]: 0,
                      }
                }
              />
            </div>
          ))}
      {CORNER_HANDLES.map((handle) => {
        const isSlider = handle === "se";
        return (
          <div
            key={handle}
            className={`pointer-events-auto absolute touch-none rounded-sm outline-none focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-[length:var(--resize-ring-width)] focus-visible:outline-offset-[var(--resize-ring-width)] ${disabled ? "text-muted-foreground/40" : "text-muted-foreground hover:text-primary focus-visible:text-primary"}`}
            style={{
              ...cornerHitRect(handle, plane, cornerSize),
              // フォーカスの枠はボードの倍率で細らないよう、画面上の太さを保つ。
              ["--resize-ring-width" as string]: `${FOCUS_RING_SCREEN_WIDTH / zoom}px`,
              cursor: disabled ? "not-allowed" : HANDLE_CURSORS[handle],
            }}
            {...(isSlider
              ? {
                  role: "slider",
                  tabIndex: 0,
                  "aria-label": t("resizeLabel"),
                  "aria-describedby": descriptionId,
                  "aria-valuemin": 1,
                  "aria-valuemax": total,
                  "aria-valuenow": level + 1 - min,
                  "aria-valuetext": t("resizeValueText", {
                    level: level + 1 - min,
                    total,
                  }),
                  "aria-disabled": disabled || undefined,
                }
              : { "aria-hidden": true })}
            {...handleProps(handle)}
          >
            <span
              aria-hidden="true"
              style={cornerGripStyle(handle, zoom, cornerSize)}
            />
          </div>
        );
      })}
    </div>
  );
}
