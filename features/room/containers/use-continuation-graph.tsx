"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import type {
  GraphCardPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import type { GraphPlaceKind } from "@/contracts/outcome-graph";
import { claudeStartUrl } from "../logic/claude-start-url";
import {
  graphBoardLayout,
  graphBoardPosition,
  graphPositionMap,
  placeGraphChildOnBoard,
} from "../logic/continuation-graph-layout";
import { graphComposerMode } from "../logic/graph-composer-mode";
import {
  GRAPH_CARD_HEIGHT,
  GRAPH_CARD_WIDTH,
} from "../logic/outcome-graph-layout";
import { useGraphSelection } from "../logic/use-graph-selection";
import { useOutcomeGraph } from "../logic/use-outcome-graph";
import { GraphAnswerDialog } from "../molecules/graph-answer-dialog";
import { GraphComposer } from "../molecules/graph-composer";
import { ContinuationGraphLayer } from "../organisms/continuation-graph-layer";

type Rect = { x: number; y: number; width: number; height: number };

const NO_OBSTACLES: Rect[] = [];
const NO_AREAS = { mockup: NO_OBSTACLES, ai: NO_OBSTACLES };
const NO_CARDS: never[] = [];

// 頼む欄をカードの上に出すのに要る、画面の上端からの余白（画面の px）。
// 欄の高さ（見出し・種類・入力欄・置く、およそ 300）と上の帯の分。入らなければカードの下に出す。
const COMPOSER_TOP_CLEARANCE = 400;

export type ContinuationGraphOptions = {
  /** 元の成果のルーム。カードの中身はこのルームのグラフの API で読み書きする。出さないときは null。 */
  originRoomId: string | null;
  continuation: RoomContinuation | null;
  /** 続きのルームで動かしたカードの位置。 */
  positions: readonly GraphCardPosition[];
  /** Google でログインしているか。自分の Claude で実行できるのはログインした人だけ。 */
  signedIn: boolean;
  disabled?: boolean;
  getZoom: () => number;
  /** 盤面での位置を続きのルームへ送る。元の成果の位置は変えない。 */
  onMove: (cardId: string, x: number, y: number) => void;
};

export type ContinuationGraph = {
  /** 板の座標に置く層。 */
  layer: ReactNode;
  /** 選んだカードのそばに出す、先に頼む欄。選んでいなければ null。 */
  actions: { boxes: Rect[]; node: ReactNode; topClearance: number } | null;
  /** 画面や PRD の札を置くときに避ける、カードの枠。 */
  obstacles: Rect[];
  /** 右下の地図の区画。成果に足した画面のカードと、それ以外（AI と PRD）のカードの枠。 */
  areas: { mockup: Rect[]; ai: Rect[] };
};

/**
 * 続きのキャンバスに、元の成果の AI と PRD のカードを出す（ADR 0059）。
 * 中身は元の成果の API で読み書きし（見られる人の確かめはそちら）、盤面の位置だけを続きのルームが持つ。
 */
