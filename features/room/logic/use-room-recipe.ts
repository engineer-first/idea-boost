"use client";

import { useEffect, useRef } from "react";
import { listFlowSteps } from "@/contracts/room-flow";
import { getRoomRecipe } from "@/contracts/room-recipes";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import {
  type StepKey,
  type StepMinutesMap,
  stepKeyOf,
} from "@/contracts/step-minutes";
import { takePendingRoomRecipe } from "@/lib/room-client/pending-room-recipe";
import { getPlannedStepMinutes } from "./step-minutes";

type Options = {
  roomId: string;
  // 外すステップとステップの時間を変えられる状態（開始待ちで、つながっていて、サーバーが対応している）。
  ready: boolean;
  stepMinutes: StepMinutesMap;
  replaceSkippedSteps: (skippedSteps: SkippedSteps) => void;
  changeStepMinutes: (step: StepKey, minutes: number) => void;
};

// 部屋を作る画面で選んだ流れの見本を、作った本人の開始待ちで 1 回だけ当てる。
// 当てた後は開始待ちの設定そのものなので、全員に届き、誰でも 1 つずつ変えられる（ADR 0025）。
export function useRoomRecipe({
  roomId,
  ready,
  stepMinutes,
  replaceSkippedSteps,
  changeStepMinutes,
}: Options): void {
  const applied = useRef(false);
  useEffect(() => {
    if (!ready || applied.current) return;
    applied.current = true;
    const recipeId = takePendingRoomRecipe(roomId);
    if (!recipeId) return;
    const recipe = getRoomRecipe(recipeId);
    if (recipe.skippedSteps.length > 0)
      replaceSkippedSteps(recipe.skippedSteps);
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
  }, [ready, roomId, stepMinutes, replaceSkippedSteps, changeStepMinutes]);
}
