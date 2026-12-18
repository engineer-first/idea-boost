// フリーボードに置く図形（四角・丸・三角）・線・矢印・文字。絵ではなく「物」として持ち、
// 人も AI も同じ形で置き・読み・直せる（ADR 0060）。座標は盤面（ワールド座標）。
import { z } from "zod";
import { CANVAS_COORDINATE_LIMIT } from "./board";
import { BoardStrokeColorSchema } from "./board-stroke";

/** 枠で大きさを持つ図形。 */
export const BOARD_BOX_SHAPE_KINDS = ["rect", "ellipse", "triangle"] as const;
/** 2 つの端で持つ線。 */
export const BOARD_LINE_SHAPE_KINDS = ["line", "arrow"] as const;
export const BOARD_SHAPE_KINDS = [
  ...BOARD_BOX_SHAPE_KINDS,
  ...BOARD_LINE_SHAPE_KINDS,
  "text",
] as const;
export type BoardShapeKind = (typeof BOARD_SHAPE_KINDS)[number];
export type BoardBoxShapeKind = (typeof BOARD_BOX_SHAPE_KINDS)[number];
export type BoardLineShapeKind = (typeof BOARD_LINE_SHAPE_KINDS)[number];

/** 塗りは「なし」と「うすい」の 2 つだけ。 */
export const BOARD_SHAPE_FILLS = ["none", "light"] as const;
export const BoardShapeFillSchema = z.enum(BOARD_SHAPE_FILLS);
export type BoardShapeFill = z.infer<typeof BoardShapeFillSchema>;

/** 透明度（%）。選んだときのメニューの 4 段のつまみ。 */
export const BOARD_SHAPE_OPACITIES = [100, 75, 50, 25] as const;
export const BoardShapeOpacitySchema = z.union(
  BOARD_SHAPE_OPACITIES.map((value) => z.literal(value)),
);
export type BoardShapeOpacity = z.infer<typeof BoardShapeOpacitySchema>;

/** 文字の大きさは 3 つ。値は盤面の座標での字の高さ。 */
export const BOARD_TEXT_SIZES = ["s", "m", "l"] as const;
export const BoardTextSizeSchema = z.enum(BOARD_TEXT_SIZES);
export type BoardTextSize = z.infer<typeof BoardTextSizeSchema>;
export const BOARD_TEXT_FONT_SIZE: Record<BoardTextSize, number> = {
  s: 16,
  m: 24,
  l: 40,
};

/** 板に置ける物の数（消したものは数えない）。 */
export const BOARD_SHAPE_LIMIT = 500;
/** 1 つの文字の物に打てる長さ。 */
export const BOARD_TEXT_MAX_LENGTH = 1000;
/** 図形の幅・高さの上限（盤面の座標）。 */
export const BOARD_SHAPE_MAX_SIZE = 20_000;

// 小数 1 桁より細かい位置は見えないので丸め、送る量と保存する量を抑える。
const coordinate = z
  .number()
  .finite()
  .min(-CANVAS_COORDINATE_LIMIT)
  .max(CANVAS_COORDINATE_LIMIT)
  .transform((value) => Math.round(value * 10) / 10);
const size = z
  .number()
  .finite()
  .min(1)
  .max(BOARD_SHAPE_MAX_SIZE)
  .transform((value) => Math.round(value * 10) / 10);

const common = {
  id: z.guid(),
  color: BoardStrokeColorSchema,
  opacity: BoardShapeOpacitySchema,
};

const BoardBoxShapeDraftSchema = z.strictObject({
  ...common,
  kind: z.enum(BOARD_BOX_SHAPE_KINDS),
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
  fill: BoardShapeFillSchema,
});
const BoardLineShapeDraftSchema = z.strictObject({
  ...common,
  kind: z.enum(BOARD_LINE_SHAPE_KINDS),
  x1: coordinate,
  y1: coordinate,
  x2: coordinate,
  y2: coordinate,
});
// 文字は左上の位置と中身だけを持ち、幅は字から決まる（折り返さない。改行は中身に入れる）。
const BoardTextShapeDraftSchema = z.strictObject({
  ...common,
  kind: z.literal("text"),
  x: coordinate,
  y: coordinate,
  text: z
    .string()
    .max(BOARD_TEXT_MAX_LENGTH)
    .refine((text) => text.trim().length > 0),
  size: BoardTextSizeSchema,
});

/** 置く人が送る形。id は置く人の画面で作り、取り消しに使う。 */
export const BoardShapeDraftSchema = z.discriminatedUnion("kind", [
  BoardBoxShapeDraftSchema,
  BoardLineShapeDraftSchema,
  BoardTextShapeDraftSchema,
]);
export type BoardShapeDraft = z.infer<typeof BoardShapeDraftSchema>;

/** 重なり順の絶対値の上限。サーバーは届きそうになったら順を詰め直す。 */
export const BOARD_SHAPE_Z_LIMIT = 1_000_000_000;
// 重なり順。大きいほど前。置いた物はサーバーがいちばん前にする。
const order = z
  .number()
  .int()
  .min(-BOARD_SHAPE_Z_LIMIT)
  .max(BOARD_SHAPE_Z_LIMIT);

/** 書き換える形。種類は変えられない（サーバーは今の種類と違う書き換えを受けない）。 */
export const BoardShapeUpdateSchema = z.discriminatedUnion("kind", [
  BoardBoxShapeDraftSchema.extend({ z: order }),
  BoardLineShapeDraftSchema.extend({ z: order }),
  BoardTextShapeDraftSchema.extend({ z: order }),
]);
export type BoardShapeUpdate = z.infer<typeof BoardShapeUpdateSchema>;

/** 板にある物。置いた人は取り消しのために持つ（画面には名前を出さない）。 */
export const BoardShapeSchema = z.discriminatedUnion("kind", [
  BoardBoxShapeDraftSchema.extend({ z: order, authorId: z.guid() }),
  BoardLineShapeDraftSchema.extend({ z: order, authorId: z.guid() }),
  BoardTextShapeDraftSchema.extend({ z: order, authorId: z.guid() }),
]);
export type BoardShape = z.infer<typeof BoardShapeSchema>;
export type BoardBoxShape = Extract<BoardShape, { kind: BoardBoxShapeKind }>;
export type BoardLineShape = Extract<BoardShape, { kind: BoardLineShapeKind }>;
export type BoardTextShape = Extract<BoardShape, { kind: "text" }>;

export function isBoxShape<T extends { kind: BoardShapeKind }>(
  shape: T,
): shape is Extract<T, { kind: BoardBoxShapeKind }> {
  return (BOARD_BOX_SHAPE_KINDS as readonly string[]).includes(shape.kind);
}

export function isLineShape<T extends { kind: BoardShapeKind }>(
  shape: T,
): shape is Extract<T, { kind: BoardLineShapeKind }> {
  return (BOARD_LINE_SHAPE_KINDS as readonly string[]).includes(shape.kind);
}

/** 板の物から、書き換えで送る形を作る（置いた人は送らない）。 */
export function toBoardShapeUpdate(shape: BoardShape): BoardShapeUpdate {
  const { authorId: _, ...rest } = shape;
  return rest;
}

/** 重なり順に並べる（後ろから前へ）。同じ順は id で決め、全員の画面で並びをそろえる。 */
export function sortBoardShapes<T extends { z: number; id: string }>(
  shapes: readonly T[],
): T[] {
  return [...shapes].sort((a, b) =>
    a.z === b.z ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.z - b.z,
  );
}
