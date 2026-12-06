import { describe, expect, it } from "vitest";
import { dragTowardCenter } from "./note-move-drag.mts";

const plane = { x: 100, y: 100, width: 1000, height: 600 };
const note = (x: number, y: number) => ({ x, y, width: 160, height: 100 });

describe("2軸マップで付箋を動かす向きを決める", () => {
  it("マップの下端の近くの付箋は上へ動かし、端で止まる移動を測らない", () => {
    expect(dragTowardCenter(note(300, 590), plane, { dx: 30, dy: 20 })).toEqual(
      { dx: 30, dy: -20 },
    );
  });
  it("マップの右上の付箋は左下へ動かす", () => {
    expect(dragTowardCenter(note(900, 110), plane, { dx: 30, dy: 20 })).toEqual(
      { dx: -30, dy: 20 },
    );
  });
  it("マップが無い（読めない）ときは、指定した向きのまま動かす", () => {
    expect(dragTowardCenter(note(900, 590), null, { dx: -30, dy: 20 })).toEqual(
      { dx: -30, dy: 20 },
    );
  });
});
