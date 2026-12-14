import { describe, expect, it } from "vitest";
import { voteBadgePlacementsOnBoard } from "./vote-badge-placement";

type TestNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
  votes: number;
  z: number;
  stamp?: "bottom-right" | "top-right";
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

  it("決定のはんこが右下の付箋は、隣が無くても左下に貼る", () => {
    expect(
      placements([make("a", 0, 0, { stamp: "bottom-right" })]).get("a"),
    ).toEqual({ placement: { corner: "bottom-left", raised: false } });
  });

  it("どの角も隣の付箋に掛かるときは、縁取って前に描き、付箋の重なり順は変えない", () => {
    const covered = make("a", 0, 0, { z: 1 });
    // 上下に付箋を並べて四つの角を塞ぐ。
    const above = make("b", -20, -100, { votes: 0, z: 4 });
    const below = make("c", -20, 100, { votes: 0, z: 6 });
    // 下の付箋の本文の頭を隠さないよう、上の付箋の下の端に掛かる右上を選ぶ。
    expect(placements([covered, above, below]).get("a")).toEqual({
      placement: { corner: "top-right", raised: true },
    });
  });

  it("隣の付箋の札と重なる角や、接するほど近い角は避ける", () => {
    // a の右下と b の左下が隙間 10px で向かい合う。b の右下は c に塞がれている。
    const a = make("a", 0, 0, { z: 2 });
    const b = make("b", 210, 0, { z: 1 });
    const c = make("c", 380, 140, { votes: 0, z: 3 });
    const result = placements([a, b, c]);
    expect(result.get("a")?.placement.corner).toBe("bottom-right");
    expect(result.get("b")?.placement).toEqual({
      corner: "top-right",
      raised: false,
    });
  });

  it("前の付箋の札から先に角を選ぶ", () => {
    const back = make("back", 210, 0, { z: 1 });
    const front = make("front", 0, 0, { z: 2 });
    const blocker = make("c", 380, 140, { votes: 0, z: 3 });
    const result = placements([back, front, blocker]);
    expect(result.get("front")?.placement.corner).toBe("bottom-right");
    expect(result.get("back")?.placement.corner).toBe("top-right");
  });
  it("ほかの付箋の札は、決定した付箋のはんこと広げた紙面に掛かる角を避ける", () => {
    // n の左上は、右上にはんこを押した決定の付箋 d のはんこに掛かる。下と右上は別の付箋で塞ぐ。
    const decided = make("d", 0, 0, { votes: 0, z: 9, stamp: "top-right" });
    const n = make("n", 230, 0, { z: 1 });
    const below = make("b", 210, 140, { votes: 0, z: 2 });
    const aboveRight = make("c", 420, -140, { votes: 0, z: 3 });
    expect(placements([decided, n, below, aboveRight]).get("n")).toEqual({
      placement: { corner: "top-right", raised: true },
    });
  });
});
