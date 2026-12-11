import { describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "@/contracts/board";
import { completedBoardFixture } from "@/contracts/completed-rooms.fixture";
import {
  type CompletedBoardLayout,
  layoutCompletedBoard,
} from "./completed-board-layout";
import { completedMapBoardFixture as mapBoard } from "./completed-history.fixture";

// PC 1280×800 で、経緯の盤面に付箋を描ける広さ（余白と名前の札を除く）。
const PC_STAGE = { width: 1022 - 32, height: 518 - 32 - 48 };

function fitScale(layout: CompletedBoardLayout): number {
  return Math.min(
    PC_STAGE.width / layout.bounds.width,
    PC_STAGE.height / layout.bounds.height,
    1,
  );
}

/** 付箋の中心が、軸の交わる所のどちら側にあるか（-1・0・1）。 */
function sides(layout: CompletedBoardLayout) {
  const axes = layout.axes;
  if (!axes) throw new Error("2 軸の盤面ではない");
  return layout.notes.map((n) => [
    Math.sign(n.x + NOTE_WIDTH / 2 - axes.yLabel.x),
    Math.sign(n.y + n.height / 2 - axes.xLabel.y),
  ]);
}

/** 付箋を、横・縦それぞれの位置で並べた順（同じ位置は同じ順位）。 */
function ranks(layout: CompletedBoardLayout, axis: "x" | "y") {
  const values = layout.notes.map((n) =>
    axis === "x" ? n.x + NOTE_WIDTH / 2 : n.y + n.height / 2,
  );
  return values.map((v) => values.filter((other) => other < v - 0.5).length);
}

describe("見返す場面の 2 軸の盤面の置き方", () => {
  it("四隅に散った付箋も、空きを詰めて PC の盤面で文字が読める大きさに収める", () => {
    const board = mapBoard([
      [5, 95],
      [95, 95],
      [30, 70],
      [50, 3],
    ]);
    expect(fitScale(layoutCompletedBoard(board))).toBeGreaterThanOrEqual(0.9);
  });

  it.each([4, 12, 24])(
    "%s 枚でも、どの象限にあるかと横・縦の並び順は記録のまま保つ",
    (count) => {
      const board = mapBoard(count);
      const recorded = layoutCompletedBoard(board, { compact: false });
      const compacted = layoutCompletedBoard(board);
      expect(sides(compacted)).toEqual(sides(recorded));
      expect(ranks(compacted, "x")).toEqual(ranks(recorded, "x"));
      expect(ranks(compacted, "y")).toEqual(ranks(recorded, "y"));
      expect(compacted.bounds.width).toBeLessThanOrEqual(recorded.bounds.width);
      expect(compacted.bounds.height).toBeLessThanOrEqual(
        recorded.bounds.height,
      );
    },
  );

  it("空きを詰めても、付箋の本文・採用・グループは記録のまま", () => {
    const board = mapBoard(5);
    board.decisions = [{ phase: 3, noteId: "n2", content: "案2" }];
    board.groups = [{ id: "g", name: "まとまり", noteIds: ["n1", "n3"] }];
    const layout = layoutCompletedBoard(board);
    expect(layout.notes.map((n) => n.note)).toEqual(
      [...board.notes].sort((a, b) => a.stackOrder - b.stackOrder),
    );
    expect(layout.notes.find((n) => n.adopted)?.note.id).toBe("n2");
    expect(layout.groups.map((g) => g.name)).toEqual(["まとまり"]);
  });

  it("詰めない置き方（帯の小さな絵）は、2 軸マップの広さへそのまま写す", () => {
    const layout = layoutCompletedBoard(mapBoard([[95, 95]]), {
      compact: false,
    });
    expect(layout.notes[0].x).toBeGreaterThan(1000);
  });

  it("板の描き方は、書いた場所のまま置く", () => {
    const board = completedBoardFixture();
    const layout = layoutCompletedBoard(board);
    expect(layout.notes.map((n) => [n.x, n.y])).toEqual(
      board.notes.map((n) => [n.x, n.y]),
    );
  });
});
