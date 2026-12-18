"use client";

import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BOARD_TEXT_MAX_LENGTH,
  type BoardShape,
  type BoardShapeUpdate,
  type BoardTextSize,
  isBoxShape,
  isLineShape,
  toBoardShapeUpdate,
} from "@/contracts/board-shape";
import type { BoardStrokeColor } from "@/contracts/board-stroke";
import {
  BOARD_TEXT_LINE_HEIGHT,
  BOX_HANDLES,
  type BoxHandle,
  boxHandlePoint,
  moveShape,
  resizeBox,
  shapeBounds,
  textBoxSize,
  textFontSize,
} from "../logic/board-shape-geometry";
import { BoardShapeView } from "./board-shape-view";

/** 打っている途中の文字。id が null なら新しい文字。 */
export type BoardTextEditing = {
  id: string | null;
  x: number;
  y: number;
  size: BoardTextSize;
  color: BoardStrokeColor;
  text: string;
};

export type BoardShapeLayerProps = {
  /** 重なり順（後ろから前へ）に並んだ物。 */
  shapes: readonly BoardShape[];
  selectedIds: ReadonlySet<string>;
  /** 選択の道具の間だけ true。物を押して選ぶ・動かす・大きさを変える。 */
  interactive: boolean;
  /** つながっていない間など、直せないとき。 */
  disabled?: boolean;
  /** 表示中の拡大率。動かした量を板の座標に直し、角のつまみを画面で同じ大きさに描く。 */
  zoom: number;
  editing: BoardTextEditing | null;
  onSelect: (shapeId: string, additive: boolean) => void;
  onClearSelection: () => void;
  onUpdate: (shapes: BoardShapeUpdate[]) => void;
  /** Delete キー。渡さなければ選んでいる物を消す。 */
  onDelete: () => void;
  /** 置いてある文字をダブルクリックした。 */
  onEditText: (shapeId: string) => void;
  /**
   * 打ち終えた（Enter・Esc・外を押した・別の所で打ち始めた）。空なら置かない・消す。
   * false を返したら（つながっていない等）欄を残し、もう一度打ち終えられるようにする。
   */
  onCommitText: (text: string, editing: BoardTextEditing) => boolean | void;
  /** 引きずり始め・終わり。盤面は引きずっている間、操作の列を隠す。 */
  onDraggingChange?: (dragging: boolean) => void;
};

// これより小さく動いたときは、押しただけとみなす（画面の px）。
const DRAG_THRESHOLD = 4;
// 角・端のつまみの半径と、選んだ枠の余白（画面の px）。拡大しても同じ大きさに見せる。
const HANDLE_RADIUS = 6;
const SELECTION_PADDING = 6;
// 選んだ枠・つまみは付箋の上に描く（付箋に隠れた物の角も掴める）。ペンの線よりは下。
const SELECTION_Z_INDEX = 2_147_482_000;

type Drag = {
  pointerId: number;
  ids: readonly string[];
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
  touch: boolean;
};

type Resize = {
  pointerId: number;
  shape: BoardShapeUpdate;
  handle: BoxHandle | "start" | "end";
  startX: number;
  startY: number;
  preview: BoardShapeUpdate;
  touch: boolean;
};

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest("input, textarea, select, [contenteditable='true']") !== null
  );
}

/**
 * フリーボードの図形・線・矢印・文字。板の座標の上に描き、付箋より下に置く（意見が図形に隠れない）。
 * 選択の道具の間は、押して選ぶ・引きずって動かす・角や端で大きさを変える・Delete で消す・文字をダブルクリックで直す。
 * 選んだ物の操作の列（BoardShapeActions）は、盤面が画面の座標に出す。
 */
