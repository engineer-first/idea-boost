import type { BoardStroke } from "./board-stroke";

// spec と stories で使うペンの線。既定は黒・ふつうの太さの短い斜めの線。
export function buildStroke(overrides: Partial<BoardStroke> = {}): BoardStroke {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    authorId: "11111111-1111-4111-8111-111111111111",
    kind: "pen",
    color: "black",
    width: 4,
    points: [0, 0, 100, 0],
    ...overrides,
  };
}

// 中心 (cx, cy) の楕円をなぞる点。囲む線の見本に使う。
export function ellipsePoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): number[] {
  return Array.from({ length: 37 }, (_, i) => {
    const angle = (i / 36) * Math.PI * 2;
    return [cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry];
  }).flat();
}
