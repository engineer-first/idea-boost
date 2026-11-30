import { z } from "zod";

/**
 * 決めた後の「次の一歩」。完了ルームの成果に付けて、閲覧できる参加者全員で書き足す。
 * RoomDO の完了成果と同じ 180 日で消え、運営向けの D1 投影には写さない。
 */
export const FOLLOW_THROUGH_STEPS_MAX = 10;
export const FOLLOW_THROUGH_OWNER_MAX = 40;
export const FOLLOW_THROUGH_TEXT_MAX = 200;
export const FOLLOW_THROUGH_NOTE_MAX = 400;
/** 前提マップに置ける前提の数。 */
export const FOLLOW_THROUGH_ASSUMPTIONS_MAX = 12;
/** プレモーテムで書ける「失敗した理由」の数。 */
export const FOLLOW_THROUGH_PREMORTEM_MAX = 20;
/** ミニ実験の下書き（質問・告知文）の長さ。 */
export const FOLLOW_THROUGH_DRAFT_MAX = 1200;
/** ストーリーボードのコマ数。書くなら 6〜8 コマ。 */
export const FOLLOW_THROUGH_PANELS_MIN = 6;
export const FOLLOW_THROUGH_PANELS_MAX = 8;
/** 1 回の更新の本文の上限。区画ごとの上限の合計より余裕を持たせる。 */
export const FOLLOW_THROUGH_BODY_MAX = 32768;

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

const uniqueIds = <T extends { id: string }>(items: T[]) =>
  new Set(items.map((item) => item.id)).size === items.length;

/** 前提マップの軸。重要度（外れたら失敗するか）と根拠（確かめた事実があるか）。 */
export const AssumptionImportanceSchema = z.enum(["high", "low"]);
export const AssumptionEvidenceSchema = z.enum(["strong", "weak"]);
/** 「これが正しくないと失敗する」前提。置き場所が未定なら null。 */
export const AssumptionSchema = z.strictObject({
  id: z.uuid(),
  text: z.string().trim().min(1).max(FOLLOW_THROUGH_TEXT_MAX),
  importance: AssumptionImportanceSchema.nullable(),
  evidence: AssumptionEvidenceSchema.nullable(),
  /** プレモーテムの理由から作ったときの元。 */
  fromPremortem: z.uuid().nullable(),
});
/**
 * 前提マップ。firstId は「最初に試す」印で、重要なのに根拠がない前提にだけ付けられる。
 */
export const AssumptionMapSchema = z
  .strictObject({
    items: z
      .array(AssumptionSchema)
      .max(FOLLOW_THROUGH_ASSUMPTIONS_MAX)
      .refine(uniqueIds, "同じ前提が重複しています。"),
    firstId: z.uuid().nullable(),
  })
  .refine(
    (map) =>
      map.firstId === null ||
      map.items.some(
        (item) =>
          item.id === map.firstId &&
          item.importance === "high" &&
          item.evidence === "weak",
      ),
    "最初に試す印は、重要なのに根拠がない前提にだけ付けられます。",
  );
/** プレモーテム「3 か月後これは失敗していた。なぜ？」の理由。書いた人は残さない。 */
export const PremortemReasonSchema = z.strictObject({
  id: z.uuid(),
  text: z.string().trim().min(1).max(FOLLOW_THROUGH_TEXT_MAX),
});
export const PremortemSchema = z
  .array(PremortemReasonSchema)
  .max(FOLLOW_THROUGH_PREMORTEM_MAX)
  .refine(uniqueIds, "同じ理由が重複しています。");
/** 24 時間で試せるミニ実験。 */
export const ExperimentMethodSchema = z.enum([
  "interview-five",
  "landing-page",
  "concierge",
  "paper-prototype",
]);
export const ExperimentSchema = z.strictObject({
  method: ExperimentMethodSchema.nullable(),
  draft: z.string().trim().max(FOLLOW_THROUGH_DRAFT_MAX),
});
/** 使う人の体験を 6〜8 コマで。まだ書いていなければ空。 */
export const StoryboardSchema = z
  .array(text)
  .max(FOLLOW_THROUGH_PANELS_MAX)
  .refine(
    (panels) =>
      panels.length === 0 || panels.length >= FOLLOW_THROUGH_PANELS_MIN,
    `ストーリーボードは ${FOLLOW_THROUGH_PANELS_MIN} コマ以上にします。`,
  );