export function BoardShapeLayer({
  shapes,
  selectedIds,
  interactive,
  disabled = false,
  zoom,
  editing,
  onSelect,
  onClearSelection,
  onUpdate,
  onDelete,
  onEditText,
  onCommitText,
  onDraggingChange,
}: BoardShapeLayerProps) {
  const t = useTranslations("app.freeBoard.shapes");
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [resize, setResize] = useState<Resize | null>(null);
  const resizeRef = useRef<Resize | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom || 1;
  const hasSelection = selectedIds.size > 0;
  // 画面に触れている指。2 本目の指では物を掴まず、盤面の拡大・移動に任せる。
  const touchesRef = useRef(new Set<number>());
  useEffect(() => {
    const touches = touchesRef.current;
    const down = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== "touch") return;
      if (event.isPrimary) touches.clear();
      touches.add(event.pointerId);
    };
    const up = (event: globalThis.PointerEvent) =>
      touches.delete(event.pointerId);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  const selected = shapes.filter((shape) => selectedIds.has(shape.id));

  function setDragState(next: Drag | null): void {
    const wasMoving = dragRef.current?.moved ?? false;
    dragRef.current = next;
    setDrag(next);
    const moving = next?.moved ?? false;
    if (wasMoving !== moving) onDraggingChange?.(moving);
  }
  function setResizeState(next: Resize | null): void {
    const was = resizeRef.current !== null;
    resizeRef.current = next;
    setResize(next);
    if (was !== (next !== null)) onDraggingChange?.(next !== null);
  }

  // 物・つまみ・操作の列・文字の欄の外を押したら、選びを外す。
  const clearOnOutside = useEffectEvent((event: globalThis.PointerEvent) => {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("[data-board-shape], [data-board-shape-ui]")
    )
      return;
    onClearSelection();
  });
  useEffect(() => {
    if (!hasSelection) return;
    const listener = (event: globalThis.PointerEvent) => clearOnOutside(event);
    document.addEventListener("pointerdown", listener, true);
    return () => document.removeEventListener("pointerdown", listener, true);
  }, [hasSelection]);

  // Delete・Backspace で選んだ物を消し、Esc で選びを外す（字を打っている間は欄に任せる）。
  const handleKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (isTyping(event.target) || event.isComposing) return;
    if (
      document.querySelector(
        '[role="dialog"], [role="alertdialog"], dialog[open]',
      )
    )
      return;
    if (event.key === "Delete" || event.key === "Backspace") {
      if (disabled) return;
      event.preventDefault();
      onDelete();
      return;
    }
    if (event.key === "Escape" && !dragRef.current && !resizeRef.current) {
      onClearSelection();
    }
  });
  useEffect(() => {
    if (!hasSelection || !interactive) return;
    const listener = (event: globalThis.KeyboardEvent) => handleKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [hasSelection, interactive]);

  // 引きずり・大きさの変更は窓で追う（盤面の上を外れても続ける）。2 本目の指が触れたら、
  // 引きずりを捨てて盤面の拡大・移動に任せる。Esc でもやめる。
  const onWindowMove = useEffectEvent((event: globalThis.PointerEvent) => {
    const zoomNow = zoomRef.current;
    const current = dragRef.current;
    if (current && current.pointerId === event.pointerId) {
      const screenDx = event.clientX - current.startX;
      const screenDy = event.clientY - current.startY;
      const moved =
        current.moved || Math.hypot(screenDx, screenDy) >= DRAG_THRESHOLD;
      setDragState({
        ...current,
        dx: screenDx / zoomNow,
        dy: screenDy / zoomNow,
        moved,
      });
      return;
    }
    const sizing = resizeRef.current;
    if (sizing && sizing.pointerId === event.pointerId) {
      const dx = (event.clientX - sizing.startX) / zoomNow;
      const dy = (event.clientY - sizing.startY) / zoomNow;
      setResizeState({ ...sizing, preview: resized(sizing, dx, dy) });
    }
  });
  const onWindowUp = useEffectEvent((event: globalThis.PointerEvent) => {
    const current = dragRef.current;
    if (current && current.pointerId === event.pointerId) {
      setDragState(null);
      if (current.moved && !disabled) {
        const moving = new Set(current.ids);
        onUpdate(
          shapes
            .filter((shape) => moving.has(shape.id))
            .map((shape) =>
              moveShape(
                toBoardShapeUpdate(shape),
                Math.round(current.dx),
                Math.round(current.dy),
              ),
            ),
        );
      }
      return;
    }
    const sizing = resizeRef.current;
    if (sizing && sizing.pointerId === event.pointerId) {
      setResizeState(null);
      if (!disabled) onUpdate([roundShape(sizing.preview)]);
    }
  });
  const onWindowDown = useEffectEvent((event: globalThis.PointerEvent) => {
    const active = dragRef.current ?? resizeRef.current;
    if (!active || active.pointerId === event.pointerId) return;
    if (event.pointerType === "touch" && active.touch) cancelGesture();
  });
  const onWindowKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancelGesture();
  });
  const onWindowCancel = useEffectEvent(() => cancelGesture());
  const gesturing = drag !== null || resize !== null;
  useEffect(() => {
    if (!gesturing) return;
    const move = (event: globalThis.PointerEvent) => onWindowMove(event);
    const up = (event: globalThis.PointerEvent) => onWindowUp(event);
    const down = (event: globalThis.PointerEvent) => onWindowDown(event);
    const key = (event: globalThis.KeyboardEvent) => onWindowKey(event);
    const cancel = () => onWindowCancel();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [gesturing]);

  // 動かしている物・大きさを変えている物がほかの人に消されたら、離したときの書き換えは送らずに終える。
  const present = new Set(shapes.map((shape) => shape.id));
  const goneWhileDragging =
    (drag !== null && !drag.ids.some((id) => present.has(id))) ||
    (resize !== null && !present.has(resize.shape.id));
  useEffect(() => {
    if (goneWhileDragging) cancelGesture();
  });

  function cancelGesture(): void {
    if (dragRef.current) setDragState(null);
    if (resizeRef.current) setResizeState(null);
  }

  function startDrag(event: PointerEvent<SVGSVGElement>): void {
    if (!interactive) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (
      event.pointerType === "touch" &&
      [...touchesRef.current].some((id) => id !== event.pointerId)
    )
      return;
    const target =
      event.target instanceof Element
        ? event.target.closest<SVGGElement>("[data-shape-id]")
        : null;
    const shapeId = target?.dataset.shapeId;
    if (!shapeId) return;
    // 付箋の範囲選択・盤面の移動に渡さない。
    event.stopPropagation();
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    const alreadySelected = selectedIds.has(shapeId);
    if (!alreadySelected || additive) onSelect(shapeId, additive);
    if (disabled || additive) return;
    setDragState({
      pointerId: event.pointerId,
      ids: alreadySelected ? [...selectedIds] : [shapeId],
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      moved: false,
      touch: event.pointerType === "touch",
    });
  }

  function startResize(
    event: PointerEvent<SVGElement>,
    shape: BoardShape,
    handle: Resize["handle"],
  ): void {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.stopPropagation();
    if (disabled) return;
    const base = toBoardShapeUpdate(shape);
    setResizeState({
      pointerId: event.pointerId,
      shape: base,
      handle,
      startX: event.clientX,
      startY: event.clientY,
      preview: base,
      touch: event.pointerType === "touch",
    });
  }

  const draggingIds = useMemo(
    () => new Set(drag?.moved ? drag.ids : []),
    [drag],
  );
  const editingId = editing?.id ?? null;
  const previewId = resize?.shape.id ?? null;
  const preview = resize?.preview ?? null;
  const dragDx = drag?.dx ?? 0;
  const dragDy = drag?.dy ?? 0;
  const views = useMemo(
    () =>
      shapes.map((shape) =>
        shape.id === editingId ? null : (
          <BoardShapeView
            key={shape.id}
            shape={shape.id === previewId && preview ? preview : shape}
            interactive={interactive}
            dx={draggingIds.has(shape.id) ? dragDx : 0}
            dy={draggingIds.has(shape.id) ? dragDy : 0}
          />
        ),
      ),
    [
      shapes,
      editingId,
      previewId,
      preview,
      interactive,
      draggingIds,
      dragDx,
      dragDy,
    ],
  );

  const scale = 1 / (zoom || 1);
  const single = selected.length === 1 ? selected[0] : null;
  const showSelection = interactive && selected.length > 0 && !drag?.moved;
  return (
    <>
      <svg
        aria-label={t("layer")}
        role="img"
        data-testid="board-shapes"
        className="pointer-events-none absolute top-0 left-0 overflow-visible select-none"
        width={1}
        height={1}
        onPointerDown={startDrag}
        onDoubleClick={(event) => {
          if (!interactive || disabled) return;
          const target =
            event.target instanceof Element
              ? event.target.closest<SVGGElement>("[data-shape-id]")
              : null;
          if (target?.dataset.shapeKind === "text" && target.dataset.shapeId) {
            event.stopPropagation();
            onEditText(target.dataset.shapeId);
          }
        }}
      >
        {views}
      </svg>
      {showSelection ? (
        <svg
          aria-hidden="true"
          data-board-shape-ui=""
          data-testid="board-shape-selection"
          className="pointer-events-none absolute top-0 left-0 overflow-visible"
          width={1}
          height={1}
          style={{ zIndex: SELECTION_Z_INDEX }}
        >
          {selected.map((shape) => {
            const drawn =
              resize && resize.shape.id === shape.id ? resize.preview : shape;
            const bounds = shapeBounds(drawn);
            const pad = SELECTION_PADDING * scale;
            return (
              <rect
                key={shape.id}
                x={bounds.x - pad}
                y={bounds.y - pad}
                width={bounds.width + pad * 2}
                height={bounds.height + pad * 2}
                rx={4 * scale}
                fill="none"
                stroke="var(--ib-color-state-select)"
                strokeWidth={2 * scale}
              />
            );
          })}
          {single && !disabled
            ? handlesOf(
                resize && resize.shape.id === single.id
                  ? resize.preview
                  : single,
              ).map(({ handle, x, y, cursor }) => (
                <circle
                  key={handle}
                  data-board-shape-ui=""
                  data-handle={handle}
                  cx={x}
                  cy={y}
                  r={HANDLE_RADIUS * scale}
                  fill="var(--ib-color-surface)"
                  stroke="var(--ib-color-state-select)"
                  strokeWidth={2 * scale}
                  pointerEvents="all"
                  className="touch-none"
                  style={{ cursor }}
                  onPointerDown={(event) => startResize(event, single, handle)}
                />
              ))
            : null}
        </svg>
      ) : null}
      {editing ? (
        <BoardTextEditor
          key={editing.id ?? `${editing.x},${editing.y}`}
          editing={editing}
          label={t("editor")}
          onCommit={onCommitText}
        />
      ) : null}
    </>
  );
}

