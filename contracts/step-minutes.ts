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

// ステップの変更の鍵。並べ替えた並び（ADR 0045）では添えた識別子、添えていなければ位置で作る。
// PHASE_STEP_COUNTS の範囲のステップと、既定の識別子は必ず STEP_KEYS にある。
export function stepKeyOf(phase: {
  phase: 1 | 2 | 3;
  step: number;
  stepId?: string;
}): StepKey {
  return StepKeySchema.parse(phase.stepId ?? `${phase.phase}-${phase.step}`);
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
