import { listFlowSteps } from "@/contracts/room-flow";
import {
  ROOM_RECIPES,
  type RoomRecipe,
  type RoomRecipeId,
} from "@/contracts/room-recipes";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import {
  type StepMinutesKey,
  type StepMinutesMap,
  stepKeyOf,
} from "@/contracts/step-minutes";
import { getPlannedStepMinutes } from "./step-minutes";

type Current = {
  skippedSteps: SkippedSteps;
  // 並べ替えたルーム（ADR 0045）。外すステップが同じでも送り直し、RoomDO に並べ替えをやめさせる。
  arranged?: boolean;
  stepMinutes: StepMinutesMap;
  replaceSkippedSteps: (skippedSteps: SkippedSteps) => void;
  changeStepMinutes: (step: StepMinutesKey, minutes: number) => void;
};

// 流れの見本を開始待ちの設定（外したステップ・ステップの時間）として当てる。
// 今と違うものだけを送る。送った後は全員に届き、誰でも 1 つずつ変えられる（ADR 0025）。
export function applyRoomRecipe(
  recipe: Pick<RoomRecipe, "skippedSteps" | "stepMinutes">,
  {
    skippedSteps,
    stepMinutes,
    arranged = false,
    replaceSkippedSteps,
    changeStepMinutes,
  }: Current,
): void {
  const sameSkips =
    skippedSteps.length === recipe.skippedSteps.length &&
    recipe.skippedSteps.every((key) => skippedSteps.includes(key));
  if (!sameSkips || arranged) replaceSkippedSteps(recipe.skippedSteps);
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

// いまの開始待ちの設定と、外したステップも時間もそろう見本。どれとも違えば null。
export function findCurrentRoomRecipe(
  skippedSteps: SkippedSteps,
  stepMinutes: StepMinutesMap,
): RoomRecipeId | null {
  const recipe = ROOM_RECIPES.find(
    (candidate) =>
      candidate.skippedSteps.length === skippedSteps.length &&
      candidate.skippedSteps.every((key) => skippedSteps.includes(key)) &&
      listFlowSteps(candidate.skippedSteps).every(
        ({ phase, step }) =>
          candidate.stepMinutes[stepKeyOf({ phase, step })] ===
          getPlannedStepMinutes({ kind: "step", phase, step }, stepMinutes),
      ),
  );
  return recipe?.id ?? null;
}
