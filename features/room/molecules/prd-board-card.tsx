"use client";

import { Bot, GripHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { type PointerEvent, type ReactNode, useRef, useState } from "react";
import {
  PRD_CARD_HEIGHT,
  PRD_CARD_WIDTH,
} from "@/contracts/canvas-continuation";
import type { PrdSectionKey } from "@/contracts/outcome-prd";
import { MemberColorChip } from "@/features/room-members";
import { cn } from "@/lib/utils";
import { PRD_PICK_KEY } from "../logic/board-ask";
import type { PrdPeer } from "../logic/use-prd-doc";
import { graphCardSelectedClass } from "./graph-card-body";
import { type PrdView, PrdViewSwitch } from "./prd-view-switch";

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
  /** 横に並べて・全画面で開く。 */
  onViewChange: (view: PrdView) => void;
  /** スマホ縦は横に並べられない。 */
  sideAvailable?: boolean;
  /** その場で書ける文書。あれば節の一覧の代わりに出す。 */
  children?: ReactNode;
  /** 選んでいるか（続きのキャンバスで、選んだ物から AI に頼む）。 */
  selected?: boolean;
  /** 渡すと見出しで札を選べる。add は Shift・⌘ で足すか、keyboard はキーボードで押したか。 */
  onSelect?: (add: boolean, keyboard: boolean) => void;
  /** いま一緒に書いている人。札で書けない大きさ（節の初めだけ出す形）のときに名札で出す。 */
  peers?: readonly PrdPeer[];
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
 * 続きのキャンバスに置いた PRD の札（ADR 0052）。中身は成果の PRD。
 * 盤面で開いているときは、札の上でその場で読み書きする（children）。横・全画面で開いている間や、
 * 札で書けない大きさのときは、節の名前と書いた文字の初めを出す。上の帯を引きずって動かす。
 */
export function PrdBoardCard({
  x,
  y,
  sections,
  unavailable = false,
  disabled = false,
  getZoom,
  onMove,
  onViewChange,
  sideAvailable = true,
  children,
  selected = false,
  onSelect,
  peers = [],
}: PrdBoardCardProps) {
  const t = useTranslations("app.prdCard");
  const tPrd = useTranslations("app.outcomePrd");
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
      data-board-pick={onSelect ? PRD_PICK_KEY : undefined}
      data-selected={selected ? "true" : undefined}
      // 札の中でも、ピンチ・Ctrl+ホイールは盤面を拡大する（use-canvas-camera）。
      data-board-zoom-through=""
      className={cn(
        "absolute flex flex-col overflow-hidden rounded-lg border border-border bg-background text-foreground",
        selected && graphCardSelectedClass,
      )}
      style={{ left, top, width: PRD_CARD_WIDTH, height: PRD_CARD_HEIGHT }}
      // 札の中を押しても、盤面のパンや付箋の選びに渡さない。
      onPointerDown={(event) => event.stopPropagation()}
      // 盤面のダブルクリック（付箋を作る）に渡さない。その場で書いている間は語を選ぶのに使う。
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {/* 手のひらツールのままでも、見出しのつまみ・開き方のボタンは盤面のパンに取られない。 */}
      <div
        data-board-native-control=""
        className="flex min-h-11 items-center gap-1 border-b border-border px-2"
      >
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
        <h2 className="min-w-0 flex-1 truncate text-base font-bold">
          {onSelect ? (
            <button
              type="button"
              aria-label={t("select")}
              aria-pressed={selected}
              className="min-h-11 rounded-md px-2 text-left focus-visible:outline-2 focus-visible:outline-ring"
              onClick={(event) =>
                onSelect(
                  event.metaKey || event.ctrlKey || event.shiftKey,
                  event.detail === 0,
                )
              }
            >
              {t("title")}
            </button>
          ) : (
            t("title")
          )}
        </h2>
        <PrdViewSwitch
          current="board"
          onChange={onViewChange}
          sideAvailable={sideAvailable}
        />
      </div>
      {children ? (
        // 盤面のホイールは、札の中が縦に動かせる間は札の中を動かす（use-canvas-camera）。
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {children}
        </div>
      ) : (
        // 盤面が小さくて読むだけのときは、押すと書ける開き方へ移る。キーボードでは上の開き方のボタンを使う。
        // Shift・⌘ を押しながらのときは、ほかの物と同じく選びに足す（開かない）。
        // biome-ignore lint/a11y/noStaticElementInteractions: 同じ操作をするボタンが見出しの横にある
        // biome-ignore lint/a11y/useKeyWithClickEvents: 同じ操作をするボタンが見出しの横にある
        <div
          className="min-h-0 flex-1 cursor-pointer space-y-3 overflow-hidden px-4 py-3"
          onClick={(event) => {
            if (
              onSelect &&
              (event.shiftKey || event.metaKey || event.ctrlKey)
            ) {
              onSelect(true, false);
              return;
            }
            onViewChange(sideAvailable ? "side" : "full");
          }}
        >
          {peers.length > 0 ? (
            <ul aria-label={tPrd("peers")} className="flex flex-wrap gap-2">
              {peers.map((peer) => (
                <li
                  key={peer.clientId}
                  className="inline-flex min-h-8 items-center gap-2 rounded-full border border-border px-3 text-sm"
                >
                  {peer.colorId ? (
                    <MemberColorChip color={peer.colorId} />
                  ) : null}
                  {peer.name}
                </li>
              ))}
            </ul>
          ) : null}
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
      )}
    </section>
  );
}
