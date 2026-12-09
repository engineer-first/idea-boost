import { describe, expect, it } from "vitest";
import { boardImageUndoFirst } from "./board-image-undo-order";

describe("元に戻すで、画面と付箋のどちらを先に戻すか", () => {
  it("画面の操作のほうが新しければ画面を先に戻す", () => {
    expect(
      boardImageUndoFirst({
        imageCanUndo: true,
        imageAt: 20,
        noteAt: 10,
        noteCanUndo: true,
      }),
    ).toBe(true);
  });

  it("付箋の操作のほうが新しければ付箋を先に戻す", () => {
    expect(
      boardImageUndoFirst({
        imageCanUndo: true,
        imageAt: 10,
        noteAt: 20,
        noteCanUndo: true,
      }),
    ).toBe(false);
  });

  it("付箋を戻して付箋の側に戻すものが無くなったら、古い画面の操作も戻せる", () => {
    expect(
      boardImageUndoFirst({
        imageCanUndo: true,
        imageAt: 10,
        noteAt: 30,
        noteCanUndo: false,
      }),
    ).toBe(true);
  });

  it("画面の側に戻すものが無ければ画面を戻さない", () => {
    expect(
      boardImageUndoFirst({
        imageCanUndo: false,
        imageAt: 30,
        noteAt: 10,
        noteCanUndo: false,
      }),
    ).toBe(false);
  });
});
