import { describe, expect, it } from "vitest";
import { VOTE_BADGE_STAMP_SHIFT } from "@/features/dot-vote";
import { voteBadgePlacementsOnBoard } from "./vote-badge-placement";

type TestNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
  votes: number;
  z: number;
  stamp?: "bottom-right" | "top-right" | "top-left";
};

const make = (
  id: string,
  x: number,
  y: number,
  options: Partial<TestNote> = {},
): TestNote => ({
  id,
  x,
  y,
  content: "見本",
  fontSize: 16,
  votes: 1,
  z: 1,
  ...options,
});

const placements = (notes: TestNote[]) =>
  voteBadgePlacementsOnBoard(notes, {
    noteStyle: "sticky",
    countsOf: (note) =>
      note.votes === 0 ? null : { subjective: note.votes, objective: 0 },
    zIndexOf: (note) => note.z,
    stampCornerOf: (note) => note.stamp,
  });

describe("voteBadgePlacementsOnBoard", () => {
  it("票の無い付箋には札の置き場所を返さない", () => {
    expect(placements([make("a", 0, 0, { votes: 0 })]).has("a")).toBe(false);
  });

  it("離れた付箋の札は、どれも右下にずらさず貼る", () => {
    const result = placements([make("a", 0, 0), make("b", 400, 300)]);
    expect(result.get("a")).toEqual({
      placement: { shift: 0, raised: false },
    });
    expect(result.get("b")).toEqual({
      placement: { shift: 0, raised: false },
    });
  });

  it("決定のはんこが右下の付箋は、右下のまま、はんこの左へずらして貼る", () => {
    expect(
      placements([make("a", 0, 0, { stamp: "bottom-right" })]).get("a"),
    ).toEqual({ placement: { shift: VOTE_BADGE_STAMP_SHIFT, raised: false } });
  });

  it("上下左右を付箋に囲まれて詰まっていても、札は右下のままにし、縁取って前に描く", () => {
    const covered = make("a", 0, 0, { z: 1 });
    const above = make("b", -20, -100, { votes: 0, z: 4 });
    const below = make("c", -20, 100, { votes: 0, z: 6 });
    expect(placements([covered, above, below]).get("a")).toEqual({
      placement: { shift: 0, raised: true },
    });
  });

  it("縦に詰めて並べた付箋の札は、どれも右下にそろい、下の付箋に掛かる札だけ縁取る", () => {
    // 付箋の高さより狭い間隔で縦に 3 枚。下に付箋のある 2 枚は、札が下の付箋の上の端に掛かる。
    const notes = [
      make("top", 0, 0),
      make("middle", 0, 160),
      make("bottom", 0, 320),
    ];
    const result = placements(notes);
    expect(
      [...result.values()].map(({ placement }) => placement.shift),
    ).toEqual([0, 0, 0]);
    expect(result.get("top")?.placement.raised).toBe(true);
    expect(result.get("middle")?.placement.raised).toBe(true);
    expect(result.get("bottom")?.placement.raised).toBe(false);
  });

  it("ほぼ同じ位置に重なった付箋は、前の付箋の札を右下に置き、後ろの付箋の札を左へずらして重ねない", () => {
    const back = make("back", 10, 4, { z: 1 });
    const front = make("front", 0, 0, { z: 2 });
    const result = placements([back, front]);
    expect(result.get("front")?.placement.shift).toBe(0);
    expect(result.get("back")?.placement.shift).toBeGreaterThan(0);
  });

  it("ほかの付箋の札は、決定した付箋のはんこに重ねず、左へずらす", () => {
    // n の右下の札が、右隣で決定した付箋 d の左上のはんこに掛かる。
    const decided = make("d", 230, 150, { votes: 0, z: 9, stamp: "top-left" });
    const n = make("n", 0, 0, { z: 1 });
    const placement = placements([decided, n]).get("n")?.placement;
    expect(placement?.shift).toBeGreaterThan(0);
  });

  it("同じ並びは、盤面のどこ（負の座標や半端な座標）に置いても、札を同じ整数の幅だけずらす", () => {
    const shiftAt = (dx: number) => {
      const decided = make("d", 230 + dx, 150, {
        votes: 0,
        z: 9,
        stamp: "top-left",
      });
      const n = make("n", dx, 0, { z: 1 });
      return placements([decided, n]).get("n")?.placement.shift;
    };
    const expected = shiftAt(0);
    expect(expected).toBeGreaterThan(0);
    expect(Number.isInteger(expected)).toBe(true);
    for (let dx = -900; dx <= 100; dx += 7) {
      expect([dx, shiftAt(dx)]).toEqual([dx, expected]);
      expect([dx + 0.3, shiftAt(dx + 0.3)]).toEqual([dx + 0.3, expected]);
    }
  });
});
