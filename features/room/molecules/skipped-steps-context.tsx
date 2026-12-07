"use client";

import { createContext, type ReactNode, useContext } from "react";
import { VOTING_STEP_BY_PHASE } from "@/contracts/phase";
import type { SkippedSteps } from "@/contracts/skipped-steps";

// 開始待ちで外したステップを、ボードの中のステップの並び・予告・決定の操作へ配る。
// 真実は RoomDO にあり、ここは useRoomState が畳み込んだ値をそのまま渡すだけ。
const SkippedStepsContext = createContext<SkippedSteps>([]);

export function SkippedStepsProvider({
  skippedSteps,
  children,
}: {
  skippedSteps: SkippedSteps;
  children: ReactNode;
}) {
  return (
    <SkippedStepsContext.Provider value={skippedSteps}>
      {children}
    </SkippedStepsContext.Provider>
  );
}

export function useBoardSkippedSteps(): SkippedSteps {
  return useContext(SkippedStepsContext);
}

// そのステップを開始待ちで外したか。
export function isSkippedStep(
  skippedSteps: SkippedSteps,
  phase: number,
  step: number,
): boolean {
  const key = `${phase}-${step}`;
  return skippedSteps.some((skipped) => skipped === key);
}

// "1-5" のようなステップの鍵から、そのフェーズの投票を開始待ちで外したか。
export function isVotingSkippedIn(
  phaseKey: string,
  skippedSteps: SkippedSteps,
): boolean {
  const phase = Number(phaseKey.split("-")[0]);
  if (phase !== 1 && phase !== 2 && phase !== 3) return false;
  return isSkippedStep(skippedSteps, phase, VOTING_STEP_BY_PHASE[phase]);
}
