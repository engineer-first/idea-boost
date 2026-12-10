import { z } from "zod";

// フリーボードの発表ごとの投資（ADR 0049）。各自が同じ持ち金を持ち、発表が終わった案へ入れる。
// 途中は自分が入れた額だけを本人に返し、ほかの人の額も案ごとの合計も返さない。
// 全部締め切った後に、案ごとの合計だけを全員に出す。誰が誰にいくら入れたかは、締め切った後も返さない。

/** 案の数の上限。発表の順番の上限（CASE_MAX）と同じ。 */
export const CASE_MAX = 100;

/** 選べる持ち金（ドル）。 */
export const FREE_INVESTMENT_BUDGETS = [10, 20, 50] as const;
export const FREE_INVESTMENT_DEFAULT_BUDGET = 20;
export const FreeInvestmentBudgetSchema = z.union([
  z.literal(10),
  z.literal(20),
  z.literal(50),
]);
export type FreeInvestmentBudget = z.infer<typeof FreeInvestmentBudgetSchema>;

/** 1 つの案に入れられる額。持ち金の上限より大きくならない。 */
export const FreeInvestmentAmountSchema = z
  .int()
  .min(0)
  .max(Math.max(...FREE_INVESTMENT_BUDGETS));

/** 発表に載せる投資の公開の状態。額は載せない。 */
export const FreePresentationInvestSchema = z.strictObject({
  budget: FreeInvestmentBudgetSchema,
  /** 今投資できる案（発表の番）。開いていなければ null。 */
  openIndex: z.int().nonnegative().nullable(),
  /** 全部締め切ったか。締め切った後は結果（FreeInvestmentResult）を見る。 */
  closed: z.boolean(),
});
export type FreePresentationInvest = z.infer<
  typeof FreePresentationInvestSchema
>;

/** 自分が入れた額（本人にだけ返す）。 */
export const FreeInvestmentEntrySchema = z.strictObject({
  turnIndex: z.int().nonnegative(),
  amount: FreeInvestmentAmountSchema.min(1),
});
export type FreeInvestmentEntry = z.infer<typeof FreeInvestmentEntrySchema>;

/** 案ごとの合計。誰が入れたかは持たない。 */
export const FreeInvestmentTotalSchema = z.strictObject({
  turnIndex: z.int().nonnegative(),
  presenterUserId: z.guid(),
  /** 発表した人の名前の写し。抜けた人は空。 */
  name: z.string(),
  amount: z.int().nonnegative(),
  /** 発表した人が貼った板の画面。合計を札にも出す。 */
  imageIds: z.array(z.guid()).max(CASE_MAX),
});
export type FreeInvestmentTotal = z.infer<typeof FreeInvestmentTotalSchema>;

export const FreeInvestmentResultSchema = z.strictObject({
  presentationId: z.guid(),
  budget: FreeInvestmentBudgetSchema,
  closedAt: z.int().nonnegative(),
  totals: z.array(FreeInvestmentTotalSchema).max(CASE_MAX),
});
export type FreeInvestmentResult = z.infer<typeof FreeInvestmentResultSchema>;

/** snapshot で本人に返す投資の状態。 */
export const FreeInvestmentSnapshotSchema = z.strictObject({
  /** 自分が入れた額。投資中の発表のぶんだけ。 */
  mine: z.array(FreeInvestmentEntrySchema).max(CASE_MAX),
  /** 今開いている案に自分が入れられるか（案が開いた時点でいて、発表した本人でない）。 */
  eligible: z.boolean(),
  result: FreeInvestmentResultSchema.nullable(),
});
export type FreeInvestmentSnapshot = z.infer<
  typeof FreeInvestmentSnapshotSchema
>;
