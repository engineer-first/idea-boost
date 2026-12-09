import { describe, expect, it } from "vitest";
import { boardImageUndoFirst } from "./board-image-undo-order";

describe("元に戻すで、画面と付箋のどちらを先に戻すか", () => {
  it("戻せる操作のうち、画面のほうが新しければ画面を先に戻す", () => {
    expect(boardImageUndoFirst({ imageAt: 20, noteAt: 10 })).toBe(true);
  });

  it("付箋のほうが新しければ付箋を先に戻す", () => {
    expect(boardImageUndoFirst({ imageAt: 10, noteAt: 20 })).toBe(false);
  });

  it("付箋の側に戻せるものが無ければ画面を戻す", () => {
    expect(boardImageUndoFirst({ imageAt: 10, noteAt: null })).toBe(true);
  });

  it("画面の側に戻せるものが無ければ画面を戻さない", () => {
    expect(boardImageUndoFirst({ imageAt: null, noteAt: 10 })).toBe(false);
    expect(boardImageUndoFirst({ imageAt: null, noteAt: null })).toBe(false);
  });
});
