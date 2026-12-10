"use client";

import { useEffect, useRef } from "react";
import {
  getRoomRecipe,
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_MIND_MAP,
} from "@/contracts/room-recipes";
import type { RoomSetup } from "@/contracts/room-setup";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import type { StepMinutesKey, StepMinutesMap } from "@/contracts/step-minutes";
import {
  peekPendingRoomRecipe,
  savePendingMindMapCenter,
  takePendingRoomRecipe,
} from "@/lib/room-client/pending-room-recipe";
import { applyRoomRecipe } from "./room-recipe";
import { roomSetupOf } from "./room-setup";

type Options = {
  roomId: string;
  // 外すステップとステップの時間を変えられる状態（開始待ちで、つながっていて、サーバーが対応している）。
  ready: boolean;
  // 始めるフェーズを変えられる状態。扱えないサーバーの間は、アイデアだけ出すの控えを消さずに待つ。
  ideasOnlyReady: boolean;
  // 自分で組み立てた流れの設定（進め方・始めるフェーズ・2軸・道具・付箋の形を含む）をすべて変えられる状態。
  customReady: boolean;
  // 自分で組み立てた流れの設定一式を当てる。
  applyCustomSetup: (setup: RoomSetup) => void;
  skippedSteps: SkippedSteps;
  stepMinutes: StepMinutesMap;
  replaceSkippedSteps: (skippedSteps: SkippedSteps) => void;
  changeStepMinutes: (step: StepMinutesKey, minutes: number) => void;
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
  customReady,
  applyCustomSetup,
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
    const pending = peekPendingRoomRecipe(roomId);
    if (!ideasOnlyReady && pending === ROOM_START_IDEAS_ONLY) return;
    if (
      !customReady &&
      ((typeof pending === "object" && pending !== null) ||
        pending === ROOM_START_MIND_MAP)
    )
      return;
    applied.current = true;
    const recipeId = takePendingRoomRecipe(roomId);
    if (!recipeId) return;
    if (typeof recipeId === "object") {
      applyCustomSetup(recipeId.setup);
      return;
    }
    if (recipeId === ROOM_START_FREE_BOARD) {
      chooseFreeBoard();
      return;
    }
    // マインドマップはフリーボードにし（吹き出しで書き、枝の形で自動に並べる）、始まったらテーマを真ん中の付箋に置く。
    if (recipeId === ROOM_START_MIND_MAP) {
      applyCustomSetup(roomSetupOf(ROOM_START_MIND_MAP));
      savePendingMindMapCenter(roomId);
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
    customReady,
    applyCustomSetup,
    roomId,
    skippedSteps,
    stepMinutes,
    replaceSkippedSteps,
    changeStepMinutes,
    chooseFreeBoard,
    chooseIdeasOnly,
  ]);
}
