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
  it("票が無ければ幅 0、票が増えるほど広がり、11 票目からはシールを増やさない", () => {
    expect(voteBadgeWidth({ subjective: 0, objective: 0 })).toBe(0);
    const one = voteBadgeWidth({ subjective: 1, objective: 0 });
    const three = voteBadgeWidth({ subjective: 3, objective: 0 });
    expect(three).toBeGreaterThan(one);
    expect(voteBadgeWidth({ subjective: 12, objective: 0 })).toBe(
      voteBadgeWidth({ subjective: 11, objective: 0 }),
    );
    expect(voteBadgeWidth({ subjective: 3, objective: 2 })).toBeGreaterThan(
      three,
    );
  });
});

const note = { x: 0, y: 0, width: 200, height: 150 };
const badge = { width: 80, height: VOTE_BADGE_HEIGHT };

describe("chooseVoteBadgeCorner", () => {
  it("周りに付箋が無ければ右下に置く", () => {
    expect(
      chooseVoteBadgeCorner({ note, badge, stackOrder: 1, others: [] }),
    ).toEqual({ corner: "bottom-right", raised: false });
  });

  it("右下に隣の付箋が掛かるときは、空いている左下へ移す", () => {
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        stackOrder: 1,
        others: [
          { rect: { x: 150, y: 140, width: 200, height: 150 }, stackOrder: 2 },
        ],
      }),
    ).toEqual({ corner: "bottom-left", raised: false });
  });

  it("下の 2 つの角が埋まっていれば、決定のはんこの無い右上・左上の順に移す", () => {
    const below = {
      rect: { x: -60, y: 140, width: 320, height: 150 },
      stackOrder: 2,
    };
    expect(
      chooseVoteBadgeCorner({ note, badge, stackOrder: 1, others: [below] }),
    ).toEqual({ corner: "top-right", raised: false });
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        stackOrder: 1,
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
        stackOrder: 1,
        stampCorner: "bottom-right",
        others: [],
      }),
    ).toEqual({ corner: "bottom-left", raised: false });
  });

  it("どの角も空いていなければ、後ろの付箋にだけ掛かる角を選び、縁取って前に出す", () => {
    const around = (stackOrder: number) => ({
      rect: { x: -100, y: -100, width: 400, height: 350 },
      stackOrder,
    });
    // 右下だけは手前の付箋に掛かる。左下は後ろの付箋にだけ掛かる。
    const frontAtBottomRight = {
      rect: { x: 150, y: 140, width: 100, height: 40 },
      stackOrder: 9,
    };
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        stackOrder: 5,
        others: [around(1), frontAtBottomRight],
      }),
    ).toEqual({ corner: "bottom-left", raised: true });
  });

  it("どの角も手前の付箋に掛かるときは、はんこの無い最初の角に縁取って置き、掛かる付箋の重なり順を返す", () => {
    expect(
      chooseVoteBadgeCorner({
        note,
        badge,
        stackOrder: 1,
        others: [
          {
            rect: { x: -100, y: -100, width: 400, height: 350 },
            stackOrder: 2,
          },
          {
            rect: { x: 150, y: 140, width: 100, height: 100 },
            stackOrder: 5,
          },
        ],
      }),
    ).toEqual({ corner: "bottom-right", raised: true, liftAbove: 5 });
  });
});
