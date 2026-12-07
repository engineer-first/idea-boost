// 開始待ちで外したステップ。中の参加者なら誰でも変えられ（ADR 0025）、RoomDO が真実を持つ。
// 外せるのは、外しても前後のステップが成り立つものだけにする。書く・共有・決定は
// 次のステップの材料を作るので外せない。投票を外した決定は、共有した付箋から直接選ぶ。
import { z } from "zod";

// z.enum に渡すため鍵を書き並べる。正本は room-flow.ts の外せる種類（SKIPPABLE_STEP_KINDS）で、
// 一致は contracts/room-flow.spec.ts で確かめる。
export const SKIPPABLE_STEP_KEYS = ["1-3", "1-4", "2-3", "3-3", "3-4"] as const;

export const SkippableStepKeySchema = z.enum(SKIPPABLE_STEP_KEYS);
export type SkippableStepKey = z.infer<typeof SkippableStepKeySchema>;

export const SkippedStepsSchema = z
  .array(SkippableStepKeySchema)
  .max(SKIPPABLE_STEP_KEYS.length)
  .refine((keys) => new Set(keys).size === keys.length, {
    message: "同じステップを重ねて外せません",
  });
export type SkippedSteps = z.infer<typeof SkippedStepsSchema>;

export function isSkippableStepKey(key: string): key is SkippableStepKey {
  return (SKIPPABLE_STEP_KEYS as readonly string[]).includes(key);
}
