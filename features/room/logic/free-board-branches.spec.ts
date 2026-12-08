import { describe, expect, it } from "vitest";
import { NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import { BOARD_BRANCH_GAP_X } from "@/contracts/board-branch";
import { FREE_BOARD_GAP } from "@/contracts/free-board-placement";
import {
  arrangeBranch,
  branchActionsFor,
  hiddenByCollapse,
} from "./free-board-branches";

const note = (id: string, x: number, y: number, content = "短い") => ({
  id,
  x,
  y,
  content,
  fontSize: 16,
});
const root = note("root", 0, 0);
const a = note("a", 500, 300);
const b = note("b", 900, 50);
const c = note("c", 100, 800);
const branches = [
  { parentId: "root", childId: "a" },
  { parentId: "a", childId: "b" },
  { parentId: "root", childId: "c" },
];

describe("branchActionsFor", () => {
  it("1 枚選ぶと伸ばせ、親があれば外せ、子があれば並べ直せる", () => {
    expect(branchActionsFor([root], branches)).toEqual({
      grow: "root",
      disconnect: null,
      arrange: "root",
      connect: null,
    });
    expect(branchActionsFor([b], branches)).toEqual({
      grow: "b",
      disconnect: "b",
      arrange: null,
      connect: null,
    });
  });

  it("2 枚選ぶと、左の付箋を親にしてつなげる。もうその向きでつながっていれば出さない", () => {
    expect(branchActionsFor([b, c], branches).connect).toEqual({
      parentId: "c",
      childId: "b",
    });
    expect(branchActionsFor([a, b], branches).connect).toBeNull();
    // 左の付箋が右の付箋の子孫だと輪になるので出さない。
    expect(
      branchActionsFor(
        [b, root].map((n) => ({ ...n })),
        [{ parentId: "b", childId: "root" }],
      ).connect,
    ).toBeNull();
  });

  it("3 枚以上選んだときは枝の操作を出さない", () => {
    expect(branchActionsFor([root, a, b], branches)).toEqual({
      grow: null,
      disconnect: null,
      arrange: null,
      connect: null,
    });
  });
});

describe("hiddenByCollapse", () => {
  it("たたんだ付箋の子孫を隠し、たたんだ付箋そのものは残す", () => {
    expect([...hiddenByCollapse(branches, new Set(["a"]))]).toEqual(["b"]);
    expect([...hiddenByCollapse(branches, new Set(["root"]))].sort()).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("arrangeBranch", () => {
  it("親は動かさず、子を親の右に上から順に、孫はその右に並べる", () => {
    const positions = arrangeBranch("root", [root, a, b, c], branches);
    const right = NOTE_WIDTH + BOARD_BRANCH_GAP_X;
    expect(positions).toEqual([
      { id: "a", x: right, y: 0 },
      { id: "b", x: right * 2, y: 0 },
      { id: "c", x: right, y: NOTE_HEIGHT + FREE_BOARD_GAP },
    ]);
  });

  it("子が多い枝の下に、次の枝の子を重ねずに置く", () => {
    const tall = [
      { parentId: "root", childId: "a" },
      { parentId: "a", childId: "b" },
      { parentId: "a", childId: "c" },
      { parentId: "root", childId: "d" },
    ];
    const d = note("d", 0, 1000);
    const positions = arrangeBranch("root", [root, a, b, c, d], tall);
    const dy = positions.find((p) => p.id === "d")?.y;
    expect(dy).toBe((NOTE_HEIGHT + FREE_BOARD_GAP) * 2);
  });
});
