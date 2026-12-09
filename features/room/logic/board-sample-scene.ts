// 盤面の見本で、選んだステップの画面に何が出ているかを決める。
// 「直前の決定の後（決定の無いフェーズはそのフェーズの最初）から、選んだステップまで」に通ったステップで決めるので、
// 外したステップの印は付かない（投票を外すと決定に票が無い、など）。
import type { FlowStep, PhaseNumber, StepKind } from "@/contracts/room-flow";

export type BoardSampleScene = {
  key: string;
  kind: StepKind;
  phase: PhaseNumber;
  // 盤面に並んでいるか（書くの間は自分だけの付箋）。
  shared: boolean;
  // グループの枠が付いているか。
  grouped: boolean;
  // 2軸の上に置いているか。
  mapped: boolean;
  // 票のシールが付いているか。
  voted: boolean;
  // 決定のスタンプが押されたか。
  decided: boolean;
};

export function boardSampleSceneAt(
  steps: readonly FlowStep[],
  key: string,
): BoardSampleScene | null {
  const index = steps.findIndex((step) => step.key === key);
  if (index < 0) return null;
  // 直前の決定の後（決定の無いフェーズでは、そのフェーズの最初）から、選んだステップまで。
  let start = index;
  while (
    start > 0 &&
    steps[start - 1].kind !== "decide" &&
    steps[start - 1].phase === steps[index].phase
  )
    start -= 1;
  const round = steps.slice(start, index + 1);
  const passed = (kind: StepKind) => round.some((step) => step.kind === kind);
  const current = steps[index];
  return {
    key: current.key,
    kind: current.kind,
    phase: current.phase,
    shared: current.kind !== "write" || passed("share"),
    grouped: passed("group"),
    mapped: passed("map"),
    voted: passed("vote"),
    decided: current.kind === "decide",
  };
}
