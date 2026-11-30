import { z } from "zod";

/**
 * 決めた後の「次の一歩」。完了ルームの成果に付けて、閲覧できる参加者全員で書き足す。
 * RoomDO の完了成果と同じ 180 日で消え、運営向けの D1 投影には写さない。
 */
export const FOLLOW_THROUGH_STEPS_MAX = 10;
export const FOLLOW_THROUGH_OWNER_MAX = 40;
export const FOLLOW_THROUGH_TEXT_MAX = 200;
export const FOLLOW_THROUGH_NOTE_MAX = 400;
/** 1 回の更新の本文の上限。区画ごとの上限の合計より余裕を持たせる。 */
export const FOLLOW_THROUGH_BODY_MAX = 16384;

const text = z.string().trim().max(FOLLOW_THROUGH_TEXT_MAX);
const note = z.string().trim().max(FOLLOW_THROUGH_NOTE_MAX);
const date = z.iso.date();
const revision = z.int().nonnegative();

/** やる前・途中・やった・やめた。 */
export const NextStepStatusSchema = z.enum([
  "planned",
  "doing",
  "done",
  "dropped",
]);
export const NextStepSchema = z.strictObject({
  id: z.uuid(),
  owner: z.string().trim().min(1).max(FOLLOW_THROUGH_OWNER_MAX),
  action: z.string().trim().min(1).max(FOLLOW_THROUGH_TEXT_MAX),
  due: date.nullable(),
  status: NextStepStatusSchema,
});
export const NextStepsSchema = z
  .array(NextStepSchema)
  .max(FOLLOW_THROUGH_STEPS_MAX)
  .refine(
    (steps) => new Set(steps.map((step) => step.id)).size === steps.length,
    "同じ一歩が重複しています。",
  );
/** 「もし［誰］の［課題］を［方法］で助ければ、［代わりの手段］より選ばれる。なぜなら［違い］」。 */
export const HypothesisSchema = z.strictObject({
  who: text,
  problem: text,
  method: text,
  alternative: text,
  difference: text,
});
/** 小さく試す方法の候補。 */
export const TestMethodSchema = z.enum([
  "interview-five",
  "landing-page",
  "concierge",
  "paper-prototype",
  "other",
]);
export const TestCardSchema = z.strictObject({
  assumption: text,
  method: TestMethodSchema.nullable(),
  measure: text,
  threshold: text,
});
export const LearningDecisionSchema = z.enum(["continue", "change", "stop"]);
export const LearningCardSchema = z.strictObject({
  observation: note,
  insight: note,
  decision: LearningDecisionSchema.nullable(),
});
export const CheckInSchema = z.strictObject({
  date: date.nullable(),
  spreadTo: text,
});
export const FollowThroughPlanSchema = z.strictObject({
  steps: NextStepsSchema,
  hypothesis: HypothesisSchema,
  testCard: TestCardSchema,
  learning: LearningCardSchema,
  checkIn: CheckInSchema,
});
export const EMPTY_FOLLOW_THROUGH_PLAN: FollowThroughPlan = {
  steps: [],
  hypothesis: {
    who: "",
    problem: "",
    method: "",
    alternative: "",
    difference: "",
  },
  testCard: { assumption: "", method: null, measure: "", threshold: "" },
  learning: { observation: "", insight: "", decision: null },
  checkIn: { date: null, spreadTo: "" },
};
/** 区画ごとに保存する。ほかの人が別の区画を書いていても上書きしないよう、版を確かめる。 */
export const FollowThroughUpdateSchema = z.discriminatedUnion("section", [
  z.strictObject({
    section: z.literal("steps"),
    revision,
    value: NextStepsSchema,
  }),
  z.strictObject({
    section: z.literal("hypothesis"),
    revision,
    value: HypothesisSchema,
  }),
  z.strictObject({
    section: z.literal("test-card"),
    revision,
    value: TestCardSchema,
  }),
  z.strictObject({
    section: z.literal("learning"),
    revision,
    value: LearningCardSchema,
  }),
  z.strictObject({
    section: z.literal("check-in"),
    revision,
    value: CheckInSchema,
  }),
]);
export const FollowThroughSectionSchema = z.enum([
  "steps",
  "hypothesis",
  "test-card",
  "learning",
  "check-in",
]);
/** 下書きの元にする、決まった 3 件。 */
export const FollowThroughSourceSchema = z.object({
  issue: z.string(),
  question: z.string(),
  idea: z.string(),
});
export const FollowThroughResponseSchema = z.object({
  expiresAt: z.number(),
  revision,
  updatedAt: z.number().nullable(),
  plan: FollowThroughPlanSchema,
  source: FollowThroughSourceSchema,
});
/** 版が古いときの 409 の本文。最新を返し、手元の書きかけと合わせ直してもらう。 */
export const FollowThroughConflictSchema = z.object({
  error: z.string(),
  latest: FollowThroughResponseSchema,
});

export type NextStep = z.infer<typeof NextStepSchema>;
export type NextStepStatus = z.infer<typeof NextStepStatusSchema>;
export type Hypothesis = z.infer<typeof HypothesisSchema>;
export type TestMethod = z.infer<typeof TestMethodSchema>;
export type TestCard = z.infer<typeof TestCardSchema>;
export type LearningCard = z.infer<typeof LearningCardSchema>;
export type LearningDecision = z.infer<typeof LearningDecisionSchema>;
export type CheckIn = z.infer<typeof CheckInSchema>;
export type FollowThroughPlan = z.infer<typeof FollowThroughPlanSchema>;
export type FollowThroughUpdate = z.infer<typeof FollowThroughUpdateSchema>;
export type FollowThroughSection = z.infer<typeof FollowThroughSectionSchema>;
export type FollowThroughSource = z.infer<typeof FollowThroughSourceSchema>;
export type FollowThroughResponse = z.infer<typeof FollowThroughResponseSchema>;
