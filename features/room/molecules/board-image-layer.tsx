"use client";

import {
  AlignHorizontalSpaceAround,
  Code2,
  Maximize2,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import type { BoardImage } from "@/contracts/board-image";

export type BoardImageLayerProps = {
  images: readonly BoardImage[];
  /** 画像の中身を読む URL（在籍者だけが読める）。 */
  srcOf: (imageId: string) => string;
  /** コードの画面の要約。読み込み中は undefined、読めなければ null。 */
  codeTexts: Readonly<Record<string, string | null | undefined>>;
  selectedIds: ReadonlySet<string>;
  canArrange: boolean;
  disabled?: boolean;
  /** 板の拡大率。引きずった画面の量を板の座標に直す。 */
  getZoom: () => number;
  onSelect: (imageId: string, additive: boolean) => void;
  onMove: (imageId: string, x: number, y: number) => void;
  /** 選んでいる画面を消す。 */
  onDelete: () => void;
  onArrange: () => void;
  onOpen: (imageId: string) => void;
  onClearSelection: () => void;
};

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
 * 名前は出さず、置いた順の「画面 n」だけを出す。選ぶ・引きずって動かす・消す・横に並べる・大きく見る。
 */
export function BoardImageLayer({
  images,
  srcOf,
  codeTexts,
  selectedIds,
  canArrange,
  disabled = false,
  getZoom,
  onSelect,
  onMove,
  onDelete,
  onArrange,
  onOpen,
  onClearSelection,
}: BoardImageLayerProps) {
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
        target.closest("[data-board-image], [data-board-image-actions]")
      )
        return;
      clearRef.current();
    };
    document.addEventListener("pointerdown", listener, true);
    return () => document.removeEventListener("pointerdown", listener, true);
  }, [hasSelection]);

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
    if (done?.moved)
      onMove(
        image.id,
        Math.round(image.x + done.dx),
        Math.round(image.y + done.dy),
      );
    // 何枚か選んだまま 1 枚を押して離したら、その 1 枚だけを選ぶ（引きずったときは選びを保つ）。
    else if (!event.shiftKey && selectedIds.size > 1) onSelect(image.id, false);
  }

  // 消した画面にあったフォーカスを板へ戻し、続けて Ctrl/⌘+Z で戻せるようにする。
  function deleteAndKeepFocus(from: HTMLElement) {
    const board = from.parentElement?.closest<HTMLElement>("[tabindex]");
    onDelete();
    board?.focus({ preventScroll: true });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>, image: BoardImage) {
    if (event.key === "Delete" || event.key === "Backspace") {
      if (disabled) return;
      event.preventDefault();
      if (!selectedIds.has(image.id)) onSelect(image.id, false);
      deleteAndKeepFocus(event.currentTarget);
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

  const selected = images.filter((image) => selectedIds.has(image.id));
  const anchor = selected.reduce<BoardImage | null>(
    (top, image) =>
      !top || image.y < top.y || (image.y === top.y && image.x < top.x)
        ? image
        : top,
    null,
  );

  return (
    <fieldset aria-label={t("layer")} className="contents">
      {images.map((image) => {
        const offset =
          drag?.imageId === image.id && drag.moved
            ? { dx: drag.dx, dy: drag.dy }
            : { dx: 0, dy: 0 };
        const label = t("label", { n: image.seq });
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
              className="pointer-events-none absolute -top-7 left-0 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground"
            >
              {label}
            </span>
            {/* biome-ignore lint/a11y/useSemanticElements: 中に画像と文を持つカードを、選ぶ・動かす操作の面にする。 */}
            <div
              role="button"
              tabIndex={0}
              aria-label={label}
              aria-pressed={isSelected}
              data-board-image=""
              data-image-kind={image.kind}
              className="size-full cursor-grab touch-none overflow-hidden rounded-lg border border-border bg-background shadow-tool outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
              style={isSelected ? { boxShadow: SELECTED_SHADOW } : undefined}
              onPointerDown={(event) => startDrag(event, image)}
              onPointerMove={continueDrag}
              onPointerUp={(event) => endDrag(event, image)}
              onPointerCancel={() => {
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
      {anchor ? (
        <div
          data-board-image-actions=""
          className="absolute flex -translate-x-full items-center gap-1 rounded-xl border border-border bg-background p-1 shadow-tool"
          // 上の見出しや道具に隠れないよう、いちばん上の選んだ画面の右上の内側に出す。
          style={{ left: anchor.x + anchor.width - 8, top: anchor.y + 8 }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {canArrange ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={onArrange}
            >
              <AlignHorizontalSpaceAround aria-hidden="true" />
              {t("arrange")}
            </Button>
          ) : null}
          {selected.length === 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("open")}
              onClick={() => onOpen(anchor.id)}
            >
              <Maximize2 aria-hidden="true" />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("delete")}
            disabled={disabled}
            onClick={(event) => deleteAndKeepFocus(event.currentTarget)}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}
