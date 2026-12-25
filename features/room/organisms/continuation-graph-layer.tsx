"use client";

import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  GRAPH_ROOT_ID,
  type GraphAnchor,
  type GraphResponse,
} from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";
import {
  type GraphBoardLayout,
  graphBoardPosition,
} from "../logic/continuation-graph-layout";
import { GRAPH_CARD_WIDTH } from "../logic/outcome-graph-layout";
import type { TouchScreenControls } from "../logic/use-touch-screens";
import {
  GraphCardBody,
  graphCardSelectedClass,
  graphCardSurfaceClass,
  useGraphCardLabel,
} from "../molecules/graph-card-body";
import {
  type TouchCardExtras,
  TouchScreenGraphCard,
} from "./touch-screen-graph-card";

type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };

export type ContinuationGraphLayerProps = {
  graph: GraphResponse;
  layout: GraphBoardLayout;
  /** 続きのルームで動かしたカードの位置。 */
  positions: ReadonlyMap<string, Point>;
  selected: readonly string[];
  /** 選んだカードで AI に渡る経路。線を選択の色にする。 */
  path: ReadonlySet<string>;
  disabled?: boolean;
  /** 板の拡大率。引きずった量を板の座標に直す。 */
  getZoom: () => number;
  /** keyboard はキーボードで押したか。頼む欄へ移るのに使う。 */
  onSelect: (id: string, add: boolean, keyboard: boolean) => void;
  onMove: (id: string, x: number, y: number) => void;
  /** 引きずり始めたら true、離したら false。引きずっている間は頼む欄を隠す。 */
  onDraggingChange?: (dragging: boolean) => void;
  /** 成果に足した画面の絵の場所。絵のある画面のカードに小さく出す。 */
  imageSrcOf?: (cardId: string) => string;
  /** 選んだ物（付箋・画面・PRD など）の今の枠。選んだ物から頼んだカードへの線をそこから出す。 */
  anchorBoxOf?: (key: GraphAnchor) => Rect | null;
  /** 触れる画面案（ADR 0074）のあるカードの、見せて直すための口。無ければ null（文章のカードで出す）。 */
  touchScreenOf?: (cardId: string) => TouchScreenControls | null;
  /** 触れる画面案のカードの、AI に頼む口と企画書に入れる口。 */
  touchExtrasOf?: (cardId: string, number: number) => TouchCardExtras;
  /** 線だけを描く、下の層の置き場。渡すと、カードより下の札（次の道の札など）の上を線が通らない。 */
  edgeHost?: HTMLElement | null;
};

// これより小さく動いたときは、押しただけとみなす（画面の px）。
const DRAG_THRESHOLD = 4;

type Drag = {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
};

/** 親の右の真ん中から子の左の真ん中へ、なだらかな線を引く。 */
function edgePath(from: Point, to: Point): string {
  const bend = Math.max(40, Math.abs(to.x - from.x) / 2);
  return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
}

// 線はカードの見出し（種類と番号の行）の高さで出入りする。カードの高さは中身で変わるため。
const EDGE_ANCHOR_Y = 28;

// 根の線をカードの上から入れるのは、札の下からこれだけ離れているとき（板の座標）。
const ROOT_EDGE_MIN_DROP = 40;

/**
 * 根（決めた内容）からの線。札より下にあるカードへは札の下の真ん中から出して上の真ん中へ入れ、
 * 横に並べたカードへは札の右から出す。
 */
function rootEdgePath(layout: GraphBoardLayout, card: Point): string {
  const from = layout.root;
  if (card.y >= from.y + ROOT_EDGE_MIN_DROP) {
    const to = { x: card.x + GRAPH_CARD_WIDTH / 2, y: card.y };
    const down = (to.y - from.y) / 2;
    return `M ${from.x} ${from.y} C ${from.x} ${from.y + down}, ${to.x} ${to.y - down}, ${to.x} ${to.y}`;
  }
  return edgePath(layout.rootSide, { x: card.x, y: card.y + EDGE_ANCHOR_Y });
}

