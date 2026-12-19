import { z } from "zod";
import { CANVAS_COORDINATE_LIMIT } from "./board";
import { DemoThemeIdSchema } from "./demo-room";
import { GRAPH_CARDS_MAX, GraphCardIdSchema } from "./outcome-graph";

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
  // 展示のデモの成果から続けたときの見本のテーマ。欠落はふつうのルーム。
  demoTheme: DemoThemeIdSchema.optional(),
});
export type RoomContinuation = z.infer<typeof RoomContinuationSchema>;

// POST /api/completed-rooms/:id/continue の本文。参加の流れと同じ結果（ParticipationResult）を返す。
export const ContinueOnCanvasRequestSchema = z.strictObject({
  expectedPrincipal: z.guid(),
  /**
   * 成果を開いたときの入り方。別のルームにいる人は移さず、続きのルームも作らずに
   * CONTINUATION_ELSEWHERE_REASON で断る（押したときの入り方は今までどおり移って入る）。
   */
  whenFree: z.literal(true).optional(),
});
export type ContinueOnCanvasRequest = z.infer<
  typeof ContinueOnCanvasRequestSchema
>;

// ほかの人が続きのルームを作っている最中。少し待ってからもう一度押せば同じルームへ入る。
export const CONTINUATION_PREPARING_REASON = "continuation_preparing";
// 成果を開いたとき、本人が別のルームにいたので入らなかった。成果はページの形で見せる。
export const CONTINUATION_ELSEWHERE_REASON = "continuation_elsewhere";
// 続きのルームの名前。元のルーム名に付け、ルーム名の上限に収める。
export const CONTINUATION_NAME_SUFFIX = "の続き";
/** 札の列の真上に空けておく帯の高さ。台紙の「成果」のつまみの側で、付箋の置き場所からも外す。 */
export const CONTINUATION_HEADROOM_HEIGHT = 44;

// 続きのキャンバスの PRD の札（ADR 0052・0068）。中身は元の成果の PRD で、続きのルームは位置と幅だけを持つ。
// 1 つの盤面に 1 枚。x・y は札の左上（板の座標）。
const prdCardCoordinate = z
  .number()
  .finite()
  .min(-CANVAS_COORDINATE_LIMIT)
  .max(CANVAS_COORDINATE_LIMIT);
/** 札の幅（板の座標）。角を引いて変える前の幅で、中の文書はいつもこの幅で組む。 */
export const PRD_CARD_WIDTH = 360;
/**
 * 角を引いて変えられる幅の範囲。下限は変える前の幅で、盤面を開いたときの倍率（表示の 100%）で
 * その場で読み書きできるいちばん小さい大きさに近い。これより小さくはしない。
 */
export const PRD_CARD_MIN_WIDTH = PRD_CARD_WIDTH;
export const PRD_CARD_MAX_WIDTH = 1440;
/**
 * 高さは中身で決まり、画面が測る。まだ測っていない札の高さの見込み（置く場所を探す・避けるときに使う）。
 */
export const PRD_CARD_HEIGHT = 420;
/**
 * 札の位置。幅はここに入れない（幅を知らない前の版の画面も、位置は今までの形のまま読める）。
 */
export const PrdCardSchema = z.strictObject({
  x: prdCardCoordinate,
  y: prdCardCoordinate,
});
export type PrdCard = z.infer<typeof PrdCardSchema>;
/**
 * 角を引いて変えた幅。文書は PRD_CARD_WIDTH で組んだまま、幅の比で文字ごと拡大する。
 * 札とは別の項目で運び、欠落は変えていない札（PRD_CARD_WIDTH）。
 */
export const PrdCardWidthSchema = z
  .number()
  .finite()
  .min(PRD_CARD_MIN_WIDTH)
  .max(PRD_CARD_MAX_WIDTH);

// 続きのキャンバスに出す、元の成果の AI と PRD のカード（outcome_graph_cards）の盤面の位置。
// 中身は元の成果の RoomDO にあり、続きのルームは盤面の位置だけを持つ（元の x・y は書き換えない）。
// 位置の無いカードは、画面が決まった式で置く（features/room/logic/continuation-graph-layout.ts）。
export const GraphCardPositionSchema = z.strictObject({
  cardId: GraphCardIdSchema,
  x: prdCardCoordinate,
  y: prdCardCoordinate,
});
export type GraphCardPosition = z.infer<typeof GraphCardPositionSchema>;
/** 覚えるカードの位置の数。1 つの成果のカードの上限と同じ。 */
export const GRAPH_CARD_POSITIONS_MAX = GRAPH_CARDS_MAX;
export const GraphCardPositionsSchema = z
  .array(GraphCardPositionSchema)
  .max(GRAPH_CARD_POSITIONS_MAX);

// 続きのキャンバスに出す、元の成果のまとめマップと次に試すことの札。中身は元の成果の REST から読み、
// 続きのルームは盤面の位置だけを持つ（continuation_board_positions の ref は outcome:<item>）。
// 位置の無い札は、画面が決まった式で置く（features/room/logic/continuation-outcome-layout.ts）。
export const OutcomeItemKeySchema = z.enum(["map", "nextSteps"]);
export type OutcomeItemKey = z.infer<typeof OutcomeItemKeySchema>;
export const OutcomeItemPositionSchema = z.strictObject({
  item: OutcomeItemKeySchema,
  x: prdCardCoordinate,
  y: prdCardCoordinate,
});
export type OutcomeItemPosition = z.infer<typeof OutcomeItemPositionSchema>;
export const OutcomeItemPositionsSchema = z
  .array(OutcomeItemPositionSchema)
  .max(OutcomeItemKeySchema.options.length);
