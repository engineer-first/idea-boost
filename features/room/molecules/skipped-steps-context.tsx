"use client";

import { createContext, type ReactNode, useContext } from "react";
import {
  boardFlowStepsOf,
  type FlowSteps,
  stepNameKeyOf,
} from "@/contracts/flow-steps";
import type { FlowStep } from "@/contracts/room-flow";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { DEFAULT_START_PHASE, type StartPhase } from "@/contracts/start-phase";

// 開始待ちで外したステップ・ルームのステップの並び（ADR 0045）と始めるフェーズを、
// ボードの中のステップの並び・予告・決定の操作へ配る。並びを配らない旧サーバーでは並びは null。
// 真実は RoomDO にあり、ここは useRoomState が畳み込んだ値をそのまま渡すだけ。
const SkippedStepsContext = createContext<SkippedSteps>([]);
const FlowStepsContext = createContext<FlowSteps | null>(null);
// 外したステップ・並びがルームから届いたか。届く前の既定の並びは、選んだ進み方と違うことがある。
const FlowStepsKnownContext = createContext(true);

export function SkippedStepsProvider({
  skippedSteps,
  flowSteps = null,
  known = true,
  children,
}: {
  skippedSteps: SkippedSteps;
  // ルームのステップの並び（ADR 0045）。渡さなければ外したステップから今と同じ並びを作る。
  flowSteps?: FlowSteps | null;
  // ルームの状態（snapshot）が届いたか。届く前は、並びで変わる表示（ステップの並び・次・進み具合）を描かない。
  known?: boolean;
  children: ReactNode;
}) {
  return (
    <SkippedStepsContext.Provider value={skippedSteps}>
      <FlowStepsContext.Provider value={flowSteps}>
        <FlowStepsKnownContext.Provider value={known}>
          {children}
        </FlowStepsKnownContext.Provider>
      </FlowStepsContext.Provider>
    </SkippedStepsContext.Provider>
  );
}

export function useBoardFlowStepsKnown(): boolean {
  return useContext(FlowStepsKnownContext);
}

function useBoardSkippedSteps(): SkippedSteps {
  return useContext(SkippedStepsContext);
}

// 始めるフェーズ（課題から／アイデアから）を、ステップの並び・現在地へ配る。
// アイデアから始めた部屋は、課題・問いのフェーズを並べない。真実は RoomDO にある。
const StartPhaseContext = createContext<StartPhase>(DEFAULT_START_PHASE);

export function StartPhaseProvider({
  startPhase,
  children,
}: {
  startPhase: StartPhase;
  children: ReactNode;
}) {
  return (
    <StartPhaseContext.Provider value={startPhase}>
      {children}
    </StartPhaseContext.Provider>
  );
}

// ステップガイドを自動で開くか。展示のデモでは開かず、ボタンで進める流れを止めない。
// ルームの状態が届く前は、デモかどうかが分からないので待つ。「進め方」からはいつでも開ける。
export type StepGuideAutoOpen = "open" | "skip" | "wait";
export const StepGuideAutoOpenContext =
  createContext<StepGuideAutoOpen>("open");

export function useStepGuideAutoOpen(): StepGuideAutoOpen {
  return useContext(StepGuideAutoOpenContext);
}

export function useBoardStartPhase(): StartPhase {
  return useContext(StartPhaseContext);
}

// ボードに並べるステップ。step は進行状態と比べる位置、key は名前を引く識別子。
export function useBoardFlowSteps(): readonly FlowStep[] {
  return boardFlowStepsOf(
    useContext(FlowStepsContext),
    useBoardSkippedSteps(),
    useBoardStartPhase(),
  );
}

// そのフェーズの投票を外したか。通るフェーズに投票のステップが無ければ外した（ADR 0045）。
export function isVotingSkippedInSteps(
  steps: readonly FlowStep[],
  phase: number,
): boolean {
  return (
    steps.some((item) => item.phase === phase) &&
    !steps.some((item) => item.phase === phase && item.kind === "vote")
  );
}

export function useBoardVotingSkipped(phase: number): boolean {
  return isVotingSkippedInSteps(useBoardFlowSteps(), phase);
}

// その位置のステップの名前を引く鍵（"3-4" の形）。並べ替えたルームでは、その位置にある種類の名前。
export function stepNameKeyAt(
  steps: readonly FlowStep[],
  phase: { phase: number; step: number },
): string {
  const item = steps.find(
    (candidate) =>
      candidate.phase === phase.phase && candidate.step === phase.step,
  );
  return item ? stepNameKeyOf(item) : `${phase.phase}-${phase.step}`;
}
