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
  stamp?: "bottom-right";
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

  it("どの角も前の付箋に掛かるときだけ、付箋を掛かる付箋より前に引き上げる", () => {
    const covered = make("a", 0, 0, { z: 1 });
    // 四隅を覆う大きな前の付箋の代わりに、前の付箋を上下に並べて四つの角を塞ぐ。
    const above = make("b", -20, -100, { votes: 0, z: 4 });
    const below = make("c", -20, 100, { votes: 0, z: 6 });
    const result = placements([covered, above, below]).get("a");
    expect(result?.placement.raised).toBe(true);
    expect(result?.liftZIndex).toBeGreaterThan(4);
  });

  it("後ろの付箋にだけ掛かる角があれば、付箋は引き上げない", () => {
    const front = make("a", 0, 0, { z: 5 });
    const above = make("b", -20, -100, { votes: 0, z: 1 });
    const below = make("c", -20, 100, { votes: 0, z: 2 });
    const result = placements([front, above, below]).get("a");
    expect(result?.placement.raised).toBe(true);
    expect(result?.liftZIndex).toBeUndefined();
  });
});
