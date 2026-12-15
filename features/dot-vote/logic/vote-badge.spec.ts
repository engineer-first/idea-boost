import { describe, expect, it } from "vitest";
import {
  placeVoteBadge,
  VOTE_BADGE_HEIGHT,
  VOTE_BADGE_STAMP_SHIFT,
  voteBadgeRect,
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

describe("placeVoteBadge", () => {
  // 右下の札は x 128〜208、y 142〜170 に来る（付箋の右へ 8px、下へ 20px はみ出す）。
  it("周りに付箋が無ければ、右下にずらさず置く", () => {
    expect(placeVoteBadge({ note, badge, others: [] })).toEqual({
      shift: 0,
      drop: 0,
      raised: false,
    });
    expect(voteBadgeRect(note, badge)).toEqual({
      x: 128,
      y: 142,
      width: 80,
      height: VOTE_BADGE_HEIGHT,
    });
  });

  it.each([
    ["右下に掛かる隣の付箋", { x: 150, y: 140, width: 200, height: 150 }],
    ["下の辺の全体に掛かる付箋", { x: -60, y: 140, width: 320, height: 150 }],
    ["四方を覆う付箋", { x: -100, y: -100, width: 400, height: 350 }],
  ])(
    "%sがあっても右下のままにし、ずらさずに縁取って前に出す",
    (_label, other) => {
      expect(placeVoteBadge({ note, badge, others: [other] })).toEqual({
        shift: 0,
        drop: 0,
        raised: true,
      });
    },
  );

  it("ほかの付箋の札に掛かるときは、下の辺に沿って、札と札の間が空く所まで左へずらす", () => {
    // 右下の札のすぐ右（隙間 2px）に隣の札がある。間を 4px 空けるには 2px ずらす。
    expect(
      placeVoteBadge({
        note,
        badge,
        others: [],
        badges: [{ x: 210, y: 142, width: 60, height: VOTE_BADGE_HEIGHT }],
      }),
    ).toEqual({ shift: 2, drop: 0, raised: false });
    // 右下の札に重なる札（x 150〜210）の左へ出るには、208 - (150 - 4) = 62px ずらす。
    expect(
      placeVoteBadge({
        note,
        badge,
        others: [],
        badges: [{ x: 150, y: 142, width: 60, height: VOTE_BADGE_HEIGHT }],
      }),
    ).toEqual({ shift: 62, drop: 0, raised: false });
  });

  it("ずらした先にも札があれば、さらに左の空いている所までずらす", () => {
    expect(
      placeVoteBadge({
        note,
        badge,
        others: [],
        badges: [
          { x: 190, y: 142, width: 30, height: VOTE_BADGE_HEIGHT },
          { x: 150, y: 142, width: 30, height: VOTE_BADGE_HEIGHT },
        ],
      }),
    ).toEqual({ shift: 62, drop: 0, raised: false });
  });

  it("左下の端までずらしても札を避けられないときは、右下のまま、その札のすぐ下へ送る", () => {
    expect(
      placeVoteBadge({
        note,
        badge,
        others: [],
        badges: [{ x: -100, y: 142, width: 400, height: VOTE_BADGE_HEIGHT }],
      }),
    ).toEqual({ shift: 0, drop: 32, raised: false });
  });

  it("決定のはんこが右下に来る付箋は、はんこの左へずらし、上の角へは移さない", () => {
    expect(
      placeVoteBadge({ note, badge, others: [], stampCorner: "bottom-right" }),
    ).toEqual({ shift: VOTE_BADGE_STAMP_SHIFT, drop: 0, raised: false });
    expect(
      voteBadgeRect(note, badge, { shift: VOTE_BADGE_STAMP_SHIFT }).y,
    ).toBe(142);
  });

  it("札より幅の狭い付箋でも、右下の決定のはんこは避けて、その左へずらす", () => {
    expect(
      placeVoteBadge({
        note: { x: 0, y: 0, width: 96, height: 60 },
        badge: { width: 98, height: VOTE_BADGE_HEIGHT },
        others: [],
        stampCorner: "bottom-right",
      }).shift,
    ).toBe(VOTE_BADGE_STAMP_SHIFT);
  });

  it("ずらした先で隣の付箋に掛かるときも、縁取って前に出す", () => {
    expect(
      placeVoteBadge({
        note,
        badge,
        others: [{ x: -200, y: 160, width: 300, height: 150 }],
        badges: [{ x: 150, y: 142, width: 60, height: VOTE_BADGE_HEIGHT }],
      }),
    ).toEqual({ shift: 62, drop: 0, raised: true });
  });
});
