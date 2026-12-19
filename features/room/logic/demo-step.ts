import { DEMO_THEMES, type DemoRoom } from "@/contracts/demo-room";
import {
  isPersonalWritingStep,
  isResultStep,
  isVotingStep,
  type RoomPhase,
} from "@/contracts/phase";

// 展示のデモで、進行役が次に押すこと。見本を入れる → 次へ、最後だけ成果を見る。
export type DemoAction = "fill" | "next" | "publish";

type Board = {
  phase: RoomPhase;
  // 進行役の付箋の本文。
  ownContents: readonly string[];
  hasVoted: boolean;
  hasDecision: boolean;
};

export function nextDemoAction(
  demo: DemoRoom,
  { phase, ownContents, hasVoted, hasDecision }: Board,
): DemoAction | null {
  if (phase.kind !== "step") return null;
  if (isPersonalWritingStep(phase)) {
    const samples = DEMO_THEMES[demo.theme].notes[phase.phase];
    return ownContents.some((content) => samples.includes(content))
      ? "next"
      : "fill";
  }
  if (isVotingStep(phase)) return hasVoted ? "next" : "fill";
  if (isResultStep(phase)) {
    if (!hasDecision) return "fill";
    return phase.phase === 3 ? "publish" : "next";
  }
  return "next";
}
