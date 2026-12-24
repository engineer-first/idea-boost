"use client";

import { useEffect, useRef, useState } from "react";
import type { DemoThemeId } from "@/contracts/demo-theme-id";
import type { FlowSteps } from "@/contracts/flow-steps";
import { getRoomRecipe } from "@/contracts/room-recipes";
import type { RoomSetup } from "@/contracts/room-setup";
import {
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_MIND_MAP,
} from "@/contracts/room-start-choice";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import type { StepMinutesKey, StepMinutesMap } from "@/contracts/step-minutes";
import {
  peekPendingRoomRecipe,
  savePendingMindMapCenter,
  takePendingRoomRecipe,
} from "@/lib/room-client/pending-room-recipe";
import { applyRoomRecipe, roomRecipeSetupOf } from "./room-recipe";
import { roomSetupOf } from "./room-setup";

type Options = {
  roomId: string;
  // ルームの状態（snapshot）が届いたか。届いた後も当てられない（サーバーが扱えない）控えは待たない。
  loaded: boolean;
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
  // ルームの並び（ADR 0045）。問いのグループ化を持つ見本は、それを足した並びを送る。
  flowSteps?: { value: FlowSteps | null; arrange: (steps: FlowSteps) => void };
  // 作るときにフリーボードを選んだ部屋で、進め方をフリーボードにする。
  chooseFreeBoard: () => void;
  // 作るときにアイデアだけ出すを選んだ部屋で、アイデアのフェーズから始めるにする。
  chooseIdeasOnly: () => void;
  // 展示のデモの入口から作った部屋を、デモのルームにする。
  chooseDemo: (theme: DemoThemeId) => void;
};

// 部屋を作る画面で選んだ流れの見本（またはフリーボード）を、作った本人の開始待ちで 1 回だけ当てる。
// 当てた後は開始待ちの設定そのものなので、全員に届き、誰でも 1 つずつ変えられる（ADR 0025）。
// 戻り値は、選んだ進み方をまだ当てていないか。当てる前の開始待ちの設定は既定（本流）のままなので、
// その間に流れを描くと、選んだのと違う進み方が一瞬見える。
export function useRoomRecipe({
  roomId,
  loaded,
  ready,
  ideasOnlyReady,
  customReady,
  applyCustomSetup,
  skippedSteps,
  stepMinutes,
  replaceSkippedSteps,
  changeStepMinutes,
  flowSteps,
  chooseFreeBoard,
  chooseIdeasOnly,
  chooseDemo,
}: Options): boolean {
  const applied = useRef(false);
  // 控えはタブのストレージにあり、サーバーの描画では読めない。読めるまでは「待っている」とする。
  const [waiting, setWaiting] = useState(true);
  useEffect(() => {
    if (applied.current) return;
    const pending = peekPendingRoomRecipe(roomId);
    if (pending === null) {
      setWaiting(false);
      return;
    }
    const blocked =
      !ready ||
      (!ideasOnlyReady && pending === ROOM_START_IDEAS_ONLY) ||
      (!customReady &&
        ((typeof pending === "object" && pending.kind === "custom") ||
          pending === ROOM_START_MIND_MAP));
    if (blocked) {
      // 状態が届いても当てられないなら、控えは残したまま、届いた設定を見せる。
      setWaiting(!loaded);
      return;
    }
    applied.current = true;
    // 送った設定は各 hook が返事を待つ間も先に見せるので、同じ描画で待ちを終える。
    setWaiting(false);
    const recipeId = takePendingRoomRecipe(roomId);
    if (!recipeId) return;
    if (typeof recipeId === "object" && recipeId.kind === "demo") {
      chooseDemo(recipeId.theme);
      return;
    }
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
    applyRoomRecipe(roomRecipeSetupOf(getRoomRecipe(recipeId)), {
      skippedSteps,
      stepMinutes,
      replaceSkippedSteps,
      changeStepMinutes,
      flowSteps,
    });
  }, [
    loaded,
    ready,
    ideasOnlyReady,
    customReady,
    applyCustomSetup,
    roomId,
    skippedSteps,
    stepMinutes,
    replaceSkippedSteps,
    changeStepMinutes,
    flowSteps,
    chooseFreeBoard,
    chooseIdeasOnly,
    chooseDemo,
  ]);
  return waiting;
}
