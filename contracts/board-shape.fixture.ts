import type {
  BoardBoxShape,
  BoardLineShape,
  BoardTextShape,
} from "./board-shape";

// spec と stories で使う板の物。既定は黒・透明度 100・塗りなし。
const AUTHOR_ID = "11111111-1111-4111-8111-111111111111";

export function buildBoxShape(
  overrides: Partial<BoardBoxShape> = {},
): BoardBoxShape {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    authorId: AUTHOR_ID,
    kind: "rect",
    color: "black",
    opacity: 100,
    fill: "none",
    x: 0,
    y: 0,
    width: 160,
    height: 100,
    z: 1,
    ...overrides,
  };
}

export function buildLineShape(
  overrides: Partial<BoardLineShape> = {},
): BoardLineShape {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    authorId: AUTHOR_ID,
    kind: "arrow",
    color: "black",
    opacity: 100,
    x1: 0,
    y1: 0,
    x2: 160,
    y2: 0,
    z: 1,
    ...overrides,
  };
}

export function buildTextShape(
  overrides: Partial<BoardTextShape> = {},
): BoardTextShape {
  return {
    id: "66666666-6666-4666-8666-666666666666",
    authorId: AUTHOR_ID,
    kind: "text",
    color: "black",
    opacity: 100,
    x: 0,
    y: 0,
    text: "見出し",
    size: "m",
    z: 1,
    ...overrides,
  };
}