function handlesOf(
  shape: BoardShapeUpdate,
): { handle: Resize["handle"]; x: number; y: number; cursor: string }[] {
  if (isLineShape(shape))
    return [
      { handle: "start", x: shape.x1, y: shape.y1, cursor: "crosshair" },
      { handle: "end", x: shape.x2, y: shape.y2, cursor: "crosshair" },
    ];
  if (!isBoxShape(shape)) return [];
  const bounds = shapeBounds(shape);
  return BOX_HANDLES.map((handle) => ({
    handle,
    ...boxHandlePoint(bounds, handle),
    cursor: handle === "nw" || handle === "se" ? "nwse-resize" : "nesw-resize",
  }));
}

function resized(sizing: Resize, dx: number, dy: number): BoardShapeUpdate {
  const { shape, handle } = sizing;
  if (isLineShape(shape)) {
    if (handle === "start")
      return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy };
    if (handle === "end")
      return { ...shape, x2: shape.x2 + dx, y2: shape.y2 + dy };
    return shape;
  }
  if (!isBoxShape(shape) || handle === "start" || handle === "end")
    return shape;
  return { ...shape, ...resizeBox(shape, handle, dx, dy) };
}

function roundShape(shape: BoardShapeUpdate): BoardShapeUpdate {
  if (isLineShape(shape))
    return {
      ...shape,
      x1: Math.round(shape.x1),
      y1: Math.round(shape.y1),
      x2: Math.round(shape.x2),
      y2: Math.round(shape.y2),
    };
  if (isBoxShape(shape))
    return {
      ...shape,
      x: Math.round(shape.x),
      y: Math.round(shape.y),
      width: Math.max(1, Math.round(shape.width)),
      height: Math.max(1, Math.round(shape.height)),
    };
  return shape;
}

