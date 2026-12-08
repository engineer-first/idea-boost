import { describe, expect, it } from "vitest";
import { NOTE_HEIGHT, NOTE_WIDTH } from "./board";
import {
  ancestorsOf,
  BOARD_BRANCH_GAP_X,
  type BoardBranch,
  descendantsOf,
  placeBranchChild,
  wouldCreateCycle,
} from "./board-branch";
import { FREE_BOARD_GAP } from "./free-board-placement";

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

describe("placeBranchChild", () => {
  const parent = { x: 0, y: 0 };
  const x = NOTE_WIDTH + BOARD_BRANCH_GAP_X;
  it("親の右の、親と同じ高さに置く", () => {
    expect(placeBranchChild(parent, [parent])).toEqual({ x, y: 0 });
  });
  it("右にある付箋（前に伸ばした子やほかの付箋）と重ならない所まで下へずらす", () => {
    const tall = { x, y: 0, height: NOTE_HEIGHT * 2 };
    expect(placeBranchChild(parent, [parent, tall])).toEqual({
      x,
      y: NOTE_HEIGHT * 2 + FREE_BOARD_GAP,
    });
  });
});
