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

/** 本体が重なる付箋の組。 */
function overlapping(layout: CompletedBoardLayout): string[] {
  const pairs: string[] = [];
  layout.notes.forEach((a, i) => {
    for (const b of layout.notes.slice(i + 1))
      if (
        a.x < b.x + NOTE_WIDTH &&
        b.x < a.x + NOTE_WIDTH &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height
      )
        pairs.push(`${a.note.id}-${b.note.id}`);
  });
  return pairs;
}

/** グループの枠に本体が入っている、グループ外の付箋。 */
function insideGroups(layout: CompletedBoardLayout): string[] {
  return layout.groups.flatMap((group) =>
    layout.notes
      .filter(
        (n) =>
          !n.groups.includes(group.name) &&
          n.x < group.x + group.width &&
          group.x < n.x + NOTE_WIDTH &&
          n.y < group.y + group.height &&
          group.y < n.y + n.height,
      )
      .map((n) => `${group.id}:${n.note.id}`),
  );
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

  it("付箋が多いときは、横も詰める置き方で、横に並べる置き方より幅を狭める", () => {
    for (const count of [12, 24]) {
      const board = mapBoard(count);
      const wide = layoutCompletedBoard(board, { compact: "wide" });
      const narrow = layoutCompletedBoard(board, { compact: "narrow" });
      expect(narrow.bounds.width).toBeLessThan(wide.bounds.width * 0.75);
      expect(narrow.bounds.height).toBeLessThanOrEqual(
        layoutCompletedBoard(board, { compact: false }).bounds.height,
      );
    }
  });

  // 横に並べる置き方（wide）と、横も詰める置き方（narrow）のどちらでも、記録の並びと重なりを崩さない。
  describe.each(["wide", "narrow"] as const)("詰め方 %s", (packing) => {
    it.each([4, 12, 24])(
      "%s 枚でも、どの象限にあるかと横・縦の並び順は記録のまま保つ",
      (count) => {
        const board = mapBoard(count);
        const recorded = layoutCompletedBoard(board, { compact: false });
        const compacted = layoutCompletedBoard(board, { compact: packing });
        expect(sides(compacted)).toEqual(sides(recorded));
        expect(ranks(compacted, "x")).toEqual(ranks(recorded, "x"));
        expect(ranks(compacted, "y")).toEqual(ranks(recorded, "y"));
        expect(compacted.bounds.width).toBeLessThanOrEqual(
          recorded.bounds.width,
        );
        expect(compacted.bounds.height).toBeLessThanOrEqual(
          recorded.bounds.height,
        );
      },
    );

    it.each([
      [
        "縦軸ちょうど",
        [
          [50, 70],
          [20, 70],
        ],
      ],
      [
        "縦軸をまたぐ",
        [
          [52, 70],
          [20, 70],
        ],
      ],
      [
        "横軸をまたぐ",
        [
          [30, 51],
          [30, 20],
        ],
      ],
      [
        "軸の交わる所",
        [
          [50, 50],
          [20, 80],
          [80, 20],
          [50, 10],
        ],
      ],
    ] as const)(
      "%s付箋があっても、記録で重なっていなかった付箋どうしを重ねない",
      (_, points) => {
        const board = mapBoard(points);
        expect(
          overlapping(layoutCompletedBoard(board, { compact: packing })),
        ).toEqual(overlapping(layoutCompletedBoard(board, { compact: false })));
      },
    );

    it.each([4, 12, 24])(
      "%s 枚でも、記録で重なっていなかった付箋どうしを重ねない",
      (count) => {
        const board = mapBoard(count);
        for (const pair of overlapping(
          layoutCompletedBoard(board, { compact: packing }),
        ))
          expect(
            overlapping(layoutCompletedBoard(board, { compact: false })),
          ).toContain(pair);
      },
    );

    it.each([
      [
        [
          [20, 70],
          [80, 70],
          [20, 90],
        ],
        ["n0", "n1"],
      ],
      [
        [
          [20, 70],
          [30, 40],
          [25, 55],
          [70, 80],
        ],
        ["n1"],
      ],
      [
        [
          [60, 60],
          [62, 75],
          [40, 30],
          [70, 20],
        ],
        ["n2", "n3"],
      ],
      [
        [
          [65, 55],
          [90, 70],
          [55, 90],
        ],
        ["n1", "n2"],
      ],
    ] as const)(
      "グループ外の付箋を、記録で入っていなかったグループの枠に入れない（%j）",
      (points, members) => {
        const board = mapBoard(points);
        board.groups = [{ id: "g", name: "まとまり", noteIds: [...members] }];
        expect(
          insideGroups(layoutCompletedBoard(board, { compact: packing })),
        ).toEqual(
          insideGroups(layoutCompletedBoard(board, { compact: false })),
        );
      },
    );

    it("グループのある多数の盤面でも、付箋どうしを重ねず、グループ外の付箋を枠に入れない", () => {
      for (let seed = 1; seed <= 200; seed += 1) {
        let state = seed;
        const random = () => {
          state = (state * 48271) % 2147483647;
          return state / 2147483647;
        };
        const count = 2 + Math.floor(random() * 20);
        const board = mapBoard(
          Array.from(
            { length: count },
            () =>
              [
                Math.round(random() * 20) * 5,
                Math.round(random() * 20) * 5,
              ] as const,
          ),
        );
        const ids = board.notes.map((n) => n.id);
        board.groups = [0, 1].map((g) => ({
          id: `g${g}`,
          name: `まとまり${g}`,
          noteIds: ids.filter(() => random() < 0.25),
        }));
        const recorded = layoutCompletedBoard(board, { compact: false });
        const compacted = layoutCompletedBoard(board, { compact: packing });
        for (const pair of overlapping(compacted))
          expect(overlapping(recorded)).toContain(pair);
        for (const inside of insideGroups(compacted))
          expect(insideGroups(recorded)).toContain(inside);
      }
    });

    it("空きを詰めても、付箋の本文・採用・グループは記録のまま", () => {
      const board = mapBoard(5);
      board.decisions = [{ phase: 3, noteId: "n2", content: "案2" }];
      board.groups = [{ id: "g", name: "まとまり", noteIds: ["n1", "n3"] }];
      const layout = layoutCompletedBoard(board, { compact: packing });
      expect(layout.notes.map((n) => n.note)).toEqual(
        [...board.notes].sort((a, b) => a.stackOrder - b.stackOrder),
      );
      expect(layout.notes.find((n) => n.adopted)?.note.id).toBe("n2");
      expect(layout.groups.map((g) => g.name)).toEqual(["まとまり"]);
    });
  });

  it("詰めない置き方（帯の小さな絵）は、2 軸マップの広さへそのまま写す", () => {
    const layout = layoutCompletedBoard(mapBoard([[95, 95]]), {
      compact: false,
    });
    expect(layout.notes[0].x).toBeGreaterThan(1000);
  });

  it("詰めない置き方（帯の小さな絵）は、軸の交わる所の周りを今までと同じ広さで見せる", () => {
    const layout = layoutCompletedBoard(mapBoard([[48, 52]]), {
      compact: false,
    });
    // 交わる所から 240 ずつ、余白 40、上に縦軸の名前 48、右に横軸の名前 200。
    expect(layout.bounds.width).toBe(240 * 2 + 40 * 2 + 200);
    expect(layout.bounds.height).toBe(240 * 2 + 40 * 2 + 48);
  });

  it("板の描き方は、書いた場所のまま置く", () => {
    const board = completedBoardFixture();
    const layout = layoutCompletedBoard(board);
    expect(layout.notes.map((n) => [n.x, n.y])).toEqual(
      board.notes.map((n) => [n.x, n.y]),
    );
  });
});
