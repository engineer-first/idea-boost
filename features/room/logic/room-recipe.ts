import { listFlowSteps } from "@/contracts/room-flow";
import type { RoomRecipe } from "@/contracts/room-recipes";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import {
  type StepKey,
  type StepMinutesMap,
  stepKeyOf,
} from "@/contracts/step-minutes";
import { getPlannedStepMinutes } from "./step-minutes";

type Current = {
  skippedSteps: SkippedSteps;
  stepMinutes: StepMinutesMap;
  replaceSkippedSteps: (skippedSteps: SkippedSteps) => void;
  changeStepMinutes: (step: StepKey, minutes: number) => void;
};

// 流れの見本を開始待ちの設定（外したステップ・ステップの時間）として当てる。
// 今と違うものだけを送る。送った後は全員に届き、誰でも 1 つずつ変えられる（ADR 0025）。
export function applyRoomRecipe(
  recipe: RoomRecipe,
  {
    skippedSteps,
    stepMinutes,
    replaceSkippedSteps,
    changeStepMinutes,
  }: Current,
): void {
  const sameSkips =
    skippedSteps.length === recipe.skippedSteps.length &&
    recipe.skippedSteps.every((key) => skippedSteps.includes(key));
  if (!sameSkips) replaceSkippedSteps(recipe.skippedSteps);
  for (const { phase, step } of listFlowSteps(recipe.skippedSteps)) {
    const key = stepKeyOf({ phase, step });
    const minutes = recipe.stepMinutes[key];
    if (
      minutes !== undefined &&
      minutes !==
        getPlannedStepMinutes({ kind: "step", phase, step }, stepMinutes)
    )
      changeStepMinutes(key, minutes);
  }
}