/**
 * 板の上でその場に打つ文字の欄。字の大きさは板の座標のままで、盤面と一緒に拡大縮小する。
 * Enter（変換の確定は除く）・Esc・欄の外を押すと打ち終える。Shift＋Enter で改行する。
 */
function BoardTextEditor({
  editing,
  label,
  onCommit,
}: {
  editing: BoardTextEditing;
  label: string;
  onCommit: (text: string, editing: BoardTextEditing) => boolean | void;
}) {
  const [value, setValue] = useState(editing.text);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  // 打ち終える前に欄が閉じた（別の所で打ち始めた等。iPad では外を押しても blur が起きないことがある）ら、
  // 打っていた文字を置く。何も変えていなければ何もしない。
  useEffect(
    () => () => {
      if (done.current || valueRef.current === editing.text) return;
      done.current = true;
      onCommitRef.current(valueRef.current, editing);
    },
    [editing],
  );
  // 押した操作のうちに欄へ移し、スマホでもその場でキーボードを出す。
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);
  function commit(): void {
    if (done.current) return;
    done.current = true;
    if (onCommit(value, editing) === false) done.current = false;
  }
  const fontSize = textFontSize(editing.size);
  const size = textBoxSize(value || " ", editing.size);
  return (
    <textarea
      ref={ref}
      aria-label={label}
      data-board-shape-ui=""
      data-testid="board-text-editor"
      value={value}
      maxLength={BOARD_TEXT_MAX_LENGTH}
      rows={1}
      wrap="off"
      spellCheck={false}
      className="absolute m-0 resize-none overflow-hidden border-0 bg-transparent p-0 font-normal outline-2 outline-offset-4 outline-[var(--ib-color-state-select)] outline-solid"
      style={{
        left: editing.x,
        top: editing.y,
        zIndex: SELECTION_Z_INDEX,
        fontSize,
        lineHeight: BOARD_TEXT_LINE_HEIGHT,
        color: `var(--ib-color-pen-${editing.color})`,
        width: size.width + fontSize,
        height: size.height,
      }}
      onChange={(event) => setValue(event.target.value)}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
        // 日本語入力の変換を確定する Enter では打ち終えない。
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (
          event.key === "Escape" ||
          (event.key === "Enter" && !event.shiftKey)
        ) {
          event.preventDefault();
          event.stopPropagation();
          commit();
        }
      }}
      onBlur={commit}
    />
  );
}
