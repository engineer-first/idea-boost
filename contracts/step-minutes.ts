// 待機室で決める、ステップごとの目安の時間（分）。開始待ちの間に参加者の誰でも変えられ
// （ADR 0025）、RoomDO が真実を持つ。変えていないステップは既定の時間を使う。
import { z } from "zod";
import { FLOW_STEPS_MAX } from "./flow-steps";

export const STEP_MINUTES_MIN = 1;
export const STEP_MINUTES_MAX = 30;

export const STEP_KEYS = [
  "1-1",
  "1-2",
  "1-3",
  "1-4",
  "1-5",
  "2-1",
  "2-2",
  "2-3",
  "2-4",
  "3-1",
  "3-2",
  "3-3",
  "3-4",
  "3-5",
] as const;

export const StepKeySchema = z.enum(STEP_KEYS);
export type StepKey = z.infer<typeof StepKeySchema>;

// ステップ番号から変更の鍵を作る。PHASE_STEP_COUNTS の範囲のステップは必ず STEP_KEYS にある。
export function stepKeyOf(phase: { phase: 1 | 2 | 3; step: number }): StepKey {
  return StepKeySchema.parse(`${phase.phase}-${phase.step}`);
}

// 足したステップ（ADR 0045）の識別子。既定のステップの鍵と並べて、時間を変える鍵に使う。
export const AddedStepIdSchema = z
  .string()
  .regex(/^x[0-9a-z]{1,23}$/, "足したステップの識別子の形が違います");

// 時間を変える鍵。既定のステップは "1-2" の鍵、足したステップはその識別子。
export const StepMinutesKeySchema = z.union([StepKeySchema, AddedStepIdSchema]);
export type StepMinutesKey = z.infer<typeof StepMinutesKeySchema>;

// 変えた時間を持てるステップの数。既定のステップと、並びに置ける数（FLOW_STEPS_MAX）を足した数。
export const STEP_MINUTES_KEYS_MAX = STEP_KEYS.length + FLOW_STEPS_MAX;

// 待機室で変えたそのステップの時間。並べ替えた並び（ADR 0045）では添えた識別子（足したステップも）で
// 引き、添えていなければ位置で引く。
export function changedStepMinutesOf(
  stepMinutes: StepMinutesMap,
  phase: { phase: 1 | 2 | 3; step: number; stepId?: string },
): number | undefined {
  const key = StepMinutesKeySchema.safeParse(
    phase.stepId ?? `${phase.phase}-${phase.step}`,
  );
  return key.success ? stepMinutes[key.data] : undefined;
}

export const StepMinutesSchema = z
  .int()
  .min(STEP_MINUTES_MIN)
  .max(STEP_MINUTES_MAX);

export const StepMinutesMapSchema = z
  .partialRecord(StepMinutesKeySchema, StepMinutesSchema)
  .refine(
    (map) => Object.keys(map).length <= STEP_MINUTES_KEYS_MAX,
    "時間を変えたステップが多すぎます",
  );
export type StepMinutesMap = z.infer<typeof StepMinutesMapSchema>;