/**
 * 続きのキャンバスに置く、元の成果の AI と PRD のカード（ADR 0059）。付箋とは別の層で、板の座標に置く。
 * 押すと選び（Shift・⌘ で足す）、引きずると動かす。根（決めた内容）の線はアイデアの札から引く。
 */
export function ContinuationGraphLayer({
  graph,
  layout,
  positions,
  selected,
  path,
  disabled = false,
  getZoom,
  onSelect,
  onMove,
  onDraggingChange,
  imageSrcOf,
  anchorBoxOf,
  edgeHost,
  touchScreenOf,
  touchExtrasOf,
}: ContinuationGraphLayerProps) {
  const t = useTranslations("app.continuationGraph");
  const labelOf = useGraphCardLabel();
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  // 触れる画面案は直す間に背が伸びて下のカードに重なるので、最後に触ったカードを手前に出す。
  // カードの外を押したら、隠れた物に手が届くよう元の重なりに戻す。
  const [frontId, setFrontId] = useState<string | null>(null);
  const frontRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (frontId === null) return;
    const front = frontRef.current;
    let outside = false;
    // 書いている間は、盤面を指でずらしても隠さない。欄を離れたときに戻す。
    const press = (event: globalThis.PointerEvent) => {
      outside = !front?.contains(event.target as Node);
      const writing =
        front?.contains(document.activeElement) &&
        document.activeElement?.matches("input, textarea");
      if (outside && !writing) setFrontId(null);
    };
    const leave = () => {
      if (outside) setFrontId(null);
    };
    document.addEventListener("pointerdown", press, true);
    front?.addEventListener("focusout", leave);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      front?.removeEventListener("focusout", leave);
    };
  }, [frontId]);
  // 引きずった後に届くクリックで、カードを選ばない。
  const suppressClick = useRef<string | null>(null);

  const placed = new Map(
    graph.cards.map((card) => {
      const base = graphBoardPosition(card, positions, layout);
      const moving = drag?.moved && drag.id === card.id;
      return [
        card.id,
        moving ? { x: base.x + drag.dx, y: base.y + drag.dy } : base,
      ];
    }),
  );

  function startDrag(id: string, event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    // 盤面のパンや付箋の選びに渡さない。
    event.stopPropagation();
    // 前に引きずった後の click が届かなかったときに、次の押下まで選べなくならないようにする。
    suppressClick.current = null;
    if (disabled) return;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // 指やペンを離した後に届いた押下は、とらえずに進める。
    }
    const next = {
      id,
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
    if (next.moved && !current.moved) onDraggingChange?.(true);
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
    if (!done?.moved) return;
    onDraggingChange?.(false);
    suppressClick.current = done.id;
    const card = graph.cards.find((item) => item.id === done.id);
    if (!card) return;
    const base = graphBoardPosition(card, positions, layout);
    onMove(done.id, Math.round(base.x + done.dx), Math.round(base.y + done.dy));
  }

  const edges = graph.cards.flatMap((card) => {
    const to = placed.get(card.id);
    if (!to) return [];
    const end = { x: to.x, y: to.y + EDGE_ANCHOR_Y };
    // 付箋や画面を選んで頼んだカードは、根でなく選んだ物の右から線を出す。選んだ物がどれも無くなっていれば根から出す。
    const anchorBoxes = (card.anchors ?? []).map(
      (key) => [key, anchorBoxOf?.(key) ?? null] as const,
    );
    const anchorEdges = card.parents.includes(GRAPH_ROOT_ID)
      ? anchorBoxes.flatMap(([key, box]) =>
          box
            ? [
                {
                  id: `${key}->${card.id}`,
                  d: edgePath(
                    { x: box.x + box.width, y: box.y + box.height / 2 },
                    end,
                  ),
                  onPath: path.has(card.id),
                },
              ]
            : [],
        )
      : [];
    const parentEdges = card.parents.flatMap((parent) => {
      if (parent === GRAPH_ROOT_ID && anchorEdges.length > 0) return [];
      const from =
        parent === GRAPH_ROOT_ID
          ? layout.root
          : (() => {
              const point = placed.get(parent);
              return point
                ? {
                    x: point.x + GRAPH_CARD_WIDTH,
                    y: point.y + EDGE_ANCHOR_Y,
                  }
                : null;
            })();
      if (!from) return [];
      const onPath = path.has(card.id) && path.has(parent);
      const d =
        parent === GRAPH_ROOT_ID
          ? rootEdgePath(layout, to)
          : edgePath(from, end);
      return [{ id: `${parent}->${card.id}`, d, onPath }];
    });
    return [...anchorEdges, ...parentEdges];
  });

  const lines = (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      width={1}
      height={1}
    >
      {edges.map((edge) => (
        <path
          key={edge.id}
          d={edge.d}
          fill="none"
          stroke={
            edge.onPath
              ? "var(--color-state-select)"
              : "var(--color-line-strong)"
          }
          strokeWidth={edge.onPath ? 2.5 : 1.5}
        />
      ))}
    </svg>
  );

  return (
    <>
      {edgeHost ? createPortal(lines, edgeHost) : lines}
      <ul aria-label={t("title")} data-graph-keep="">
        {graph.cards.map((card, index) => {
          const point = placed.get(card.id) ?? layout.origin;
          const isSelected = selected.includes(card.id);
          const touch = touchScreenOf?.(card.id) ?? null;
          const pickProps = {
            "aria-label": labelOf(card, index + 1),
            "aria-pressed": isSelected,
            onPointerDown: (event: PointerEvent<HTMLElement>) =>
              startDrag(card.id, event),
            onPointerMove: continueDrag,
            onPointerUp: endDrag,
            onPointerCancel: endDrag,
            onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
              // Shift + Enter・Space で、ほかの物と一緒に選ぶ（盤面の Shift + クリックと同じ）。
              if (
                event.shiftKey &&
                (event.key === "Enter" || event.key === " ")
              ) {
                event.preventDefault();
                onSelect(card.id, true, true);
              }
            },
            onClick: (event: MouseEvent<HTMLElement>) => {
              if (suppressClick.current === card.id) {
                suppressClick.current = null;
                return;
              }
              onSelect(
                card.id,
                event.metaKey || event.ctrlKey || event.shiftKey,
                // キーボード（Enter・Space）で押すと detail が 0 になる。
                event.detail === 0,
              );
            },
          };
          return (
            <li
              key={card.id}
              className={cn(
                "absolute",
                // 部品の操作の帯はカードの外へ出るので、出ている間は隣の付箋（重なり順は動かすたびに増える）や画像よりも手前、票の札の層より後ろにする。
                frontId === card.id && "z-1 has-[[role=toolbar]]:z-2147480000",
                drag?.moved && drag.id === card.id && "z-10",
              )}
              style={{ left: point.x, top: point.y }}
              ref={frontId === card.id ? frontRef : undefined}
              onPointerDownCapture={() => setFrontId(card.id)}
              onFocusCapture={() => setFrontId(card.id)}
            >
              {touch ? (
                <TouchScreenGraphCard
                  card={card}
                  number={index + 1}
                  selected={isSelected}
                  disabled={disabled}
                  controls={touch}
                  extras={touchExtrasOf?.(card.id, index + 1)}
                  pickKey={`graph:${card.id}`}
                  pickProps={pickProps}
                />
              ) : (
                <button
                  type="button"
                  data-board-pick={`graph:${card.id}`}
                  className={cn(
                    graphCardSurfaceClass,
                    "block cursor-pointer touch-none shadow-tool",
                    isSelected && graphCardSelectedClass,
                  )}
                  {...pickProps}
                >
                  <GraphCardBody
                    card={card}
                    number={index + 1}
                    imageSrc={
                      card.mockup?.image ? imageSrcOf?.(card.id) : undefined
                    }
                  />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
