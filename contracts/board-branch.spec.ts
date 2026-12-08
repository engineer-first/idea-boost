import { describe, expect, it } from "vitest";
import {
  ancestorsOf,
  type BoardBranch,
  descendantsOf,
  wouldCreateCycle,
} from "./board-branch";

const [a, b, c, d] = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
  "44444444-4444-4444-8444-444444444444",
];
const tree: BoardBranch[] = [
  { parentId: a, childId: b },
  { parentId: b, childId: c },
  { parentId: a, childId: d },
];

describe("フリーボードの枝の木", () => {
  it("先祖は近い順、子孫は浅い順に返す", () => {
    expect(ancestorsOf(tree, c)).toEqual([b, a]);
    expect(descendantsOf(tree, a)).toEqual([b, d, c]);
    expect(descendantsOf(tree, c)).toEqual([]);
  });

  it("子孫を親にするつなぎ方と、自分自身へのつなぎ方は輪になる", () => {
    expect(wouldCreateCycle(tree, c, a)).toBe(true);
    expect(wouldCreateCycle(tree, a, a)).toBe(true);
    expect(wouldCreateCycle(tree, d, c)).toBe(false);
  });

  it("壊れた輪が残っていても、たどるのは止まる", () => {
    const loop: BoardBranch[] = [
      { parentId: a, childId: b },
      { parentId: b, childId: a },
    ];
    expect(ancestorsOf(loop, a)).toEqual([b]);
    expect(descendantsOf(loop, a)).toEqual([b]);
  });
});
