"use client";

import {
  Bot,
  Flag,
  type LucideIcon,
  MonitorSmartphone,
  ScrollText,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type PointerEvent,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { Hint, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { boardEventBoundary } from "../logic/board-event-boundary";
import {
  type BoardArea,
  boundsToMinimap,
  cameraViewRect,
  MINIMAP_LABEL_GAP,
  MINIMAP_LABEL_ICON_SIZE,
  minimapFrame,
  minimapLabelFit,
  minimapToWorld,
} from "../logic/board-minimap";
import type {
  CanvasBounds,
  CanvasCamera,
  CanvasPoint,
  CanvasViewport,
} from "../logic/canvas-camera";
import { type LiveCamera, useLiveCamera } from "../logic/live-camera";
import { CanvasZoomBar } from "../molecules/canvas-zoom-controls";

export type BoardMinimapProps = {
  /** 名前を出して移れる区画。まだ物の無い先の区画（empty）も渡す。 */
  areas: readonly BoardArea[];
  /** 区画に入らない物（ふきだし・画面）。地図に薄く描くだけ。 */
  items: readonly CanvasBounds[];
  camera: CanvasCamera;
  /** パン・ズームの途中に進む表示中のカメラ。見えている範囲の枠はこれに付いていく。 */
  liveCamera?: LiveCamera;
  getViewportSize: () => CanvasViewport | null;
  disabled?: boolean;
  /** 区画へ移る。範囲が丸ごと見えるように合わせる。 */
  /** 区画を押したとき。物の無い区画（empty）も渡す。 */
  onAreaSelect: (area: BoardArea) => void;
  /** 地図で指した板の点を、見る所の真ん中にする。 */
  onCenter: (point: CanvasPoint) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitAll: () => void;
  /** 「付箋を探す」を開く。 */
  onSearchOpen?: () => void;
};

// 地図の大きさ（画面の px）。
const MAP_WIDTH = 224;
const MAP_HEIGHT = 140;
// これより小さく動いたときは、押しただけとみなす（画面の px）。
const DRAG_THRESHOLD = 3;
// 区画のボタンの最小の大きさ（画面の px）。小さな区画でも押せるようにする。
const AREA_MIN_SIZE = 24;
// 区画の印。広い区画では名前と並べ、狭い区画では名前の代わりに出す。
const AREA_ICONS: Record<BoardArea["key"], LucideIcon> = {
  outcome: Flag,
  mockup: MonitorSmartphone,
  ai: Bot,
  prd: ScrollText,
};

type AreaBox = {
  key: BoardArea["key"];
  left: number;
  top: number;
  width: number;
  height: number;
};

type Drag = {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
};

/**
 * 続きのキャンバスの右下の地図。板の物の広がりと今見えている範囲を小さく描き、
 * 区画（成果・モックアップ・AI・PRD）を押すとそこへ移り、地図を引きずると見る所が動く。
 * 盤面を動かす操作（ズーム・全体を表示）も、この地図のそばにまとめる。
 */
export function BoardMinimap({
  areas,
  items,
  camera,
  liveCamera,
  getViewportSize,
  disabled = false,
  onAreaSelect,
  onCenter,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitAll,
  onSearchOpen,
}: BoardMinimapProps) {
  const t = useTranslations("app.boardMinimap");
  const tCanvas = useTranslations("app.boardCanvas");
  const frame = useMemo(
    () =>
      minimapFrame([...areas.map((area) => area.bounds), ...items], {
        width: MAP_WIDTH,
        height: MAP_HEIGHT,
      }),
    [areas, items],
  );
  // 区画のボタンの置き場所と、名前の出し方（区画の中に収まる形だけを出す）。
  const areaBoxes = useMemo(() => {
    const boxes = new Map<
      BoardArea["key"],
      AreaBox & { label: ReturnType<typeof minimapLabelFit> }
    >();
    if (!frame) return boxes;
    for (const area of areas) {
      const rect = boundsToMinimap(area.bounds, frame);
      const width = Math.max(AREA_MIN_SIZE, rect.width);
      const height = Math.max(AREA_MIN_SIZE, rect.height);
      boxes.set(area.key, {
        key: area.key,
        left: rect.x - (width - rect.width) / 2,
        top: rect.y - (height - rect.height) / 2,
        width,
        height,
        label: minimapLabelFit(t(`areas.${area.key}`), { width, height }),
      });
    }
    return boxes;
  }, [areas, frame, t]);
  const mapRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  // 引きずった後に届くクリックで、区画へ移らない。
  const suppressClick = useRef(false);

  // 見えている範囲の枠は、盤面が動くたびに React で描き直さず、枠の style だけを変える。
  useLayoutEffect(() => {
    if (!frame) return;
    function apply() {
      const element = viewRef.current;
      const size = getViewportSize();
      if (!element || !size || !frame) return;
      const view = boundsToMinimap(
        cameraViewRect(liveCamera ? liveCamera.get() : camera, size),
        frame,
      );
      // 地図より広く見えているときも枠が見えるよう、地図の内側に収めて描く。
      const left = Math.max(0, view.x);
      const top = Math.max(0, view.y);
      const right = Math.min(MAP_WIDTH, view.x + view.width);
      const bottom = Math.min(MAP_HEIGHT, view.y + view.height);
      element.style.transform = `translate(${left}px, ${top}px)`;
      element.style.width = `${Math.max(0, right - left)}px`;
      element.style.height = `${Math.max(0, bottom - top)}px`;
    }
    apply();
    window.addEventListener("resize", apply);
    const unsubscribe = liveCamera?.subscribe(apply);
    return () => {
      window.removeEventListener("resize", apply);
      unsubscribe?.();
    };
  }, [frame, liveCamera, getViewportSize, camera]);

  const centerAt = useCallback(
    (clientX: number, clientY: number) => {
      const element = mapRef.current;
      if (!element || !frame) return;
      const rect = element.getBoundingClientRect();
      onCenter(
        minimapToWorld(
          { x: clientX - rect.left, y: clientY - rect.top },
          frame,
        ),
      );
    },
    [frame, onCenter],
  );

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    suppressClick.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <
        DRAG_THRESHOLD
    )
      return;
    if (!drag.moved) {
      drag.moved = true;
      // 引きずり始めてからとらえる（押しただけなら区画のボタンに click を届ける）。
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // 指を離した後に届いた動きは、とらえずに進める。
      }
    }
    centerAt(event.clientX, event.clientY);
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (drag.moved) suppressClick.current = true;
  }

  return (
    <TooltipProvider>
      <section
        aria-label={t("label")}
        className="board-hud pointer-events-auto flex flex-col items-end gap-1 rounded-xl border border-border bg-background p-1 shadow-tool"
        data-testid="board-minimap"
        {...boardEventBoundary}
      >
        {frame ? (
          // biome-ignore lint/a11y/noStaticElementInteractions: 引きずって見る所を動かすのはポインターの近道。キーボードでは区画のボタンと方向キーで動かせる。
          // biome-ignore lint/a11y/useKeyWithClickEvents: 区画の外を押して真ん中にするのはポインターの近道。キーボードでは区画のボタンと方向キーで動かせる。
          <div
            ref={mapRef}
            data-testid="board-minimap-map"
            className="relative touch-none overflow-hidden rounded-lg bg-muted/40"
            style={{ width: MAP_WIDTH, height: MAP_HEIGHT }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onClickCapture={(event) => {
              if (!suppressClick.current) return;
              suppressClick.current = false;
              event.stopPropagation();
              event.preventDefault();
            }}
            onClick={(event) => {
              // 区画の外を押したら、そこを真ん中にする。
              if (event.target === event.currentTarget)
                centerAt(event.clientX, event.clientY);
            }}
          >
            {items.map((item, index) => {
              const rect = boundsToMinimap(item, frame);
              return (
                <span
                  // 物の並びは毎回同じ順で渡る。
                  // biome-ignore lint/suspicious/noArrayIndexKey: 位置だけを描く印で、入れ替わっても困らない。
                  key={index}
                  aria-hidden="true"
                  className="pointer-events-none absolute rounded-note bg-line-strong/50"
                  style={{
                    left: rect.x,
                    top: rect.y,
                    width: Math.max(2, rect.width),
                    height: Math.max(2, rect.height),
                  }}
                />
              );
            })}
            {[...areas]
              // 大きな区画を先に描き、重なった小さな区画を上で押せるようにする。
              .sort(
                (a, b) =>
                  b.bounds.width * b.bounds.height -
                  a.bounds.width * a.bounds.height,
              )
              .map((area) => {
                const box = areaBoxes.get(area.key);
                if (!box) return null;
                const name = t(`areas.${area.key}`);
                const AreaIcon = AREA_ICONS[area.key];
                return (
                  <Hint
                    key={area.key}
                    label={
                      box.label === "text" || box.label === "both"
                        ? undefined
                        : name
                    }
                  >
                    {/* 名前を印にした区画は、指したときに名前を出す。 */}
                    <button
                      type="button"
                      aria-label={t("goTo", { area: name })}
                      disabled={disabled}
                      data-empty={area.empty ? "true" : undefined}
                      className={cn(
                        "absolute flex items-start justify-start overflow-hidden rounded-md border p-0.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60",
                        // 物の無い先の区画は、点線と薄い文字でうっすら待たせる（文字は 4.5:1 を保つ）。
                        area.empty
                          ? "border-dashed border-line-strong bg-transparent text-muted-foreground"
                          : "border-line-strong bg-background/70 text-foreground",
                      )}
                      style={{
                        left: box.left,
                        top: box.top,
                        width: box.width,
                        height: box.height,
                      }}
                      onClick={() => onAreaSelect(area)}
                    >
                      {box.label === "both" ? (
                        <span
                          data-area-label="both"
                          className="flex max-w-full items-center rounded-note bg-background px-0.5 text-xs leading-4 font-semibold whitespace-nowrap"
                          style={{ gap: MINIMAP_LABEL_GAP }}
                        >
                          <AreaIcon
                            aria-hidden="true"
                            className="shrink-0"
                            style={{
                              width: MINIMAP_LABEL_ICON_SIZE,
                              height: MINIMAP_LABEL_ICON_SIZE,
                            }}
                          />
                          <span className="truncate">{name}</span>
                        </span>
                      ) : box.label === "text" ? (
                        <span
                          data-area-label="text"
                          className="max-w-full truncate rounded-note bg-background px-0.5 text-xs leading-4 font-semibold whitespace-nowrap"
                        >
                          {name}
                        </span>
                      ) : box.label === "icon" ? (
                        <AreaIcon
                          data-area-label="icon"
                          aria-hidden="true"
                          className="shrink-0"
                          style={{
                            width: MINIMAP_LABEL_ICON_SIZE,
                            height: MINIMAP_LABEL_ICON_SIZE,
                          }}
                        />
                      ) : null}
                    </button>
                  </Hint>
                );
              })}
            <div
              ref={viewRef}
              aria-hidden="true"
              data-testid="board-minimap-view"
              className="pointer-events-none absolute top-0 left-0 rounded-md border-2 border-primary"
            />
          </div>
        ) : null}
        <MinimapZoomBar
          camera={camera}
          liveCamera={liveCamera}
          disabled={disabled}
          description={tCanvas("navigationDescription")}
          fitLabel={t("fitAll")}
          onZoomIn={onZoomIn}
          onZoomOut={onZoomOut}
          onResetZoom={onResetZoom}
          onFitAll={onFitAll}
          onSearchOpen={onSearchOpen}
        />
      </section>
    </TooltipProvider>
  );
}

// 倍率の表示は盤面の動きに付いていく。地図の全体を描き直さないよう、この列だけを購読させる。
function MinimapZoomBar({
  camera,
  liveCamera,
  disabled,
  description,
  fitLabel,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitAll,
  onSearchOpen,
}: {
  camera: CanvasCamera;
  liveCamera?: LiveCamera;
  disabled: boolean;
  description: string;
  fitLabel: string;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitAll: () => void;
  onSearchOpen?: () => void;
}) {
  const live = useLiveCamera(liveCamera, camera);
  return (
    <CanvasZoomBar
      zoom={liveCamera ? liveCamera.toDisplayZoom(live.zoom) : live.zoom}
      disabled={disabled}
      description={description}
      fitLabel={fitLabel}
      onZoomOut={onZoomOut}
      onResetZoom={onResetZoom}
      onZoomIn={onZoomIn}
      onFitToNotes={onFitAll}
      onSearchOpen={onSearchOpen}
    />
  );
}
