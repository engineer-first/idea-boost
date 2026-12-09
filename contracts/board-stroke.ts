// フリーボードのペンで描いた線。座標は盤面（ワールド座標）で、[x0, y0, x1, y1, ...] と平らに持つ。
import { z } from "zod";
import { CANVAS_COORDINATE_LIMIT } from "./board";

// 並びは道具の並びの順。暗い色・暖色・寒色の順にし、隣どうしで明るさか色みが大きく違うようにする。
export const BOARD_STROKE_COLORS = [
  "black",
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
] as const;
export const BoardStrokeColorSchema = z.enum(BOARD_STROKE_COLORS);
export type BoardStrokeColor = z.infer<typeof BoardStrokeColorSchema>;

export const BOARD_STROKE_WIDTHS = [2, 4, 8] as const;
export const BoardStrokeWidthSchema = z.union(
  BOARD_STROKE_WIDTHS.map((width) => z.literal(width)),
);
export type BoardStrokeWidth = z.infer<typeof BoardStrokeWidthSchema>;

// ペンは不透明な線、蛍光ペンは下の字やふきだしが透ける太い線。
export const BOARD_STROKE_KINDS = ["pen", "highlighter"] as const;
export const BoardStrokeKindSchema = z.enum(BOARD_STROKE_KINDS);
export type BoardStrokeKind = z.infer<typeof BoardStrokeKindSchema>;

// 蛍光ペンは選んだ太さの 3 倍で引き、ふつう（4）で付箋の字 1 行を覆える幅にする。
const HIGHLIGHTER_WIDTH_SCALE = 3;

// 板に描く線の幅（盤面の座標）。消しゴムの当たりや線の外接矩形にも使う。
export function boardStrokeDrawnWidth(stroke: {
  kind?: BoardStrokeKind;
  width: BoardStrokeWidth;
}): number {
  return stroke.kind === "highlighter"
    ? stroke.width * HIGHLIGHTER_WIDTH_SCALE
    : stroke.width;
}

// 板に残す・届ける線の形。ペンの線は種類を付けない（上の kind の説明）。
export function withStrokeKind<T extends { kind?: BoardStrokeKind }>(
  stroke: T,
): Omit<T, "kind"> & { kind?: "highlighter" } {
  const { kind, ...rest } = stroke;
  return kind === "highlighter" ? { ...rest, kind } : rest;
}

// 1 本の線の点の数と、板に残せる線の本数の上限。
export const BOARD_STROKE_MAX_POINTS = 1000;
export const BOARD_STROKE_LIMIT = 500;
// 板の線の点の合計の上限。入室のたびに全部を送るので、1 人で板を重くできないようにする。
export const BOARD_STROKE_TOTAL_POINTS = 100_000;

const coordinate = z
  .number()
  .finite()
  .min(-CANVAS_COORDINATE_LIMIT)
  .max(CANVAS_COORDINATE_LIMIT);

// 描いた人が送る線。id は描いた人の画面で作り、取り消しに使う。
export const BoardStrokeDraftSchema = z.strictObject({
  id: z.guid(),
  // 種類の無い線はペンの線。前の版の画面は線の欄を厳しく検査するので、ペンの線には種類を付けずに
  // 届け、種類の付いた線（蛍光ペン）だけが前の版の画面で読めないようにする。
  kind: BoardStrokeKindSchema.optional(),
  color: BoardStrokeColorSchema,
  width: BoardStrokeWidthSchema,
  points: z
    .array(coordinate)
    .min(4)
    .max(BOARD_STROKE_MAX_POINTS * 2)
    .refine((points) => points.length % 2 === 0)
    // 小数 1 桁より細かい位置は見えないので丸め、送る量と保存する量を抑える。
    .transform((points) => points.map((value) => Math.round(value * 10) / 10)),
});
export type BoardStrokeDraft = z.infer<typeof BoardStrokeDraftSchema>;

export const BoardStrokeSchema = BoardStrokeDraftSchema.extend({
  authorId: z.guid(),
});
export type BoardStroke = z.infer<typeof BoardStrokeSchema>;

// 前に残した点から近すぎる点を捨てる。終点は必ず残す。
export function simplifyStrokePoints(
  points: readonly number[],
  minDistance = 2,
): number[] {
  if (points.length <= 4) return [...points];
  const kept = [points[0], points[1]];
  const last = points.length - 2;
  for (let i = 2; i < last; i += 2) {
    const dx = points[i] - kept[kept.length - 2];
    const dy = points[i + 1] - kept[kept.length - 1];
    if (Math.hypot(dx, dy) >= minDistance) kept.push(points[i], points[i + 1]);
  }
  kept.push(points[last], points[last + 1]);
  return kept;
}