export const FollowThroughPlanSchema = z.strictObject({
  steps: NextStepsSchema,
  hypothesis: HypothesisSchema,
  testCard: TestCardSchema,
  learning: LearningCardSchema,
  checkIn: CheckInSchema,
  assumptions: AssumptionMapSchema,
  premortem: PremortemSchema,
  experiment: ExperimentSchema,
  storyboard: StoryboardSchema,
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
  assumptions: { items: [], firstId: null },
  premortem: [],
  experiment: { method: null, draft: "" },
  storyboard: [],
};

/**
 * 保存済みの計画を読む。区画ごとに確かめ、無い区画や今の決まりに合わない区画だけを空にする。
 * 1 区画の不備で計画全体を空にすると、次の保存でほかの区画まで消えるため。
 */
export function readFollowThroughPlan(value: unknown): FollowThroughPlan {
  const stored: Record<string, unknown> =
    value && typeof value === "object" ? { ...value } : {};
  const empty = structuredClone(EMPTY_FOLLOW_THROUGH_PLAN);
  const plan: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(FollowThroughPlanSchema.shape)) {
    const parsed = schema.safeParse(stored[key]);
    plan[key] = parsed.success
      ? parsed.data
      : empty[key as keyof FollowThroughPlan];
  }
  return FollowThroughPlanSchema.parse(plan);
}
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
  z.strictObject({
    section: z.literal("assumptions"),
    revision,
    value: AssumptionMapSchema,
  }),
  z.strictObject({
    section: z.literal("premortem"),
    revision,
    value: PremortemSchema,
  }),
  z.strictObject({
    section: z.literal("experiment"),
    revision,
    value: ExperimentSchema,
  }),
  z.strictObject({
    section: z.literal("storyboard"),
    revision,
    value: StoryboardSchema,
  }),
]);
export const FollowThroughSectionSchema = z.enum([
  "steps",
  "hypothesis",
  "test-card",
  "learning",
  "check-in",
  "assumptions",
  "premortem",
  "experiment",
  "storyboard",
]);
/** 区画の名前と、計画の中の置き場所。 */
export const FOLLOW_THROUGH_SECTION_KEYS = {
  steps: "steps",
  hypothesis: "hypothesis",
  "test-card": "testCard",
  learning: "learning",
  "check-in": "checkIn",
  assumptions: "assumptions",
  premortem: "premortem",
  experiment: "experiment",
  storyboard: "storyboard",
} as const satisfies Record<
  z.infer<typeof FollowThroughSectionSchema>,
  keyof FollowThroughPlan
>;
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
export type Assumption = z.infer<typeof AssumptionSchema>;
export type AssumptionImportance = z.infer<typeof AssumptionImportanceSchema>;
export type AssumptionEvidence = z.infer<typeof AssumptionEvidenceSchema>;
export type AssumptionMap = z.infer<typeof AssumptionMapSchema>;
export type PremortemReason = z.infer<typeof PremortemReasonSchema>;
export type ExperimentMethod = z.infer<typeof ExperimentMethodSchema>;
export type Experiment = z.infer<typeof ExperimentSchema>;
export type FollowThroughPlan = z.infer<typeof FollowThroughPlanSchema>;
export type FollowThroughUpdate = z.infer<typeof FollowThroughUpdateSchema>;
export type FollowThroughSection = z.infer<typeof FollowThroughSectionSchema>;
export type FollowThroughSource = z.infer<typeof FollowThroughSourceSchema>;
export type FollowThroughResponse = z.infer<typeof FollowThroughResponseSchema>;
