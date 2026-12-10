import { describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "@/contracts/board";
import { BOARD_BRANCH_GAP_X, type BoardBranch } from "@/contracts/board-branch";
import { branchDraftFor, branchNavigationTarget } from "./branch-keyboard";

const note = (id: string, x: number, y: number) => ({
  id,
  x,
  y,
  content: id,
  fontSize: 16,
});

// 真ん中 → 子 a・b・c（上から）、a → 孫 a1。離れた所に枝の無い z。
const notes = [
  note("root", 0, 0),
  note("a", 300, -200),
  note("b", 300, 0),
  note("c", 300, 200),
  note("a1", 600, -200),
  note("z", 0, 900),
];
const branches: BoardBranch[] = [
  { parentId: "root", childId: "b" },
  { parentId: "root", childId: "a" },
  { parentId: "root", childId: "c" },
  { parentId: "a", childId: "a1" },
];

describe("branchNavigationTarget", () => {
  it("← は親、→ はいちばん上の子へ移る", () => {
    expect(branchNavigationTarget("a1", "ArrowLeft", notes, branches)).toBe(
      "a",
    );
    expect(branchNavigationTarget("root", "ArrowRight", notes, branches)).toBe(
      "a",
    );
  });

  it("↑・↓ は同じ親の兄弟を上下の順にたどる", () => {
    expect(branchNavigationTarget("b", "ArrowUp", notes, branches)).toBe("a");
    expect(branchNavigationTarget("b", "ArrowDown", notes, branches)).toBe("c");
  });

  it("枝の先が無い向きは、その向きにある近い付箋へ移る", () => {
    expect(branchNavigationTarget("root", "ArrowDown", notes, branches)).toBe(
      "z",
    );
    expect(branchNavigationTarget("c", "ArrowDown", notes, branches)).toBe("z");
  });

  it("その向きに何も無ければ動かない", () => {
    expect(
      branchNavigationTarget("root", "ArrowLeft", notes, branches),
    ).toBeNull();
  });
});

describe("branchDraftFor", () => {
  it("子は親の右の、ほかの付箋と重ならない所に置く（サーバーが置く所と同じ）", () => {
    expect(branchDraftFor("child", "a", notes, branches)).toEqual({
      parentId: "a",
      x: 300 + NOTE_WIDTH + BOARD_BRANCH_GAP_X,
      y: expect.any(Number),
    });
    const draft = branchDraftFor("child", "a", notes, branches);
    // 孫 a1 と重ならず、その下へずれる。
    expect(draft?.y).toBeGreaterThan(-200);
  });

  it("兄弟は同じ親の子として置く。親の無い付箋では子にする", () => {
    expect(branchDraftFor("sibling", "b", notes, branches)?.parentId).toBe(
      "root",
    );
    expect(branchDraftFor("sibling", "root", notes, branches)?.parentId).toBe(
      "root",
    );
  });

  it("板に無い付箋からは作らない", () => {
    expect(branchDraftFor("child", "missing", notes, branches)).toBeNull();
  });
});
