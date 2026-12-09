import { describe, expect, it } from "vitest";
import {
  boardImageUndoFirst,
  forgetLastUndoSide,
} from "./board-image-undo-order";

describe("元に戻すで、画面と付箋のどちらを先に戻すか", () => {
  it("画面の操作のほうが新しければ画面を先に戻す", () => {
    expect(
      boardImageUndoFirst({
        order: ["note", "image"],
        imageCanUndo: true,
        noteCanUndo: true,
      }),
    ).toBe(true);
  });

  it("付箋の操作のほうが新しければ付箋を先に戻す", () => {
    expect(
      boardImageUndoFirst({
        order: ["image", "note"],
        imageCanUndo: true,
        noteCanUndo: true,
      }),
    ).toBe(false);
  });

  it("付箋・画面・付箋の順にしたら、付箋・画面・付箋の順に戻す", () => {
    let order: ("note" | "image")[] = ["note", "image", "note"];
    const steps: string[] = [];
    for (let i = 0; i < 3; i++) {
      const side = boardImageUndoFirst({
        order,
        imageCanUndo: order.includes("image"),
        noteCanUndo: order.includes("note"),
      })
        ? "image"
        : "note";
      steps.push(side);
      order = forgetLastUndoSide(order, side);
    }
    expect(steps).toEqual(["note", "image", "note"]);
  });

  it("戻せなくなった側（30 分を過ぎた・ほかの人が変えた）は飛ばす", () => {
    expect(
      boardImageUndoFirst({
        order: ["image", "note"],
        imageCanUndo: true,
        noteCanUndo: false,
      }),
    ).toBe(true);
  });

  it("画面の側に戻すものが無ければ画面を戻さない", () => {
    expect(
      boardImageUndoFirst({
        order: ["image"],
        imageCanUndo: false,
        noteCanUndo: false,
      }),
    ).toBe(false);
  });

  it("並びに無くても、付箋の側に戻すものが無ければ画面を戻す", () => {
    expect(
      boardImageUndoFirst({
        order: [],
        imageCanUndo: true,
        noteCanUndo: false,
      }),
    ).toBe(true);
  });
});
