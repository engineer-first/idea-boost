"use client";

import { Code2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import type { BoardImage } from "@/contracts/board-image";
import { HtmlScreenFrame } from "./html-screen-frame";

export type BoardImageLayerProps = {
  images: readonly BoardImage[];
  /** 画像の中身を読む URL（在籍者だけが読める）。 */
  srcOf: (imageId: string) => string;
  /** コードの画面の要約。読み込み中は undefined、読めなければ null。 */
  codeTexts: Readonly<Record<string, string | null | undefined>>;
  /** 中身が画面の HTML のコードの画面と、描く窓の幅。そのまま描く（ADR 0066）。 */
  htmlWidths?: Readonly<Record<string, number>>;
  selectedIds: ReadonlySet<string>;
  disabled?: boolean;
  /** 板の拡大率。引きずった画面の量を板の座標に直す。 */
  getZoom: () => number;
  onSelect: (imageId: string, additive: boolean) => void;
  onMove: (imageId: string, x: number, y: number) => void;
  /** 画面を消す（Delete キー）。選んでいない画面で押したら、その画面の id を渡す。 */
  onDelete: (imageIds?: readonly string[]) => void;
  onOpen: (imageId: string) => void;
  onClearSelection: () => void;
  /** 引きずり始め・終わり。盤面は引きずっている間、操作の列を隠す。 */
  onDraggingChange?: (dragging: boolean) => void;
  /** 投資を締め切った後の、画面ごとの案の合計（ADR 0049）。発表した人が貼った画面だけ。 */
  investmentTotals?: Readonly<Record<string, number>>;
  /** Shift・⌘・Ctrl を押したまま外を押しても選びを外さない（続きのキャンバスで、ほかの物と一緒に選ぶ）。 */
  keepSelectionOnModifier?: boolean;
};

/** カードの上に出す「画面 n」の札の高さ（板の座標）。操作の列はこの上に出す。 */
export const BOARD_IMAGE_LABEL_SPACE = 28;

// これより小さく動いたときは、押しただけとみなす（画面の px）。
const DRAG_THRESHOLD = 4;
const SELECTED_SHADOW =
  "0 0 0 1px var(--ib-color-surface), 0 0 0 3px var(--ib-color-state-select)";

type Drag = {
  imageId: string;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
};

/**
 * フリーボードに置いた画面（画像・コードの画面）。板の座標の上に描く。
 * 名前は出さず、置いた順の「画面 n」だけを出す。選ぶ・引きずって動かす・消す・大きく見る。
 * 選んだ画面の操作の列（BoardImageActions）は、盤面が画面の座標に出す。
 */
export function BoardImageLayer({
  images,
  srcOf,
  codeTexts,
  htmlWidths,
  selectedIds,
  disabled = false,
  getZoom,
  onSelect,
  onMove,
  onDelete,
  onOpen,
  onClearSelection,
  onDraggingChange,
  investmentTotals,
  keepSelectionOnModifier = false,
}: BoardImageLayerProps) {
  const tInvest = useTranslations("app.freeInvestment");
  const t = useTranslations("app.boardImages");
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const hasSelection = selectedIds.size > 0;
  const clearRef = useRef(onClearSelection);
  clearRef.current = onClearSelection;

  // 画面と操作の外を押したら、選びを外す。
  useEffect(() => {
    if (!hasSelection) return;
    const listener = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "[data-board-image], [data-board-image-actions], [data-board-ask]",
        )
      )
        return;
      if (
        keepSelectionOnModifier &&
        (event.shiftKey || event.metaKey || event.ctrlKey)
      )
        return;
      clearRef.current();
    };
    document.addEventListener("pointerdown", listener, true);
    return () => document.removeEventListener("pointerdown", listener, true);
  }, [hasSelection, keepSelectionOnModifier]);

  // 引きずっている画面がほかの人に消されたら、離したときの知らせが届かないので、ここで終える。
  const draggingChangeRef = useRef(onDraggingChange);
  draggingChangeRef.current = onDraggingChange;
  const draggedGone =
    drag !== null && !images.some((image) => image.id === drag.imageId);
  useEffect(() => {
    if (!draggedGone) return;
    if (dragRef.current?.moved) draggingChangeRef.current?.(false);
    dragRef.current = null;
    setDrag(null);
  }, [draggedGone]);
  // 層ごと外れたとき（フェーズが変わった等）も、引きずりを終える。
  useEffect(
    () => () => {
      if (dragRef.current?.moved) draggingChangeRef.current?.(false);
    },
    [],
  );

  function startDrag(event: PointerEvent<HTMLElement>, image: BoardImage) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.stopPropagation();
    if (!selectedIds.has(image.id) || event.shiftKey)
      onSelect(image.id, event.shiftKey);
    if (disabled) return;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // 指やペンを離した後に届いた押下は、とらえずに進める。
    }
    const next = {
      imageId: image.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      moved: false,
    };
    dragRef.current = next;
    setDrag(next);
  }

  function continueDrag(event: PointerEvent<HTMLElement>) {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const screenDx = event.clientX - current.startX;
    const screenDy = event.clientY - current.startY;
    const moved =
      current.moved || Math.hypot(screenDx, screenDy) >= DRAG_THRESHOLD;
    if (moved && !current.moved) onDraggingChange?.(true);
    const zoom = getZoom() || 1;
    const next = {
      ...current,
      dx: screenDx / zoom,
      dy: screenDy / zoom,
      moved,
    };
    dragRef.current = next;
    setDrag(next);
  }

  function endDrag(event: PointerEvent<HTMLElement>, image: BoardImage) {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    continueDrag(event);
    const done = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (done?.moved) {
      onDraggingChange?.(false);
      onMove(
        image.id,
        Math.round(image.x + done.dx),
        Math.round(image.y + done.dy),
      );
    }
    // 何枚か選んだまま 1 枚を押して離したら、その 1 枚だけを選ぶ（引きずったときは選びを保つ）。
    else if (!event.shiftKey && selectedIds.size > 1) onSelect(image.id, false);
  }

  // 消した画面にあったフォーカスを板へ戻し、続けて Ctrl/⌘+Z で戻せるようにする。
  function deleteAndKeepFocus(from: HTMLElement, imageIds?: string[]) {
    const board = from.parentElement?.closest<HTMLElement>("[tabindex]");
    onDelete(imageIds);
    board?.focus({ preventScroll: true });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>, image: BoardImage) {
    if (event.key === "Delete" || event.key === "Backspace") {
      if (disabled) return;
      event.preventDefault();
      // 選んでいない画面で押したら、前に選んだ画面ではなく押した画面を消す。
      deleteAndKeepFocus(
        event.currentTarget,
        selectedIds.has(image.id) ? undefined : [image.id],
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      onOpen(image.id);
      return;
    }
    if (event.key === " ") {
      event.preventDefault();
      onSelect(image.id, event.shiftKey);
    }
  }

  return (
    <fieldset aria-label={t("layer")} className="contents">
      {images.map((image) => {
        const offset =
          drag?.imageId === image.id && drag.moved
            ? { dx: drag.dx, dy: drag.dy }
            : { dx: 0, dy: 0 };
        const total = investmentTotals?.[image.id];
        const label =
          total === undefined
            ? t("label", { n: image.seq })
            : t("labelWithTotal", { n: image.seq, amount: String(total) });
        const isSelected = selectedIds.has(image.id);
        const text = codeTexts[image.id];
        return (
          <div
            key={image.id}
            className="absolute"
            style={{
              left: image.x + offset.dx,
              top: image.y + offset.dy,
              width: image.width,
              height: image.height,
            }}
          >
            <span
              aria-hidden="true"
              style={{ top: -BOARD_IMAGE_LABEL_SPACE }}
              className="pointer-events-none absolute left-0 flex items-center gap-1"
            >
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {t("label", { n: image.seq })}
              </span>
              {total === undefined ? null : (
                <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary-strong tabular-nums">
                  {tInvest("amount", { amount: String(total) })}
                </span>
              )}
            </span>
            {/* biome-ignore lint/a11y/useSemanticElements: 中に画像と文を持つカードを、選ぶ・動かす操作の面にする。 */}
            <div
              role="button"
              tabIndex={0}
              aria-label={label}
              aria-pressed={isSelected}
              data-board-image=""
              data-board-pick={`image:${image.id}`}
              data-image-kind={image.kind}
              className="size-full cursor-grab touch-none overflow-hidden rounded-lg border border-border bg-background outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
              style={isSelected ? { boxShadow: SELECTED_SHADOW } : undefined}
              onPointerDown={(event) => startDrag(event, image)}
              onPointerMove={continueDrag}
              onPointerUp={(event) => endDrag(event, image)}
              onPointerCancel={() => {
                if (dragRef.current?.moved) onDraggingChange?.(false);
                dragRef.current = null;
                setDrag(null);
              }}
              onDoubleClick={() => onOpen(image.id)}
              onKeyDown={(event) => handleKeyDown(event, image)}
            >
              {image.kind === "image" ? (
                // biome-ignore lint/performance/noImgElement: 在籍者だけが読める画面の中身で、最適化の配信を通さない。
                <img
                  src={srcOf(image.id)}
                  alt={t("imageAlt", { n: image.seq })}
                  draggable={false}
                  className="pointer-events-none size-full object-contain"
                />
              ) : htmlWidths?.[image.id] ? (
                <HtmlScreenFrame
                  src={srcOf(image.id)}
                  width={image.width}
                  height={image.height}
                  viewportWidth={htmlWidths[image.id]}
                  title={t("imageAlt", { n: image.seq })}
                />
              ) : (
                <div className="flex size-full flex-col gap-2 p-3 text-left">
                  <Code2
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <p className="min-h-0 flex-1 overflow-hidden text-sm leading-6 whitespace-pre-wrap text-foreground">
                    {text === undefined
                      ? t("codeLoading")
                      : text === null
                        ? t("codeError")
                        : text}
                  </p>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
