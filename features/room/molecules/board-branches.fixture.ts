import { NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import type { BoardBranch } from "@/contracts/board-branch";
import type { BranchNote } from "./board-branches";

// 親 1 枚と、その右に子 2 枚、子の右に孫 1 枚。
export const branchNotesFixture: BranchNote[] = [
  { id: "root", x: 16, y: 120, width: NOTE_WIDTH, height: NOTE_HEIGHT },
  {
    id: "a",
    x: 16 + NOTE_WIDTH + 72,
    y: 16,
    width: NOTE_WIDTH,
    height: NOTE_HEIGHT,
  },
  {
    id: "b",
    x: 16 + NOTE_WIDTH + 72,
    y: 224,
    width: NOTE_WIDTH,
    height: NOTE_HEIGHT,
  },
  {
    id: "c",
    x: 16 + (NOTE_WIDTH + 72) * 2,
    y: 16,
    width: NOTE_WIDTH,
    height: NOTE_HEIGHT,
  },
];

export const branchesFixture: BoardBranch[] = [
  { parentId: "root", childId: "a" },
  { parentId: "root", childId: "b" },
  { parentId: "a", childId: "c" },
];

export const branchNoteLabels: Record<string, string> = {
  root: "文化祭の出し物",
  a: "食べ物",
  b: "展示",
  c: "焼きそば",
};
