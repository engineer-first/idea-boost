import { isPhaseStep, isResultStep, type RoomPhase } from "@/contracts/phase";
import type { FlowStep } from "@/contracts/room-flow";

// 板の完了（成果を残す）。RoomDO の canPublishOutcome にそろえる。
// - 並べ替えていないルーム：今と同じく 3-5 で、アイデアを決めたら完了できる。
// - 自由に並べたルーム（RoomDO が種類を添える、ADR 0045）：流れの最後のステップで完了できる。
//   アイデアの決定が無い並びでも完了でき、最後が候補のある決定なら決めるまで待つ。
// フリーボードは呼び出し側で扱う（工程が無く、アイデアを決めたらいつでも完了できる）。
export function boardCompletionOf({
  phase,
  flowSteps,
  ideaDecided,
  candidateCount,
}: {
  phase: RoomPhase;
  flowSteps: readonly FlowStep[];
  ideaDecided: boolean;
  candidateCount: number;
}): { isFinalStep: boolean; canComplete: boolean } {
  if (phase.kind !== "step") return { isFinalStep: false, canComplete: false };
  if (phase.stepKind === undefined) {
    const isFinalStep = isPhaseStep(phase, 3, 5);
    return { isFinalStep, canComplete: isFinalStep && ideaDecided };
  }
  const last = flowSteps.at(-1);
  const isFinalStep =
    last !== undefined &&
    last.phase === phase.phase &&
    last.step === phase.step;
  const waitsForDecision =
    isResultStep(phase) && candidateCount > 0 && !ideaDecided;
  return { isFinalStep, canComplete: isFinalStep && !waitsForDecision };
}