export function useContinuationGraph({
  originRoomId,
  continuation,
  positions,
  signedIn,
  disabled = false,
  getZoom,
  onMove,
}: ContinuationGraphOptions): ContinuationGraph {
  const t = useTranslations("app.outcomeGraph");
  const state = useOutcomeGraph(originRoomId);
  const graph = state.graph;
  const cards = graph?.cards ?? NO_CARDS;
  const { selected, setSelected, onSelect, byId, numberOf, path, only } =
    useGraphSelection(cards, []);
  const [merging, setMerging] = useState(false);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const mode = graphComposerMode({
    selected,
    byId,
    signedIn,
    runUrl: (cardId) =>
      claudeStartUrl(t("runPrompt", { roomId: originRoomId ?? "", cardId })),
  });
  const layout = useMemo(() => graphBoardLayout(continuation), [continuation]);
  const positionMap = useMemo(() => graphPositionMap(positions), [positions]);
  const placed = useMemo(
    () =>
      layout
        ? new Map(
            cards.map((card) => [
              card.id,
              graphBoardPosition(card, positionMap, layout),
            ]),
          )
        : new Map<string, { x: number; y: number }>(),
    [cards, positionMap, layout],
  );
  // 選んだカードがほかの人の操作で無くなったら、選ぶのをやめる。
  const shown = selected.filter((id) => byId.has(id));
  if (shown.length !== selected.length) setSelected(shown);

  // 盤面のほかの所を押すか Escape で、選ぶのをやめる。
  const selecting = selected.length > 0;
  useEffect(() => {
    if (!selecting) return;
    function clear() {
      setSelected([]);
      setMerging(false);
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest("[data-graph-keep]"))
        return;
      clear();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !reading) clear();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [selecting, reading, setSelected]);

  const obstacles = useMemo(
    () =>
      [...placed.values()].map((point) => ({
        ...point,
        width: GRAPH_CARD_WIDTH,
        height: GRAPH_CARD_HEIGHT,
      })),
    [placed],
  );
  const areas = useMemo(() => {
    const rectOf = (id: string) => {
      const point = placed.get(id);
      return point
        ? [{ ...point, width: GRAPH_CARD_WIDTH, height: GRAPH_CARD_HEIGHT }]
        : [];
    };
    return {
      mockup: cards.flatMap((card) =>
        card.kind === "mockup" ? rectOf(card.id) : [],
      ),
      ai: cards.flatMap((card) =>
        card.kind === "mockup" ? [] : rectOf(card.id),
      ),
    };
  }, [cards, placed]);

  async function onPlace(kind: GraphPlaceKind, instruction: string) {
    const parents = [...selected];
    const id = await state.place(kind, parents, instruction);
    if (!id) return false;
    if (layout) {
      // 盤面では、頼んだカードの右に置く。元の成果の並びは /graph の置き方のまま変えない。
      const spot = placeGraphChildOnBoard(
        parents.flatMap((parent) => {
          const point = placed.get(parent);
          return point ? [point] : [];
        }),
        [...placed.values()],
        layout,
      );
      onMove(id, spot.x, spot.y);
    }
    setSelected([id]);
    setMerging(false);
    return true;
  }

  if (!originRoomId || !graph || !layout || cards.length === 0)
    return {
      layer: null,
      actions: null,
      obstacles: NO_OBSTACLES,
      areas: NO_AREAS,
    };

  const labelOf = (id: string) => t("number", { n: numberOf.get(id) ?? 0 });
  const readable = only?.answer
    ? { card: only, number: numberOf.get(only.id) ?? 0 }
    : null;
  return {
    layer: (
      <>
        <ContinuationGraphLayer
          graph={graph}
          layout={layout}
          positions={positionMap}
          selected={selected}
          path={path}
          disabled={disabled}
          getZoom={getZoom}
          onSelect={(id, add) => onSelect(id, add || merging)}
          onMove={onMove}
          onDraggingChange={setDragging}
          imageSrcOf={(cardId) =>
            `/api/completed-rooms/${encodeURIComponent(originRoomId)}/graph/mockups/${encodeURIComponent(cardId)}/image`
          }
        />
        <GraphAnswerDialog
          readable={readable}
          open={reading}
          onOpenChange={setReading}
        />
      </>
    ),
    // 引きずっている間は、頼む欄を隠す（画面の操作の列と同じ）。
    actions:
      selecting && !dragging
        ? {
            topClearance: COMPOSER_TOP_CLEARANCE,
            boxes: selected.flatMap((id) => {
              const point = placed.get(id);
              return point
                ? [
                    {
                      ...point,
                      width: GRAPH_CARD_WIDTH,
                      height: GRAPH_CARD_HEIGHT,
                    },
                  ]
                : [];
            }),
            node: (
              // 狭い幅では欄を縮めず、カードの左に合わせる余白のほうを縮める。
              <div
                data-graph-keep=""
                className="pointer-events-auto w-[min(32rem,calc(100vw-1rem))] shrink-0"
              >
                <GraphComposer
                  key={selected.join(",")}
                  from={
                    mode.kind === "compose"
                      ? t("from", { cards: selected.map(labelOf).join("・") })
                      : selected.map(labelOf).join("・")
                  }
                  mode={mode}
                  merging={merging}
                  onToggleMerge={() => setMerging((current) => !current)}
                  onPlace={onPlace}
                  placing={state.placing}
                  error={state.error === "place" ? t("placeError") : null}
                  onReadAll={readable ? () => setReading(true) : undefined}
                />
              </div>
            ),
          }
        : null,
    obstacles,
    areas,
  };
}
