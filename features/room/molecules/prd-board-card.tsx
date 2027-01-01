"use client";

import { Bot } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  PRD_CARD_MAX_WIDTH,
  PRD_CARD_MIN_WIDTH,
  PRD_CARD_WIDTH,
} from "@/contracts/canvas-continuation";
import type { PrdSectionKey } from "@/contracts/outcome-prd";
import { MemberColorChip } from "@/features/room-members";
import { cn } from "@/lib/utils";
import { PRD_PICK_KEY } from "../logic/board-ask";
import {
  clampPrdCardWidth,
  PRD_CARD_CORNERS,
  PRD_CARD_DEFAULT_WIDTH,
  type PrdCardCorner,
  type PrdCardRect,
  prdCardScale,
  resizePrdCard,
} from "../logic/prd-card-size";
import type { PrdView } from "../logic/use-board-prd-card";
import type { PrdPeer } from "../logic/use-prd-doc";
import { DemoSampleMark } from "./demo-sample-mark";
import { graphCardSelectedClass } from "./graph-card-body";
import { PrdViewSwitch } from "./prd-view-switch";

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
  /** 札の幅（板の座標）。中身は決まった幅で組み、この幅まで文字ごと拡大する。無ければ決まった幅。 */
  width?: number;
  /** 盤面の拡大率。角のつまみを、画面の上で同じ大きさに保つ。 */
  zoom?: number;
  /** 節の一覧。文書がそろうまでは null。 */
  sections: readonly PrdBoardCardSection[] | null;
  /** 読み込めなかった。全画面で開くと読み込み直せる。 */
  unavailable?: boolean;
  disabled?: boolean;
  /** 板の拡大率。引きずった量を板の座標に直す。 */
  getZoom: () => number;
  onMove: (x: number, y: number) => void;
  /** 角を引いて離したときの、左上の位置と幅。渡すと角のつまみを出す。 */
  onResize?: (x: number, y: number, width: number) => void;
  /** 中身の高さ（決まった幅で組んだ大きさ）が決まった・変わった。高さは中身が決める。 */
  onHeightChange?: (height: number) => void;
  /** 横に並べて・全画面で開く。 */
  onViewChange: (view: PrdView) => void;
  /** スマホ縦は横に並べられない。 */
  sideAvailable?: boolean;
  /** その場で書ける文書。あれば節の一覧の代わりに出す。 */
  children?: ReactNode;
  /**
   * 文書を読むだけにする（盤面が小さくて文字が読めない・スマホ縦）。書けるときと同じ形のまま触れなくし、
   * 押すと書ける開き方へ移る。盤面を拡大・縮小しても札の高さが変わらない。
   */
  readOnly?: boolean;
  /** 選んでいるか（続きのキャンバスで、選んだ物から AI に頼む）。 */
  selected?: boolean;
  /** 渡すと見出しで札を選べる。add は Shift・⌘ で足すか、keyboard はキーボードで押したか。 */
  onSelect?: (add: boolean, keyboard: boolean) => void;
  /** いま一緒に書いている人。横・全画面で開いていて節の一覧を出している間に、名札で出す。 */
  peers?: readonly PrdPeer[];
  /** 展示のデモの見本の文が残っている。 */
  sample?: boolean;
};

// これより小さく動いたときは、押しただけとみなす（画面の px）。
const DRAG_THRESHOLD = 4;
// 角のつまみ（画面の px）。当たり判定は角の外へ広げ、札の中のボタンに被せない。
const CORNER_HIT_SIZE = 24;
// 札の内側へ入れる量。盤面を小さく見ているときも、上の帯の余白（札の中の 8px）より内へは入れない。
const CORNER_HIT_INSIDE = 8;
const CORNER_DOT_SIZE = 12;
// 矢印キーで変える幅（板の座標）。
const KEY_STEP = 40;

type Drag = {
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
};

type Sizing = {
  pointerId: number;
  corner: PrdCardCorner;
  startX: number;
  startY: number;
  from: PrdCardRect;
  preview: PrdCardRect;
};

