import { stepNameKeyOf } from "@/contracts/flow-steps";
import {
  isResultStep,
  type RoomPhase,
  type RoomStepPhase,
} from "@/contracts/phase";
import { type FlowStep, listFlowSteps, ROOM_FLOW } from "@/contracts/room-flow";
import type { AdvanceNotice } from "@/contracts/room-protocol";

// 予告を出せる工程。流れのステップと、投票・決定へ進むフリーボード。
export type AdvanceFromPhase =
  | RoomStepPhase
  | Extract<RoomPhase, { kind: "free" }>;

// 「次のステップへ」で進む先。RoomDO と同じく、ボードに並べるステップ（外したステップは
// 並ばず、並べ替えたルームはその順、ADR 0045）の次の位置。最終ステップの次は無い
// （成果の公開は別の操作）。フリーボードの次は、アイデアのフェーズの決定。
export function nextFlowStepOf(
  phase: RoomPhase,
  steps: readonly FlowStep[],
): RoomStepPhase | null {
  const next =
    phase.kind === "free"
      ? steps.find((item) => item.phase === 3 && item.kind === "decide")
      : phase.kind === "step"
        ? stepAfter(phase, steps)
        : undefined;
  return next ? { kind: "step", phase: next.phase, step: next.step } : null;
}

// 並びの次の位置。並びに無い位置からは、RoomDO と同じく後ろで最初のステップ。
function stepAfter(
  phase: { phase: number; step: number },
  steps: readonly FlowStep[],
): FlowStep | undefined {
  const index = steps.findIndex(
    (item) => item.phase === phase.phase && item.step === phase.step,
  );
  if (index >= 0) return steps[index + 1];
  return steps.find(
    (item) =>
      item.phase > phase.phase ||
      (item.phase === phase.phase && item.step > phase.step),
  );
}

// 外したステップを飛ばした「次のステップへ」の行き先（並べ替えていないルーム）。
export function getNextStepPhase(
  phase: RoomPhase,
  skippedSteps: readonly string[] = [],
): RoomStepPhase | null {
  return nextFlowStepOf(phase, listFlowSteps(skippedSteps));
}

// 「次:」の短い呼び方（nextLabels）を引く鍵。nextLabels は既定の並びの手前のステップの鍵で
// 次を示すので、次のステップの名前の鍵（並べ替えても種類の名前）のひとつ手前を返す。
// フェーズをまたぐときと最後のステップでは、そのフェーズの最後の鍵（次のフェーズ・成果を示す）。
export function nextLabelKeyOf(
  phase: AdvanceFromPhase,
  steps: readonly FlowStep[],
): string {
  const next = nextFlowStepOf(phase, steps);
  const nextItem = next
    ? steps.find((item) => item.phase === next.phase && item.step === next.step)
    : undefined;
  if (phase.kind === "free") {
    if (!nextItem) return "free";
    const [p, s] = stepNameKeyOf(nextItem).split("-");
    return `${p}-${Number(s) - 1}`;
  }
  if (!nextItem || nextItem.phase !== phase.phase)
    return `${phase.phase}-${ROOM_FLOW[phase.phase].length}`;
  const [p, s] = stepNameKeyOf(nextItem).split("-");
  return `${p}-${Number(s) - 1}`;
}

// 外したステップを飛ばした「次:」の鍵（並べ替えていないルーム）。
export function getNextLabelKey(
  phase: AdvanceFromPhase,
  skippedSteps: readonly string[] = [],
): string {
  return nextLabelKeyOf(phase, listFlowSteps(skippedSteps));
}

// 開始待ちで外したステップを飛ばして、同じフェーズの投票・決定へ入るか。飛ばさなければ
// 手前のステップで候補の有無を確かめていたので、RoomDO と同じく候補を求める。投票・決定かは
// 次のステップの種類で決める。並べ替えたルーム（種類を添える、ADR 0045）は、RoomDO と同じく
// 材料のないステップを空のまま進めるので、この確かめをしない。
export function skipsIntoCandidateStep(
  phase: RoomPhase,
  skippedSteps: readonly string[],
): boolean {
  if (phase.kind !== "step" || phase.stepKind !== undefined) return false;
  const steps = listFlowSteps(skippedSteps);
  const next = nextFlowStepOf(phase, steps);
  const following = nextFlowStepOf(phase, listFlowSteps([]));
  const nextKind = steps.find(
    (item) => item.phase === next?.phase && item.step === next?.step,
  )?.kind;
  return (
    next !== null &&
    next.phase === phase.phase &&
    next.step !== following?.step &&
    (nextKind === "vote" || nextKind === "decide")
  );
}

// 板の「次へ」を止めるか（候補・決定の条件。予告・投票の完了は別に見る）。RoomDO の
// getAdvanceBlock にそろえる。自由に並べたルーム（RoomDO が種類を添える、ADR 0045）は、
// 材料のないステップを空のまま進め、決定のステップは候補があれば決めるまで止める。
export function isBoardAdvanceBlocked({
  phase,
  candidateCount,
  decided,
  skippedSteps,
}: {
  phase: RoomPhase;
  candidateCount: number;
  decided: boolean;
  skippedSteps: readonly string[];
}): boolean {
  if (phase.kind !== "step") return false;
  if (phase.stepKind !== undefined)
    return isResultStep(phase) && candidateCount > 0 && !decided;
  return (
    (isResultStep(phase) && (!decided || candidateCount === 0)) ||
    (phase.step > 2 && !isResultStep(phase) && candidateCount === 0) ||
    (candidateCount === 0 && skipsIntoCandidateStep(phase, skippedSteps))
  );
}

// 予告の残り秒。配られた終了時刻を、サーバー時刻との差で手元の時計に合わせる。
export function getAdvanceNoticeSecondsLeft(
  endsAt: number,
  serverOffsetMs: number,
  now: number,
): number {
  return Math.max(0, Math.ceil((endsAt - (now + serverOffsetMs)) / 1000));
}

export type AdvanceNoticeCause = "member" | "self" | "votes" | "timer";

/**
 * 予告の帯の 1 行目に出す理由。投票の予告は、自分が票を使い切っていないまま時間切れで出たなら
 * （接続中が 1 人のときだけ起きる。ADR 0037 の 1 人の例外）「時間になりました」と伝える。
 */
export function advanceNoticeCauseOf({
  notice,
  currentUserId,
  timerEnded,
  votesUsedUp,
}: {
  notice: { trigger: AdvanceNotice["trigger"]; initiatorUserId: string | null };
  currentUserId: string;
  timerEnded: boolean;
  votesUsedUp: boolean;
}): AdvanceNoticeCause {
  if (notice.trigger === "member")
    return notice.initiatorUserId === currentUserId ? "self" : "member";
  if (notice.trigger === "votes" && timerEnded && !votesUsedUp) return "timer";
  return notice.trigger;
}
