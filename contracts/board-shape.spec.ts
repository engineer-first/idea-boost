import { describe, expect, it } from "vitest";
import {
  BOARD_TEXT_MAX_LENGTH,
  BoardShapeDraftSchema,
  BoardShapeSchema,
  BoardShapeUpdateSchema,
  sortBoardShapes,
  toBoardShapeUpdate,
} from "./board-shape";
import { buildBoxShape, buildTextShape } from "./board-shape.fixture";

const id = "11111111-1111-4111-8111-111111111111";
const box = {
  id,
  kind: "rect",
  color: "blue",
  opacity: 100,
  x: 10,
  y: 20,
  width: 120,
  height: 80,
  fill: "light",
};
const line = {
  id,
  kind: "arrow",
  color: "red",
  opacity: 50,
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 40,
};
const text = {
  id,
  kind: "text",
  color: "black",
  opacity: 75,
  x: 0,
  y: 0,
  text: "ログイン\n画面",
  size: "l",
};

describe("フリーボードの図形・線・文字", () => {
  it("四角・丸・三角・線・矢印・文字を受ける", () => {
    for (const kind of ["rect", "ellipse", "triangle"])
      expect(BoardShapeDraftSchema.parse({ ...box, kind })).toMatchObject({
        kind,
      });
    for (const kind of ["line", "arrow"])
      expect(BoardShapeDraftSchema.parse({ ...line, kind })).toMatchObject({
        kind,
      });
    expect(BoardShapeDraftSchema.parse(text)).toEqual(text);
  });

  it("座標と大きさは小数 1 桁に丸める", () => {
    expect(
      BoardShapeDraftSchema.parse({ ...box, x: 1.234, width: 10.06 }),
    ).toMatchObject({ x: 1.2, width: 10.1 });
  });

  it.each([
    ["知らない種類", box, { kind: "star" }],
    ["知らない色", box, { color: "pink" }],
    ["4 段にない透明度", box, { opacity: 60 }],
    ["知らない塗り", box, { fill: "solid" }],
    ["幅が 0", box, { width: 0 }],
    ["盤面の外", line, { x2: 2_000_000 }],
    ["空白だけの文字", text, { text: "  \n " }],
    ["長すぎる文字", text, { text: "あ".repeat(BOARD_TEXT_MAX_LENGTH + 1) }],
    ["知らない大きさ", text, { size: "xl" }],
    ["文字に塗り", text, { fill: "light" }],
    ["線に幅", line, { width: 10 }],
    ["置いた人を名乗る", box, { authorId: id }],
    ["重なり順を送る", box, { z: 3 }],
  ])("%s の物は置けない", (_label, base, patch) => {
    expect(BoardShapeDraftSchema.safeParse({ ...base, ...patch }).success).toBe(
      false,
    );
  });

  it("書き換えは重なり順を持ち、置いた人は持たない", () => {
    expect(BoardShapeUpdateSchema.safeParse({ ...box, z: 3 }).success).toBe(
      true,
    );
    expect(BoardShapeUpdateSchema.safeParse(box).success).toBe(false);
    expect(
      BoardShapeUpdateSchema.safeParse({ ...box, z: 3, authorId: id }).success,
    ).toBe(false);
  });

  it("板の物から書き換えの形を作ると、置いた人を外す", () => {
    const shape = buildBoxShape();
    const update = toBoardShapeUpdate(shape);
    expect(update).not.toHaveProperty("authorId");
    expect(BoardShapeUpdateSchema.parse(update)).toEqual(update);
    expect(BoardShapeSchema.parse(shape)).toEqual(shape);
  });

  it("重なり順で後ろから前へ並べ、同じ順は id で決める", () => {
    const a = buildTextShape({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      z: 2,
    });
    const b = buildBoxShape({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      z: 2,
    });
    const c = buildBoxShape({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      z: -1,
    });
    expect(sortBoardShapes([b, a, c]).map((shape) => shape.id)).toEqual([
      c.id,
      a.id,
      b.id,
    ]);
  });
});
