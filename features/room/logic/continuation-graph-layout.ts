import { getNoteHeight, NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import type {
  GraphCardPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import type { GraphCard } from "@/contracts/outcome-graph";
import { continuationStack } from "./continuation-stack";
import {
  GRAPH_CARD_HEIGHT,
  GRAPH_CARD_WIDTH,
  GRAPH_STEP_X,
  GRAPH_STEP_Y,
} from "./outcome-graph-layout";

// 続きのキャンバスに出す、元の成果の AI と PRD のカードの置き方（ADR 0059）。
// 盤面で動かしたカードは続きのルームが覚えた位置に置き、まだ動かしていないカードは
// 重ねた決定の札の下に、元のキャンバスの並びのまま置く（前もって写さない）。

type Point = { x: number; y: number };
export type GraphBoardLayout = {
  /** 根（決めた内容）から下のカードへ出る線の始まり。重ねたいちばん手前のアイデアの札の下の真ん中。 */
  root: Point;
  /** 根から横のカードへ出る線の始まり。アイデアの札の右の真ん中。 */
  rootSide: Point;
  /** 元のキャンバスで根のすぐ右にあるカードを置く、盤面の左上。 */
  origin: Point;
};

/** 札の列とカードの間をあける量（板の座標）。 */
const GAP_BELOW_CARDS = 160;

/** 札が無ければ（続きのルームでなければ）null。 */
export function graphBoardLayout(
  continuation: RoomContinuation | null | undefined,
): GraphBoardLayout | null {
  const cards = continuation?.cards ?? [];
  const stack = continuationStack(continuation);
  // 重ねた札のいちばん手前（採用したアイデア）。
  const idea = stack.at(-1);
  if (!idea) return null;
  // サーバーが決めた札の列と、重ねた札の、低いほうの下端から空ける。
  const bottom = Math.max(
    ...cards.map(
      (card) => card.y + getNoteHeight(card.content, NOTE_DEFAULT_FONT_SIZE),
    ),
    ...stack.map((card) => card.y + card.height),
  );
  return {
    root: { x: idea.x + idea.width / 2, y: idea.y + idea.height },
    rootSide: { x: idea.x + idea.width, y: idea.y + idea.height / 2 },
    origin: {
      x: Math.min(...cards.map((card) => card.x)),
      y: bottom + GAP_BELOW_CARDS,
    },
  };
}

/** カードの盤面の左上。動かしていれば覚えた位置、まだなら元の並びを札の下へずらした位置。 */
export function graphBoardPosition(
  card: Pick<GraphCard, "id" | "x" | "y">,
  positions: ReadonlyMap<string, Point>,
  layout: GraphBoardLayout,
): Point {
  const moved = positions.get(card.id);
  if (moved) return moved;
  return {
    x: layout.origin.x + card.x - GRAPH_STEP_X,
    y: layout.origin.y + card.y,
  };
}

export function graphPositionMap(
  positions: readonly GraphCardPosition[],
): Map<string, Point> {
  return new Map(
    positions.map((position) => [
      position.cardId,
      { x: position.x, y: position.y },
    ]),
  );
}

/**
 * 盤面で頼んだ新しいカードの位置。いちばん右の親のさらに右に置き、ほかのカードと重なれば下へずらす。
 * 根（決めた内容）だけが親なら、札の下の並びの始まりに置く。
 */
export function placeGraphChildOnBoard(
  parents: readonly Point[],
  others: readonly (Point & { height?: number })[],
  layout: GraphBoardLayout,
): Point {
  const x =
    parents.length === 0
      ? layout.origin.x
      : Math.max(...parents.map((parent) => parent.x)) + GRAPH_STEP_X;
  const top =
    parents.length === 0
      ? layout.origin.y
      : parents.reduce((sum, parent) => sum + parent.y, 0) / parents.length;
  const overlaps = (y: number) =>
    others.some(
      (other) =>
        Math.abs(other.x - x) < GRAPH_CARD_WIDTH &&
        other.y < y + GRAPH_CARD_HEIGHT &&
        y < other.y + (other.height ?? GRAPH_CARD_HEIGHT),
    );
  let y = Math.round(top);
  while (overlaps(y)) y += GRAPH_STEP_Y;
  return { x: Math.round(x), y };
}
