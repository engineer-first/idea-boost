import type { BoardImage } from "./board-image";

/** テスト・stories 用の画面のカード。 */
export function buildBoardImage(
  overrides: Partial<BoardImage> = {},
): BoardImage {
  return {
    id: "71111111-1111-4111-8111-111111111111",
    seq: 1,
    kind: "image",
    x: 0,
    y: 0,
    width: 320,
    height: 240,
    ...overrides,
  };
}
