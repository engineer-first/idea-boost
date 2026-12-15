import { describe, expect, it } from "vitest";
import { getNoteHeight, NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import {
  graphBoardLayout,
  graphBoardPosition,
  graphPositionMap,
  placeGraphChildOnBoard,
} from "./continuation-graph-layout";
import { continuationStack } from "./continuation-stack";
import { GRAPH_STEP_X, GRAPH_STEP_Y } from "./outcome-graph-layout";

const continuation: RoomContinuation = {
  originRoomId: "11111111-1111-4111-8111-111111111111",
  cards: [
    { phase: 1, content: "課題", x: -260, y: 0 },
    { phase: 2, content: "問い", x: -260, y: 190 },
    { phase: 3, content: "アイデア", x: -260, y: 380 },
  ],
};
const idea = continuationStack(continuation).at(-1);
if (!idea) throw new Error("札がありません");
const ideaBottom = idea.y + idea.height;
// サーバーが決めた札の列の下端。
const columnBottom = 380 + getNoteHeight("アイデア", NOTE_DEFAULT_FONT_SIZE);

describe("graphBoardLayout", () => {
  it("根の線は重ねたいちばん手前のアイデアの札の下の真ん中から出し、カードの並びは札の下から始める", () => {
    const layout = graphBoardLayout(continuation);
    expect(layout?.root).toEqual({
      x: idea.x + idea.width / 2,
      y: ideaBottom,
    });
    expect(layout?.rootSide).toEqual({
      x: idea.x + idea.width,
      y: idea.y + idea.height / 2,
    });
    expect(layout?.origin.x).toBe(-260);
    expect(layout?.origin.y).toBeGreaterThan(ideaBottom);
    expect(layout?.origin.y).toBeGreaterThan(columnBottom);
  });

  it("アイデアが長く、重ねた札がサーバーの列より下へ伸びても、カードの並びを札に重ねない", () => {
    const long = {
      ...continuation,
      cards: continuation.cards.map((card) =>
        card.phase === 3 ? { ...card, content: "あ".repeat(200) } : card,
      ),
    };
    const tall = continuationStack(long).at(-1);
    if (!tall) throw new Error("札がありません");
    expect(graphBoardLayout(long)?.origin.y).toBeGreaterThan(
      tall.y + tall.height,
    );
  });

  it("札が無ければ（続きのルームでなければ）置かない", () => {
    expect(graphBoardLayout(null)).toBeNull();
    expect(
      graphBoardLayout({ originRoomId: continuation.originRoomId, cards: [] }),
    ).toBeNull();
  });
});

describe("graphBoardPosition", () => {
  const layout = graphBoardLayout(continuation);
  if (!layout) throw new Error("札がありません");

  it("まだ動かしていないカードは、元の並びのまま札の下へずらして置く（根のすぐ右のカードが並びの始まり）", () => {
    const empty = graphPositionMap([]);
    expect(
      graphBoardPosition({ id: "a", x: GRAPH_STEP_X, y: 0 }, empty, layout),
    ).toEqual(layout.origin);
    expect(
      graphBoardPosition(
        { id: "b", x: GRAPH_STEP_X * 2, y: GRAPH_STEP_Y },
        empty,
        layout,
      ),
    ).toEqual({
      x: layout.origin.x + GRAPH_STEP_X,
      y: layout.origin.y + GRAPH_STEP_Y,
    });
  });

  it("盤面で動かしたカードは、元の位置ではなく覚えた位置に置く", () => {
    const moved = graphPositionMap([{ cardId: "a", x: 900, y: -50 }]);
    expect(
      graphBoardPosition({ id: "a", x: GRAPH_STEP_X, y: 0 }, moved, layout),
    ).toEqual({ x: 900, y: -50 });
  });
});

describe("placeGraphChildOnBoard", () => {
  const layout = graphBoardLayout(continuation);
  if (!layout) throw new Error("札がありません");

  it("いちばん右の親のさらに右に置き、ほかのカードと重なれば下へずらす", () => {
    const parents = [
      { x: 100, y: 0 },
      { x: 400, y: 200 },
    ];
    expect(placeGraphChildOnBoard(parents, [], layout)).toEqual({
      x: 400 + GRAPH_STEP_X,
      y: 100,
    });
    expect(
      placeGraphChildOnBoard(
        parents,
        [{ x: 400 + GRAPH_STEP_X, y: 100 }],
        layout,
      ),
    ).toEqual({ x: 400 + GRAPH_STEP_X, y: 100 + GRAPH_STEP_Y });
  });

  it("根だけが親なら、札の下の並びの始まりに置く", () => {
    expect(placeGraphChildOnBoard([], [], layout)).toEqual(layout.origin);
  });
});
