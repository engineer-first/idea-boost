import { z } from "zod";
import { CANVAS_COORDINATE_LIMIT } from "./board";

// 成果の画面の「キャンバスで続ける」で作る、続きのルーム（ADR 0044）。
// 元の成果で決めた課題・問い・アイデアを、決定の印の付いた札として板に置く。
// 札は直せず消せない（今の決定の付箋と同じ）。名前は入れない。

export const ContinuationCardPhaseSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type ContinuationCardPhase = z.infer<typeof ContinuationCardPhaseSchema>;

export const ContinuationCardSchema = z.object({
  phase: ContinuationCardPhaseSchema,
  content: z.string(),
  x: z.number(),
  y: z.number(),
});
export type ContinuationCard = z.infer<typeof ContinuationCardSchema>;

// 続きのルームの snapshot に付く。欠落は続きのルームではない（旧サーバーを含む）。
export const RoomContinuationSchema = z.object({
  originRoomId: z.guid(),
  cards: z.array(ContinuationCardSchema).max(3),
});
export type RoomContinuation = z.infer<typeof RoomContinuationSchema>;

// POST /api/completed-rooms/:id/continue の本文。参加の流れと同じ結果（ParticipationResult）を返す。
export const ContinueOnCanvasRequestSchema = z.strictObject({
  expectedPrincipal: z.guid(),
});
export type ContinueOnCanvasRequest = z.infer<
  typeof ContinueOnCanvasRequestSchema
>;

// ほかの人が続きのルームを作っている最中。少し待ってからもう一度押せば同じルームへ入る。
export const CONTINUATION_PREPARING_REASON = "continuation_preparing";
// 続きのルームの名前。元のルーム名に付け、ルーム名の上限に収める。
export const CONTINUATION_NAME_SUFFIX = "の続き";
/** 「成果の画面へ」の戻る道の帯の高さ。最初の札の真上に置き、付箋の置き場所からも外す。 */
export const CONTINUATION_BACK_LINK_HEIGHT = 44;

// 続きのキャンバスの PRD の札（ADR 0052）。中身は元の成果の PRD で、続きのルームは位置だけを持つ。
// 1 つの盤面に 1 枚。x・y は札の左上（板の座標）。
const prdCardCoordinate = z
  .number()
  .finite()
  .min(-CANVAS_COORDINATE_LIMIT)
  .max(CANVAS_COORDINATE_LIMIT);
export const PrdCardSchema = z.strictObject({
  x: prdCardCoordinate,
  y: prdCardCoordinate,
});
export type PrdCard = z.infer<typeof PrdCardSchema>;
/** 札の大きさ（板の座標）。置く場所を探す・避けるときに使う。 */
export const PRD_CARD_WIDTH = 360;
export const PRD_CARD_HEIGHT = 420;
