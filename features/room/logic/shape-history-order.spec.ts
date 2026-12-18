import { describe, expect, it } from "vitest";
import { pickRedo } from "./shape-history-order";

describe("図形とほかの操作のやり直しの順", () => {
  it("戻した順の逆に、新しく戻したほうからやり直す", () => {
    // 付箋の移動 n1 を戻す → 図形を戻す（t=20）→ 付箋の移動 n2 を戻す。
    const base = { shapeRedoAt: 20, latestOtherUndoAt: 5, otherCanRedo: true };
    expect(pickRedo({ ...base, sources: ["other", "shape", "other"] })).toBe(
      "other",
    );
    expect(pickRedo({ ...base, sources: ["other", "shape"] })).toBe("shape");
    expect(pickRedo({ ...base, shapeRedoAt: null, sources: ["other"] })).toBe(
      "other",
    );
  });

  it("図形を戻した後にほかの操作を新しくしたら、図形はやり直さない", () => {
    expect(
      pickRedo({
        sources: ["shape"],
        shapeRedoAt: 20,
        latestOtherUndoAt: 30,
        otherCanRedo: false,
      }),
    ).toBe(null);
  });

  it("やり直せない側の記録は飛ばす", () => {
    expect(
      pickRedo({
        sources: ["shape", "other"],
        shapeRedoAt: 20,
        latestOtherUndoAt: 5,
        otherCanRedo: false,
      }),
    ).toBe("shape");
    expect(
      pickRedo({
        sources: [],
        shapeRedoAt: 20,
        latestOtherUndoAt: 5,
        otherCanRedo: false,
      }),
    ).toBe("shape");
  });
});
