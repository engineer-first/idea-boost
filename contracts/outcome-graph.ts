import { z } from "zod";
import { PrdSourceSchema } from "./outcome-prd";

/**
 * 成果から PRD を組み立てるグラフ。1 枚のカードは「人が書いた指示と、AI の回答」か「人が足した文脈」。
 * カードは親をたどった経路を文脈にし、回答が入ったら指示・回答・親を書き換えない（作り直しは兄弟のカード）。
 * 位置だけは誰でも動かせる。カードは消さず、成果と同じ 180 日で消える。
 */
/** すべてのカードの根。決めた課題・問い・アイデアで、どのカードの経路にも必ず入る。 */
export const GRAPH_ROOT_ID = "outcome";
/** 1 つの成果に置けるカードの数。 */
export const GRAPH_CARDS_MAX = 200;
/** 1 枚のカードが受け取る親（合流）の数。 */
export const GRAPH_PARENTS_MAX = 4;
export const CARD_INSTRUCTION_MAX = 4000;
export const CARD_ANSWER_MAX = 20000;
/** AI に渡す経路の文字数の上限。超えたら古い祖先（選んだカードから遠い方）から外し、外した数を伝える。 */
export const CARD_CONTEXT_MAX = 120000;
/** 1 回の書き込みの本文の上限。指示の上限に JSON の余白を足す。 */
export const GRAPH_BODY_MAX = 16384;
/** カードを置ける範囲。キャンバスの外へ飛ばないようにする。 */
export const GRAPH_POSITION_LIMIT = 100000;

/** prompt は AI に頼む指示、note は人が足す文脈（回答を持たない）。 */
export const GraphCardKindSchema = z.enum(["prompt", "note"]);
export const GraphCardIdSchema = z.guid();
export const GraphParentIdSchema = z.union([
  z.literal(GRAPH_ROOT_ID),
  GraphCardIdSchema,
]);
const position = z
  .number()
  .finite()
  .min(-GRAPH_POSITION_LIMIT)
  .max(GRAPH_POSITION_LIMIT);

export const GraphAnswerSchema = z.object({
  body: z.string().max(CARD_ANSWER_MAX),
  /** AI が名乗ったモデル名。分からなければ null。 */
  model: z.string().max(100).nullable(),
  answeredAt: z.number(),
  /** 自分の AI が答えたか。ほかの人の ID は返さない。 */
  mine: z.boolean(),
});
export const GraphCardSchema = z.object({
  id: GraphCardIdSchema,
  kind: GraphCardKindSchema,
  parents: z.array(GraphParentIdSchema).min(1).max(GRAPH_PARENTS_MAX),
  /** prompt では指示、note では本文。 */
  instruction: z.string().max(CARD_INSTRUCTION_MAX),
  /** prompt で回答が入るまでは null（実行待ち）。note は常に null。 */
  answer: GraphAnswerSchema.nullable(),
  x: position,
  y: position,
  createdAt: z.number(),
  /** 自分が置いたカードか。 */
  mine: z.boolean(),
});
export const GraphResponseSchema = z.object({
  expiresAt: z.number(),
  source: PrdSourceSchema,
  /** 置いた順（親は必ず子より前）。 */
  cards: z.array(GraphCardSchema),
});

/** 画面から人が書く操作。回答は各自の AI（MCP）だけが書く。 */
export const GraphCreateCardSchema = z.strictObject({
  action: z.literal("create"),
  kind: GraphCardKindSchema,
  parents: z.array(GraphParentIdSchema).min(1).max(GRAPH_PARENTS_MAX),
  instruction: z.string().trim().min(1).max(CARD_INSTRUCTION_MAX),
  x: position,
  y: position,
});
export const GraphMoveCardSchema = z.strictObject({
  action: z.literal("move"),
  cardId: GraphCardIdSchema,
  x: position,
  y: position,
});
export const GraphActionSchema = z.discriminatedUnion("action", [
  GraphCreateCardSchema,
  GraphMoveCardSchema,
]);

/** AI に渡す経路の 1 歩。根から選んだカードの手前まで、共有の祖先は 1 回だけ並ぶ。 */
export const GraphPathStepSchema = z.object({
  id: GraphCardIdSchema,
  kind: GraphCardKindSchema,
  instruction: z.string(),
  answer: z.string().nullable(),
});
export const GraphCardContextSchema = z.object({
  outcome: PrdSourceSchema,
  path: z.array(GraphPathStepSchema),
  /** 上限を超えて外した祖先の数。 */
  omitted: z.int().nonnegative(),
  card: z.object({
    id: GraphCardIdSchema,
    instruction: z.string(),
    answer: z.string().nullable(),
    /** 親が 2 つ以上（合流）か。 */
    merged: z.boolean(),
  }),
});

export type GraphCardKind = z.infer<typeof GraphCardKindSchema>;
export type GraphParentId = z.infer<typeof GraphParentIdSchema>;
export type GraphAnswer = z.infer<typeof GraphAnswerSchema>;
export type GraphCard = z.infer<typeof GraphCardSchema>;
export type GraphResponse = z.infer<typeof GraphResponseSchema>;
export type GraphCreateCard = z.infer<typeof GraphCreateCardSchema>;
export type GraphMoveCard = z.infer<typeof GraphMoveCardSchema>;
export type GraphAction = z.infer<typeof GraphActionSchema>;
export type GraphPathStep = z.infer<typeof GraphPathStepSchema>;
export type GraphCardContext = z.infer<typeof GraphCardContextSchema>;
