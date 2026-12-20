// 成果を残して終えられるか（outcome:publish）の条件。押した時と、完了の予告の時間が過ぎた時に見る。
import { listOrderedFlowSteps } from "../../contracts/flow-steps";
import {
  isIdeaDecisionStep,
  isResultStep,
  type RoomPhase,
} from "../../contracts/phase";
import { getDecision } from "./decisions";
import { getFlowSteps, hasArrangedFlowSteps } from "./flow-steps";
import { hasCandidateNotes } from "./notes";

// 成果を残せるのは、アイデアを決める 3-5 と、決めたアイデアのあるフリーボード。どちらもアイデアを
// 決めてから。自由に並べたルーム（ADR 0045）は、流れの最後のステップで残せる。アイデアの決定が
// 無い並びでも完了でき、最後が候補のある決定なら決めるまで待つ。
export function canPublishOutcome(sql: SqlStorage, phase: RoomPhase): boolean {
  if (phase.kind === "free") return getDecision(sql, 3) !== null;
  if (phase.kind !== "step") return false;
  if (!hasArrangedFlowSteps(sql))
    return isIdeaDecisionStep(phase) && getDecision(sql, 3) !== null;
  const last = listOrderedFlowSteps(getFlowSteps(sql)).at(-1);
  if (!last || last.phase !== phase.phase || last.step !== phase.step)
    return false;
  return !(
    isResultStep(phase) &&
    hasCandidateNotes(sql, phase.phase) &&
    getDecision(sql, phase.phase) === null
  );
}