/**
 * 続きのキャンバスに置いた PRD の札（ADR 0052）。中身は成果の PRD。
 * 盤面で開いているときは、札の上でその場で読み書きする（children）。札で書けない大きさのときは同じ文書を
 * 読むだけにし、横・全画面で開いている間は節の名前と書いた文を出す。上の帯を引きずって動かし、角を引いて大きさを変える。
 * 札の中は動かさず（スクロールなし）、高さは中身に合わせて伸びる。
 */
export function PrdBoardCard({
  x,
  y,
  width,
  zoom = 1,
  sections,
  unavailable = false,
  disabled = false,
  getZoom,
  onMove,
  onResize,
  onHeightChange,
  onViewChange,
  sideAvailable = true,
  children,
  readOnly = false,
  selected = false,
  onSelect,
  peers = [],
  sample = false,
}: PrdBoardCardProps) {
  const t = useTranslations("app.prdCard");
  const tPrd = useTranslations("app.outcomePrd");
  const cardRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [sizing, setSizing] = useState<Sizing | null>(null);
  const sizingRef = useRef<Sizing | null>(null);
  // 引きずって離した直後の click（見出しの「PRD」を選ぶ）は、動かした続きなので捨てる。
  const draggedRef = useRef(false);
  const currentWidth = width ?? PRD_CARD_DEFAULT_WIDTH;
  // その場で書く文書を出していたときの高さ。横・全画面で開いて節の一覧に変わっても、これより縮めない
  // （開き方を変えるたびに、札の大きさと地図の区画が変わらない）。
  const [sheetHeight, setSheetHeight] = useState<number | null>(null);
  const hasSheet = Boolean(children);

  function setDragState(next: Drag | null) {
    dragRef.current = next;
    setDrag(next);
  }
  function setSizingState(next: Sizing | null) {
    sizingRef.current = next;
    setSizing(next);
  }

  function startDrag(event: PointerEvent<HTMLElement>) {
    // 帯を押し直したら、前の引きずりの続きではない。
    draggedRef.current = false;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    // 開き方のボタンは押すだけにする。
    if (
      event.target instanceof Element &&
      event.target.closest("[data-prd-card-views]")
    )
      return;
    if (disabled || dragRef.current || sizingRef.current) return;
    setDragState({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      moved: false,
    });
  }

  function startSizing(
    event: PointerEvent<HTMLElement>,
    corner: PrdCardCorner,
  ) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    // 盤面のパンや付箋の選びに渡さない。
    event.stopPropagation();
    if (disabled || dragRef.current || sizingRef.current) return;
    event.preventDefault();
    const from = {
      x,
      y,
      width: currentWidth,
      height: (cardRef.current?.offsetHeight ?? 0) * prdCardScale(currentWidth),
    };
    setSizingState({
      pointerId: event.pointerId,
      corner,
      startX: event.clientX,
      startY: event.clientY,
      from,
      preview: from,
    });
  }

  function trackPointer(event: globalThis.PointerEvent) {
    const zoomNow = getZoom() || 1;
    const moving = dragRef.current;
    if (moving && moving.pointerId === event.pointerId) {
      const screenDx = event.clientX - moving.startX;
      const screenDy = event.clientY - moving.startY;
      setDragState({
        ...moving,
        dx: screenDx / zoomNow,
        dy: screenDy / zoomNow,
        moved: moving.moved || Math.hypot(screenDx, screenDy) >= DRAG_THRESHOLD,
      });
      return;
    }
    const resizing = sizingRef.current;
    if (resizing && resizing.pointerId === event.pointerId)
      setSizingState({
        ...resizing,
        preview: resizePrdCard(
          resizing.from,
          resizing.corner,
          (event.clientX - resizing.startX) / zoomNow,
          (event.clientY - resizing.startY) / zoomNow,
        ),
      });
  }
  const onWindowMove = useEffectEvent((event: globalThis.PointerEvent) => {
    // ほかのアプリへ移っている間などに離したことを取りこぼしたら、つかんだままにしない。
    // つかんでいるポインターのときだけ見る（指で引いている間の、押していないマウスの動きではやめない）。
    const held = dragRef.current ?? sizingRef.current;
    if (
      held?.pointerId === event.pointerId &&
      event.pointerType === "mouse" &&
      event.buttons === 0
    ) {
      cancelGesture();
      return;
    }
    trackPointer(event);
  });
  const onWindowUp = useEffectEvent((event: globalThis.PointerEvent) => {
    trackPointer(event);
    const moved = dragRef.current;
    if (moved && moved.pointerId === event.pointerId) {
      setDragState(null);
      if (!moved.moved) return;
      draggedRef.current = true;
      // 離した直後の click の後で戻す（click が来ない離し方でも、次に押したときは選べる）。
      setTimeout(() => {
        draggedRef.current = false;
      }, 0);
      if (!disabled) onMove(Math.round(x + moved.dx), Math.round(y + moved.dy));
      return;
    }
    const resized = sizingRef.current;
    if (resized && resized.pointerId === event.pointerId) {
      setSizingState(null);
      const { preview, from } = resized;
      if (disabled || preview.width === from.width) return;
      onResize?.(
        Math.round(preview.x),
        Math.round(preview.y),
        Math.round(preview.width),
      );
    }
  });
  const cancelGesture = useEffectEvent(() => {
    // 引きずってからやめたときは、この後に離して出る click（見出しの「PRD」を選ぶ）も捨てる。
    if (dragRef.current?.moved) {
      draggedRef.current = true;
      window.addEventListener(
        "pointerup",
        () =>
          setTimeout(() => {
            draggedRef.current = false;
          }, 0),
        { once: true },
      );
    }
    if (dragRef.current) setDragState(null);
    if (sizingRef.current) setSizingState(null);
  });
  const onWindowKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== "Escape") return;
    // 盤面の Escape（選びを外すなど）より先に受けて、動かす・大きさを変えるのをやめる。
    event.preventDefault();
    event.stopPropagation();
    cancelGesture();
  });
  const gesturing = drag !== null || sizing !== null;
  useEffect(() => {
    if (!gesturing) return;
    const move = (event: globalThis.PointerEvent) => onWindowMove(event);
    const up = (event: globalThis.PointerEvent) => onWindowUp(event);
    const cancel = () => cancelGesture();
    const key = (event: globalThis.KeyboardEvent) => onWindowKey(event);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key, true);
    };
  }, [gesturing]);
  // 引いている途中で触れなくなったら（切断）、変えずにやめる。
  useEffect(() => {
    if (disabled) cancelGesture();
  }, [disabled]);

  // 高さは中身が決める。盤面の地図・ほかの物を置く場所・札へ寄る動きに使うので、測って知らせる。
  const reportHeight = useEffectEvent(() => {
    const height = cardRef.current?.offsetHeight ?? 0;
    if (height <= 0) return;
    if (hasSheet) setSheetHeight(height);
    onHeightChange?.(height);
  });
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    reportHeight();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => reportHeight());
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  // 書いている間に読むだけになったら（盤面を縮めた）、文書から手を離す。触れない所に打つ位置を残さない。
  useEffect(() => {
    if (!readOnly) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && sheetRef.current?.contains(active))
      active.blur();
  }, [readOnly]);

  // 読むだけの札の中を押すと、書ける開き方へ移る。キーボードでは上の開き方のボタンを使う。
  // Shift・⌘ を押しながらのときは、ほかの物と同じく選びに足す（開かない）。
  function openFromBody(event: MouseEvent<HTMLElement>) {
    if (onSelect && (event.shiftKey || event.metaKey || event.ctrlKey)) {
      onSelect(true, false);
      return;
    }
    onViewChange(sideAvailable ? "side" : "full");
  }

  function resizeByKey(event: KeyboardEvent<HTMLElement>) {
    const next =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? currentWidth + KEY_STEP
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? currentWidth - KEY_STEP
          : event.key === "Home"
            ? PRD_CARD_MIN_WIDTH
            : event.key === "End"
              ? PRD_CARD_MAX_WIDTH
              : null;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    const bounded = clampPrdCardWidth(next);
    if (disabled || bounded === currentWidth) return;
    onResize?.(x, y, bounded);
  }

  const shown = sizing?.preview ?? {
    x: x + (drag?.moved ? drag.dx : 0),
    y: y + (drag?.moved ? drag.dy : 0),
    width: currentWidth,
  };
  const scale = prdCardScale(shown.width);
  // 角のつまみは、盤面と札の拡大率が変わっても画面の上で同じ大きさに保つ。
  const unit = 1 / ((zoom > 0 ? zoom : 1) * scale);
  const resizable = onResize !== undefined && !disabled;
  return (
    <section
      ref={cardRef}
      aria-label={t("title")}
      data-prd-card=""
      data-board-pick={onSelect ? PRD_PICK_KEY : undefined}
      data-selected={selected ? "true" : undefined}
      data-resizing={sizing ? "true" : undefined}
      // 札の中でも、ピンチ・Ctrl+ホイールは盤面を拡大し、ただのホイールは盤面を動かす（use-canvas-camera）。
      data-board-zoom-through=""
      data-board-wheel-through=""
      className={cn(
        "group/prd absolute flex origin-top-left flex-col rounded-lg border border-border bg-background text-foreground",
        selected && graphCardSelectedClass,
      )}
      style={{
        left: shown.x,
        top: shown.y,
        width: PRD_CARD_WIDTH,
        minHeight: hasSheet ? undefined : (sheetHeight ?? undefined),
        transform: `scale(${scale})`,
      }}
      // 札の中を押しても、盤面のパンや付箋の選びに渡さない。
      onPointerDown={(event) => event.stopPropagation()}
      // 盤面のダブルクリック（付箋を作る）に渡さない。その場で書いている間は語を選ぶのに使う。
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {/* 上の帯のどこを引きずっても札を動かす。手のひらツールのままでも、帯と開き方のボタンは盤面のパンに取られない。 */}
      <div
        data-board-native-control=""
        data-prd-card-bar=""
        className={cn(
          "flex min-h-11 touch-none select-none items-center gap-1 py-0 pr-2 pl-4",
          disabled ? "cursor-default" : "cursor-grab active:cursor-grabbing",
        )}
        onPointerDown={startDrag}
        onClickCapture={(event: MouseEvent<HTMLElement>) => {
          if (!draggedRef.current) return;
          draggedRef.current = false;
          // キーボードで押した click は、引きずりの続きではないので通す。
          if (event.detail === 0) return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <h2 className="min-w-0 flex-1 truncate text-base font-bold">
          {onSelect ? (
            <button
              type="button"
              aria-label={t("select")}
              aria-pressed={selected}
              className="-ml-2 min-h-11 cursor-[inherit] rounded-md px-2 text-left focus-visible:outline-2 focus-visible:outline-ring"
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
        {sample ? <DemoSampleMark /> : null}
        <div data-prd-card-views="" className="cursor-default">
          <PrdViewSwitch
            current="board"
            onChange={onViewChange}
            sideAvailable={sideAvailable}
          />
        </div>
      </div>
      {children ? (
        // 読むだけのときも書けるときも同じ形で出す（行き来しても文書を作り直さず、高さも変わらない）。
        // biome-ignore lint/a11y/noStaticElementInteractions: 同じ操作をするボタンが見出しの横にある
        // biome-ignore lint/a11y/useKeyWithClickEvents: 同じ操作をするボタンが見出しの横にある
        <div
          className={cn("px-4 py-3", readOnly && "cursor-pointer")}
          onClick={readOnly ? openFromBody : undefined}
        >
          <div ref={sheetRef} inert={readOnly}>
            {children}
          </div>
        </div>
      ) : (
        // 横・全画面で開いている間は、節の名前と書いた文を出す。押すと書ける開き方へ移る。
        // biome-ignore lint/a11y/noStaticElementInteractions: 同じ操作をするボタンが見出しの横にある
        // biome-ignore lint/a11y/useKeyWithClickEvents: 同じ操作をするボタンが見出しの横にある
        <div
          className="cursor-pointer space-y-3 px-4 py-3"
          onClick={openFromBody}
        >
          {peers.length > 0 ? (
            <ul
              aria-label={tPrd("peers")}
              className="flex flex-wrap gap-x-4 gap-y-1"
            >
              {peers.map((peer) => (
                <li
                  key={peer.clientId}
                  className="inline-flex min-h-8 items-center gap-2 text-sm text-muted-foreground"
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
                <p className="flex items-center gap-1 text-base font-bold">
                  {section.label}
                  {section.byAi ? (
                    <span className="inline-flex items-center gap-0.5 text-xs font-normal text-muted-foreground">
                      <Bot aria-hidden="true" className="size-3" />
                      {t("byAi")}
                    </span>
                  ) : null}
                </p>
                {section.body ? (
                  <p className="wrap-anywhere whitespace-pre-line text-sm">
                    {section.body}
                  </p>
                ) : null}
              </div>
            ))
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {unavailable ? t("unavailable") : t("loading")}
            </p>
          )}
        </div>
      )}
      {resizable
        ? PRD_CARD_CORNERS.map((corner) => (
            // 右下の角だけがキーボードでも変えられるつまみ（slider）で、ほかの角は同じ操作の指し先。
            <div
              key={corner}
              data-prd-card-corner={corner}
              data-board-native-control=""
              className="absolute touch-none rounded-sm outline-none focus-visible:outline-solid focus-visible:outline-ring"
              style={cornerHitStyle(corner, unit)}
              onPointerDown={(event) => startSizing(event, corner)}
              {...(corner === "se"
                ? {
                    role: "slider",
                    tabIndex: 0,
                    "aria-label": t("resize"),
                    "aria-valuemin": PRD_CARD_MIN_WIDTH,
                    "aria-valuemax": PRD_CARD_MAX_WIDTH,
                    "aria-valuenow": Math.round(currentWidth),
                    onKeyDown: resizeByKey,
                  }
                : { "aria-hidden": true })}
            >
              {/* 札に触れている・角を引いている・選んでいる間だけ出す。指（粗いポインター）ではいつも出す。 */}
              <span
                aria-hidden="true"
                className="absolute rounded-full border-solid border-state-select bg-background opacity-0 transition-opacity group-hover/prd:opacity-100 group-focus-within/prd:opacity-100 group-data-resizing/prd:opacity-100 group-data-selected/prd:opacity-100 pointer-coarse:opacity-100"
                style={cornerDotStyle(corner, unit)}
              />
            </div>
          ))
        : null}
    </section>
  );
}

function cornerHitStyle(corner: PrdCardCorner, unit: number): CSSProperties {
  const size = CORNER_HIT_SIZE * unit;
  const outside = -(size - cornerInside(unit));
  return {
    width: size,
    height: size,
    [corner.endsWith("w") ? "left" : "right"]: outside,
    [corner.startsWith("n") ? "top" : "bottom"]: outside,
    cursor: corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize",
    outlineWidth: 2 * unit,
    outlineOffset: 2 * unit,
  };
}

// 当たり判定が札の内側へ入る量（札の中の px）。
function cornerInside(unit: number): number {
  return CORNER_HIT_INSIDE * Math.min(unit, 1);
}

// つまみの丸は、札の角の真上に置く。
function cornerDotStyle(corner: PrdCardCorner, unit: number): CSSProperties {
  const fromOutside = CORNER_HIT_SIZE * unit - cornerInside(unit);
  const radius = (CORNER_DOT_SIZE / 2) * unit;
  return {
    width: radius * 2,
    height: radius * 2,
    borderWidth: 2 * unit,
    [corner.endsWith("w") ? "left" : "right"]: fromOutside - radius,
    [corner.startsWith("n") ? "top" : "bottom"]: fromOutside - radius,
  };
}
