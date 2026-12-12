import { describe, expect, it } from "vitest";
import { BOARD_SHAPE_MAX_SIZE } from "@/contracts/board-shape";
import {
  buildBoxShape,
  buildLineShape,
  buildTextShape,
} from "@/contracts/board-shape.fixture";
import {
  boxFromDrag,
  DEFAULT_BOX_SIZE,
  findShapeAt,
  findShapesAlongSegment,
  lineFromDrag,
  MIN_BOX_SIZE,
  moveShape,
  resizeBox,
  shapeBounds,
  textBoxSize,
} from "./board-shape-geometry";

const id = (n: number) =>
  `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`;

describe("図形の消しゴムの当たり", () => {
  const empty = buildBoxShape({
    id: id(1),
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  });
  const filled = buildBoxShape({
    id: id(2),
    x: 200,
    y: 0,
    width: 100,
    height: 100,
    fill: "light",
  });
  const arrow = buildLineShape({ id: id(3), x1: 0, y1: 300, x2: 100, y2: 300 });
  const label = buildTextShape({
    id: id(4),
    x: 400,
    y: 0,
    text: "画面",
    size: "l",
  });

  it("塗らない図形は縁をなぞったときだけ当たり、中をなぞっても当たらない", () => {
    expect(
      findShapesAlongSegment([empty], { x: 40, y: 40 }, { x: 60, y: 60 }, 4),
    ).toEqual([]);
    expect(
      findShapesAlongSegment([empty], { x: 50, y: -20 }, { x: 50, y: 20 }, 4),
    ).toEqual([empty]);
  });

  it("塗った図形と文字は中をなぞっても当たる", () => {
    expect(
      findShapesAlongSegment(
        [filled, label],
        { x: 240, y: 40 },
        { x: 260, y: 60 },
        4,
      ),
    ).toEqual([filled]);
    expect(
      findShapesAlongSegment([label], { x: 420, y: 20 }, { x: 421, y: 21 }, 4),
    ).toEqual([label]);
  });

  it("速く動かして線の上を飛び越えた区間でも、線に当たる", () => {
    expect(
      findShapesAlongSegment([arrow], { x: 50, y: 200 }, { x: 50, y: 400 }, 2),
    ).toEqual([arrow]);
  });

  it("押した所に重なる物は、前の物を選ぶ", () => {
    const back = buildBoxShape({ id: id(5), fill: "light", z: 1 });
    const front = buildBoxShape({ id: id(6), fill: "light", z: 2 });
    expect(findShapeAt([back, front], { x: 50, y: 50 }, 2)).toBe(front);
    expect(findShapeAt([back, front], { x: 500, y: 500 }, 2)).toBeNull();
  });
});

describe("置く形", () => {
  it("押しただけの図形は、押した所を中心に既定の大きさで置く", () => {
    expect(
      boxFromDrag("rect", { x: 100, y: 100 }, { x: 101, y: 101 }, false),
    ).toEqual({
      x: 100 - DEFAULT_BOX_SIZE.rect.width / 2,
      y: 100 - DEFAULT_BOX_SIZE.rect.height / 2,
      ...DEFAULT_BOX_SIZE.rect,
    });
  });

  it("左上へ引いた図形も、引いた範囲の枠で置く", () => {
    expect(
      boxFromDrag("ellipse", { x: 100, y: 100 }, { x: 40, y: 70 }, true),
    ).toEqual({
      x: 40,
      y: 70,
      width: 60,
      height: 30,
    });
  });

  it("押しただけの線は、押した所から右へ引く", () => {
    const line = lineFromDrag({ x: 10, y: 20 }, { x: 10, y: 20 }, false);
    expect(line.y2).toBe(20);
    expect(line.x2).toBeGreaterThan(10);
  });

  it("線を動かすと両端が同じだけ動く", () => {
    const moved = moveShape(
      buildLineShape({ x1: 0, y1: 0, x2: 10, y2: 5 }),
      3,
      4,
    );
    expect(moved).toMatchObject({ x1: 3, y1: 4, x2: 13, y2: 9 });
  });
});

describe("大きさを変える", () => {
  const rect = { x: 0, y: 0, width: 100, height: 50 };
  it("右下の角を引くと、左上は動かずに大きくなる", () => {
    expect(resizeBox(rect, "se", 20, 10)).toEqual({
      x: 0,
      y: 0,
      width: 120,
      height: 60,
    });
  });

  it("角を反対側まで引くと裏返り、いちばん小さい大きさより縮めない", () => {
    expect(resizeBox(rect, "nw", 150, 0)).toEqual({
      x: 100,
      y: 0,
      width: 50,
      height: 50,
    });
    expect(resizeBox(rect, "se", -100, -50)).toMatchObject({
      width: MIN_BOX_SIZE,
      height: MIN_BOX_SIZE,
    });
  });
});

describe("文字の大きさ", () => {
  it("改行の数で高さが、いちばん長い行で幅が決まり、大きい字ほど大きい", () => {
    const one = textBoxSize("ログイン", "m");
    const two = textBoxSize("ログイン\nボタン", "m");
    expect(two.height).toBeGreaterThan(one.height);
    expect(two.width).toBe(one.width);
    expect(textBoxSize("ログイン", "l").width).toBeGreaterThan(one.width);
    expect(
      shapeBounds(buildTextShape({ x: 5, y: 6, text: "ログイン" })),
    ).toMatchObject({
      x: 5,
      y: 6,
      width: one.width,
    });
  });

  it("縮小表示で大きく引いても、置ける大きさの上限で止める", () => {
    const drawn = boxFromDrag(
      "rect",
      { x: 0, y: 0 },
      { x: BOARD_SHAPE_MAX_SIZE * 2, y: -BOARD_SHAPE_MAX_SIZE * 3 },
      true,
    );
    expect(drawn).toEqual({
      x: 0,
      y: -BOARD_SHAPE_MAX_SIZE,
      width: BOARD_SHAPE_MAX_SIZE,
      height: BOARD_SHAPE_MAX_SIZE,
    });
    const resized = resizeBox(
      { x: 0, y: 0, width: 100, height: 100 },
      "nw",
      -BOARD_SHAPE_MAX_SIZE * 2,
      0,
    );
    expect(resized).toEqual({
      x: 100 - BOARD_SHAPE_MAX_SIZE,
      y: 0,
      width: BOARD_SHAPE_MAX_SIZE,
      height: 100,
    });
  });
});
