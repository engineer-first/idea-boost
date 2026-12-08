"use client";

import { useEffect, useRef } from "react";
import {
  getRoomRecipe,
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
} from "@/contracts/room-recipes";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import type { StepKey, StepMinutesMap } from "@/contracts/step-minutes";
import {
  peekPendingRoomRecipe,
  takePendingRoomRecipe,
} from "@/lib/room-client/pending-room-recipe";
import { applyRoomRecipe } from "./room-recipe";

type Options = {
  roomId: string;
  // 外すステップとステップの時間を変えられる状態（開始待ちで、つながっていて、サーバーが対応している）。
  ready: boolean;
  // 始めるフェーズを変えられる状態。扱えないサーバーの間は、アイデアだけ出すの控えを消さずに待つ。
  ideasOnlyReady: boolean;
  skippedSteps: SkippedSteps;
  stepMinutes: StepMinutesMap;
  replaceSkippedSteps: (skippedSteps: SkippedSteps) => void;
  changeStepMinutes: (step: StepKey, minutes: number) => void;
  // 作るときにフリーボードを選んだ部屋で、進め方をフリーボードにする。
  chooseFreeBoard: () => void;
  // 作るときにアイデアだけ出すを選んだ部屋で、アイデアのフェーズから始めるにする。
  chooseIdeasOnly: () => void;
};

// 部屋を作る画面で選んだ流れの見本（またはフリーボード）を、作った本人の開始待ちで 1 回だけ当てる。
// 当てた後は開始待ちの設定そのものなので、全員に届き、誰でも 1 つずつ変えられる（ADR 0025）。
export function useRoomRecipe({
  roomId,
  ready,
  ideasOnlyReady,
  skippedSteps,
  stepMinutes,
  replaceSkippedSteps,
  changeStepMinutes,
  chooseFreeBoard,
  chooseIdeasOnly,
}: Options): void {
  const applied = useRef(false);
  useEffect(() => {
    if (!ready || applied.current) return;
    if (
      !ideasOnlyReady &&
      peekPendingRoomRecipe(roomId) === ROOM_START_IDEAS_ONLY
    )
      return;
    applied.current = true;
    const recipeId = takePendingRoomRecipe(roomId);
    if (!recipeId) return;
    if (recipeId === ROOM_START_FREE_BOARD) {
      chooseFreeBoard();
      return;
    }
    // ステップと時間は既定（課題からアイデアまでと同じ）のまま、アイデアのフェーズから始める。
    if (recipeId === ROOM_START_IDEAS_ONLY) {
      chooseIdeasOnly();
      return;
    }
    applyRoomRecipe(getRoomRecipe(recipeId), {
      skippedSteps,
      stepMinutes,
      replaceSkippedSteps,
      changeStepMinutes,
    });
  }, [
    ready,
    ideasOnlyReady,
    roomId,
    skippedSteps,
    stepMinutes,
    replaceSkippedSteps,
    changeStepMinutes,
    chooseFreeBoard,
    chooseIdeasOnly,
  ]);
}
