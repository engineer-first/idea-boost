import type { RoomPhase } from "@/contracts/phase";

import { PHASE_NUMBERS, type PhaseNumber } from "@/contracts/room-flow";

// フェーズの番号は、ステップの並び（contracts/room-flow.ts）と同じ定義を使う。
export { PHASE_NUMBERS, type PhaseNumber };

export const PHASE_LABELS: Record<PhaseNumber, string> = {
  1: "課題整理",
  2: "問いの整理",
  3: "アイデア決定",
};

export type PhaseProgressState = "completed" | "current" | "upcoming";

export function getPhaseProgressState(
  phase: RoomPhase,
  targetPhase: PhaseNumber,
): PhaseProgressState {
  // フリーボードは 3 つのフェーズを通らないので、どれも「これから」とする。
  if (phase.kind !== "step") return "upcoming";
  if (targetPhase < phase.phase) return "completed";
  if (targetPhase === phase.phase) return "current";
  return "upcoming";
}

// ボード上の狭い場所で使う、フェーズの番号。
export const PHASE_MARKERS = { 1: "①", 2: "②", 3: "③" } as const;
