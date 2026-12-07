"use client";

import { createContext, type ReactNode, useContext } from "react";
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
