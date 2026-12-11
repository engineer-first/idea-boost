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
    expect(result?.liftZIndex).toBe(7);
  });

  it("後ろの付箋にだけ掛かる角があれば、付箋は引き上げない", () => {
    const front = make("a", 0, 0, { z: 5 });
    const above = make("b", -20, -100, { votes: 0, z: 1 });
    const below = make("c", -20, 100, { votes: 0, z: 2 });
    const result = placements([front, above, below]).get("a");
    expect(result?.placement.raised).toBe(true);
    expect(result?.liftZIndex).toBeUndefined();
  });

  it("引き上げられない付箋と、上限のせいで掛かる付箋より前に出られない付箋は引き上げない", () => {
    const covered = make("a", 0, 0, { z: 1 });
    const above = make("b", -20, -100, { votes: 0, z: 4 });
    const below = make("c", -20, 100, { votes: 0, z: 6 });
    const notes = [covered, above, below];
    const options = {
      noteStyle: "sticky" as const,
      countsOf: (note: TestNote) =>
        note.votes === 0 ? null : { subjective: note.votes, objective: 0 },
      zIndexOf: (note: TestNote) => note.z,
      stampCornerOf: () => undefined,
    };
    expect(
      voteBadgePlacementsOnBoard(notes, {
        ...options,
        canLift: () => false,
      }).get("a")?.liftZIndex,
    ).toBeUndefined();
    expect(
      voteBadgePlacementsOnBoard(notes, { ...options, maxLiftZIndex: 6 }).get(
        "a",
      )?.liftZIndex,
    ).toBeUndefined();
    expect(
      voteBadgePlacementsOnBoard(notes, { ...options, maxLiftZIndex: 7 }).get(
        "a",
      )?.liftZIndex,
    ).toBe(7);
  });

  it("引き上げた付箋は、ほかの付箋の札にとっても前の付箋として扱う", () => {
    // a は上下を前の付箋に塞がれて引き上げられる。b の左の角は a にだけ掛かるので、
    // 引き上げ前なら「後ろにだけ掛かる角」だが、a を引き上げた後は前の付箋になる。
    const a = make("a", 0, 0, { z: 1 });
    const aboveA = make("above-a", -20, -100, { votes: 0, z: 4 });
    const belowA = make("below-a", -20, 100, { votes: 0, z: 6 });
    const b = make("b", 190, 0, { z: 5 });
    const aboveRight = make("above-right", 340, -100, { votes: 0, z: 8 });
    const belowRight = make("below-right", 340, 100, { votes: 0, z: 8 });
    const result = placements([a, aboveA, belowA, b, aboveRight, belowRight]);
    expect(result.get("a")?.liftZIndex).toBe(7);
    expect(result.get("b")?.liftZIndex).toBe(9);
  });
});
