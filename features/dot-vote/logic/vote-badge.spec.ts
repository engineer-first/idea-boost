import { describe, expect, it } from "vitest";
import {
  chooseVoteBadgeCorner,
  VOTE_BADGE_HEIGHT,
  voteBadgeWidth,
  voteStickerJitter,
} from "./vote-badge";

describe("voteStickerJitter", () => {
  it("同じ付箋の同じ票には、呼ぶたびに同じ傾きとずれを返す", () => {
    expect(voteStickerJitter("note-1", 2)).toEqual(
      voteStickerJitter("note-1", 2),
    );
  });

  it("付箋や票の順番が変わると、傾きかずれが変わる", () => {
    const values = [
      voteStickerJitter("note-1", 0),
      voteStickerJitter("note-1", 1),
      voteStickerJitter("note-2", 0),
    ].map((jitter) => JSON.stringify(jitter));
    expect(new Set(values).size).toBe(3);
  });

  it("傾きは ±14 度、ずれは縦横 2px の内に収まる", () => {
    for (let index = 0; index < 50; index++) {
      const { rotate, dx, dy } = voteStickerJitter(`note-${index}`, index);
      expect(Math.abs(rotate)).toBeLessThanOrEqual(14);
      expect(Math.abs(dx)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(dy)).toBeLessThanOrEqual(2);
    }
  });
});

describe("voteBadgeWidth", () => {
  it("票が無ければ幅 0、票が増えるほど広がる", () => {
    expect(voteBadgeWidth({ subjective: 0, objective: 0 })).toBe(0);
    const one = voteBadgeWidth({ subjective: 1, objective: 0 });
    const three = voteBadgeWidth({ subjective: 3, objective: 0 });
    expect(three).toBeGreaterThan(one);
    expect(voteBadgeWidth({ subjective: 3, objective: 2 })).toBeGreaterThan(
      three,
    );
  });

  it("票が多くても札の幅は上限で止め、シールの重なりを詰める", () => {
    const three = voteBadgeWidth({ subjective: 3, objective: 0 });
    expect(voteBadgeWidth({ subjective: 9, objective: 0 })).toBe(three);
    // 2 種類とも多くても、付箋（幅 200px）の 6 割に収まる。
    expect(voteBadgeWidth({ subjective: 9, objective: 9 })).toBeLessThanOrEqual(
      120,
    );
  });
});

const note = { x: 0, y: 0, width: 200, height: 150 };
const badge = { width: 80, height: VOTE_BADGE_HEIGHT };

describe("chooseVoteBadgeCorner", () => {
  it("周りに付箋が無ければ右下に置く", () => {
    expect(chooseVoteBadgeCorner({ note, badge, others: [] })).toEqual({
      corner: "bottom-right",
      raised: false,
    });
  });

  it("右下に隣の付箋が掛かるときは、空いている左下へ移す", () => {
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        others: [{ x: 150, y: 140, width: 200, height: 150 }],
      }),
    ).toEqual({ corner: "bottom-left", raised: false });
  });

  it("下の 2 つの角が埋まっていれば、決定のはんこの無い右上・左上の順に移す", () => {
    const below = { x: -60, y: 140, width: 320, height: 150 };
    expect(chooseVoteBadgeCorner({ note, badge, others: [below] })).toEqual({
      corner: "top-right",
      raised: false,
    });
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        stampCorner: "top-right",
        others: [below],
      }),
    ).toEqual({ corner: "top-left", raised: false });
  });

  it("決定のはんこが右下に来るときは、右下が空いていても左下に置く", () => {
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        stampCorner: "bottom-right",
        others: [],
      }),
    ).toEqual({ corner: "bottom-left", raised: false });
  });

  it("ほかの付箋の札に掛かる角や、札と札の間が詰まる角は避ける", () => {
    // 右下の札のすぐ右（隙間 2px）に隣の札がある。
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        others: [],
        badges: [{ x: 210, y: 142, width: 60, height: VOTE_BADGE_HEIGHT }],
      }),
    ).toEqual({ corner: "bottom-left", raised: false });
  });

  it("どの角も付箋に掛かるときは、札に掛からない角を選んで縁取る", () => {
    const around = { x: -100, y: -100, width: 400, height: 350 };
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        others: [around],
        badges: [{ x: 150, y: 142, width: 60, height: VOTE_BADGE_HEIGHT }],
      }),
    ).toEqual({ corner: "bottom-left", raised: true });
  });

  it("どの角も付箋に掛かるときは、隣の付箋の本文の頭（上の端）に掛からない角を選ぶ", () => {
    // 上の付箋は下の端だけが掛かり、下の付箋は上の端（本文の 1 行目）が掛かる。
    const above = { x: -20, y: -140, width: 240, height: 150 };
    const below = { x: -20, y: 140, width: 240, height: 150 };
    expect(
      chooseVoteBadgeCorner({ note, badge, others: [above, below] }),
    ).toEqual({ corner: "top-right", raised: true });
  });

  it("どの角も付箋と札に掛かるときは、はんこの無い最初の角に縁取って置く", () => {
    const around = { x: -100, y: -100, width: 400, height: 350 };
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        stampCorner: "bottom-right",
        others: [around],
        badges: [around],
      }),
    ).toEqual({ corner: "bottom-left", raised: true });
  });
});
