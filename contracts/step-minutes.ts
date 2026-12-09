// 待機室で決める、ステップごとの目安の時間（分）。開始待ちの間に参加者の誰でも変えられ
// （ADR 0025）、RoomDO が真実を持つ。変えていないステップは既定の時間を使う。
import { z } from "zod";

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

// 待機室で変えたそのステップの時間。並べ替えた並び（ADR 0045）では添えた識別子で引き、
// 添えていなければ位置で引く。足したステップ（"x" の識別子）は変えた時間を持たない。
export function changedStepMinutesOf(
  stepMinutes: StepMinutesMap,
  phase: { phase: 1 | 2 | 3; step: number; stepId?: string },
): number | undefined {
  const key = StepKeySchema.safeParse(
    phase.stepId ?? `${phase.phase}-${phase.step}`,
  );
  return key.success ? stepMinutes[key.data] : undefined;
}

export const StepMinutesSchema = z
  .int()
  .min(STEP_MINUTES_MIN)
  .max(STEP_MINUTES_MAX);

export const StepMinutesMapSchema = z.partialRecord(
  StepKeySchema,
  StepMinutesSchema,
);
export type StepMinutesMap = z.infer<typeof StepMinutesMapSchema>;
