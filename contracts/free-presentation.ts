import { z } from "zod";
import { FreePresentationInvestSchema } from "./free-investment";

// フリーボードの発表（ADR 0048）。順番はくじで決め、まだ発表していない人だけ並べ替えられる。
// 真実は RoomDO が持ち、全員へ同じ形で配る。投資（④）は id と順番・結果から、どの発表が終わったかを引く。

/** 順番に入れられる人数の上限。ルームの人数はこれより十分少ない。 */
export const FREE_PRESENTATION_ORDER_MAX = 100;

/** 順番の 1 人。名前は始めた時点の写しで、抜けた人の行にも出す。 */
export const FreePresentationEntrySchema = z.strictObject({
  userId: z.guid(),
  name: z.string(),
});
export type FreePresentationEntry = z.infer<typeof FreePresentationEntrySchema>;

/** 終えた（done）か、いない・終え忘れで次へ送られた（passed）か。 */
export const FreePresentationResultSchema = z.enum(["done", "passed"]);
export type FreePresentationResult = z.infer<
  typeof FreePresentationResultSchema
>;

export const FreePresentationStateSchema = z.strictObject({
  /** 1 回の発表のまとまり。やめて始め直すと変わる。 */
  id: z.guid(),
  /** 操作のたびに変わる版。古い画面からの操作を弾く。 */
  revision: z.guid(),
  /** active は誰かの番。finished は全員の番が終わり、やめるまで結果を見せる。 */
  status: z.enum(["active", "finished"]),
  order: z.array(FreePresentationEntrySchema).max(FREE_PRESENTATION_ORDER_MAX),
  /** 今の番。finished では null。 */
  currentIndex: z.int().nonnegative().nullable(),
  /** 先頭から順に、終わった番の結果。長さは終わった人数。 */
  results: z
    .array(FreePresentationResultSchema)
    .max(FREE_PRESENTATION_ORDER_MAX),
  /** 発表ごとに投資する発表（ADR 0049）。投資なしの発表には無い。 */
  invest: FreePresentationInvestSchema.optional(),
});
export type FreePresentationState = z.infer<typeof FreePresentationStateSchema>;

/** 並べ替えで送る、まだの人の userId の並び。 */
export const FreePresentationOrderSchema = z
  .array(z.guid())
  .max(FREE_PRESENTATION_ORDER_MAX);
