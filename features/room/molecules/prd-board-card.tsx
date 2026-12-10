"use client";

import { Bot, GripHorizontal, Maximize2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type PointerEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  PRD_CARD_HEIGHT,
  PRD_CARD_WIDTH,
} from "@/contracts/canvas-continuation";
import type { PrdSectionKey } from "@/contracts/outcome-prd";

export type PrdBoardCardSection = {
  key: PrdSectionKey;
  label: string;
  /** 節の今の本文。ほかの人や AI が書くたびに変わる。 */
  body: string;
  /** AI が書いた本文のままか。 */
  byAi: boolean;
};

export type PrdBoardCardProps = {
  x: number;
  y: number;
  /** 節の一覧。文書がそろうまでは null。 */
  sections: readonly PrdBoardCardSection[] | null;
  /** 読み込めなかった。全画面で開くと読み込み直せる。 */
  unavailable?: boolean;
  disabled?: boolean;
  /** 板の拡大率。引きずった量を板の座標に直す。 */
  getZoom: () => number;
  onMove: (x: number, y: number) => void;
  onOpen: () => void;
};

// これより小さく動いたときは、押しただけとみなす（画面の px）。
const DRAG_THRESHOLD = 4;

type Drag = {
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
};

/**
 * 続きのキャンバスに置いた PRD の札（ADR 0052）。中身は成果の PRD で、節の名前と書いた文字の初めを出す。
 * 上の帯を引きずって動かす。書くときは「全画面で開く」で大きく開く。
 */
export function PrdBoardCard({
  x,
  y,
  sections,
  unavailable = false,
  disabled = false,
  getZoom,
  onMove,
  onOpen,
}: PrdBoardCardProps) {
  const t = useTranslations("app.prdCard");
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    // 盤面のパンや付箋の選びに渡さない。
    event.stopPropagation();
    if (disabled) return;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // 指やペンを離した後に届いた押下は、とらえずに進める。
    }
    const next = {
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
    const zoom = getZoom() || 1;
    const next = {
      ...current,
      dx: screenDx / zoom,
      dy: screenDy / zoom,
      moved: current.moved || Math.hypot(screenDx, screenDy) >= DRAG_THRESHOLD,
    };
    dragRef.current = next;
    setDrag(next);
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    const current = dragRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    continueDrag(event);
    const done = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (done?.moved) onMove(Math.round(x + done.dx), Math.round(y + done.dy));
  }

  const left = x + (drag?.moved ? drag.dx : 0);
  const top = y + (drag?.moved ? drag.dy : 0);
  return (
    <section
      aria-label={t("title")}
      data-prd-card=""
      className="absolute flex flex-col overflow-hidden rounded-lg border border-border bg-background text-foreground"
      style={{ left, top, width: PRD_CARD_WIDTH, height: PRD_CARD_HEIGHT }}
      // 札の中を押しても、盤面のパンや付箋の選びに渡さない。
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      <div className="flex min-h-11 items-center gap-1 border-b border-border px-2">
        <button
          type="button"
          aria-label={t("move")}
          disabled={disabled}
          className="flex min-h-11 min-w-11 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground active:cursor-grabbing disabled:cursor-default"
          onPointerDown={startDrag}
          onPointerMove={continueDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <GripHorizontal aria-hidden="true" className="size-4" />
        </button>
        <h2 className="flex-1 truncate text-base font-bold">{t("title")}</h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          onClick={onOpen}
        >
          <Maximize2 aria-hidden="true" />
          {t("open")}
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-hidden px-4 py-3">
        {sections ? (
          sections.map((section) => (
            <div key={section.key} className="min-w-0">
              <p className="flex items-center gap-1 text-sm font-bold">
                {section.label}
                {section.byAi ? (
                  <span className="inline-flex items-center gap-0.5 text-xs font-normal text-muted-foreground">
                    <Bot aria-hidden="true" className="size-3" />
                    {t("byAi")}
                  </span>
                ) : null}
              </p>
              <p
                className={`line-clamp-2 whitespace-pre-line text-sm ${section.body ? "" : "text-muted-foreground"}`}
              >
                {section.body || t("empty")}
              </p>
            </div>
          ))
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {unavailable ? t("unavailable") : t("loading")}
          </p>
        )}
      </div>
    </section>
  );
}
