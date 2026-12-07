import {
  getNextRoomPhase,
  isResultStep,
  isVotingStep,
  type RoomPhase,
  type RoomStepPhase,
} from "@/contracts/phase";

// 予告を出せる工程。流れのステップと、投票・決定へ進むフリーボード。
export type AdvanceFromPhase =
  | RoomStepPhase
  | Extract<RoomPhase, { kind: "free" }>;

// 「次のステップへ」で進む先。RoomDO と同じく、開始待ちで外したステップは飛ばす。
// 最終ステップ（3-5）の次は無い（成果の公開は別の操作）。フリーボードの次はドット投票。
export function getNextStepPhase(
  phase: RoomPhase,
  skippedSteps: readonly string[] = [],
): RoomStepPhase | null {
  if (phase.kind !== "step" && phase.kind !== "free") return null;
  const next = getNextRoomPhase(phase, skippedSteps);
  return next === phase || next.kind !== "step" ? null : next;
}

// 「次:」の短い呼び方（nextLabels）を引く鍵。nextLabels は手前のステップの鍵で次を示すので、
// 外したステップを飛ばした行き先の、ひとつ手前のステップの鍵を返す。フェーズをまたぐときと
// 最後のステップでは、いまのステップの鍵のまま（次のフェーズ・成果を示す）。
export function getNextLabelKey(
  phase: AdvanceFromPhase,
  skippedSteps: readonly string[] = [],
): string {
  const next = getNextStepPhase(phase, skippedSteps);
  if (phase.kind === "free")
    return next ? `${next.phase}-${next.step - 1}` : "free";
  if (!next || next.phase !== phase.phase)
    return `${phase.phase}-${phase.step}`;
  return `${next.phase}-${next.step - 1}`;
}

// 開始待ちで外したステップを飛ばして、同じフェーズの投票・決定へ入るか。飛ばさなければ
// 手前のステップで候補の有無を確かめていたので、RoomDO と同じく候補を求める。
export function skipsIntoCandidateStep(
  phase: RoomPhase,
  skippedSteps: readonly string[],
): boolean {
  if (phase.kind !== "step") return false;
  const next = getNextStepPhase(phase, skippedSteps);
  const following = getNextStepPhase(phase);
  return (
    next !== null &&
    next.phase === phase.phase &&
    next.step !== following?.step &&
    (isVotingStep(next) || isResultStep(next))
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
