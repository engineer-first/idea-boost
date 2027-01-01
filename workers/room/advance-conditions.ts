// ステップを進めてよいか・決選投票を始めてよいかの判定と、その行き先。読むだけで、何も変えない。
// 実際に進めるのは advance-commit.ts と phase-restart.ts。
import {
  nextFlowPhase,
  previousFlowPhaseOfKind,
} from "../../contracts/flow-steps";
import {
  getNextRoomPhase,
  isLobby,
  isResultStep,
  isSharingStep,
  isVotingStep,
  type RoomPhase,
  VOTING_STEP_BY_PHASE,
} from "../../contracts/phase";
import { isRoomClosed } from "./completed-rooms";
import { getDecision } from "./decisions";
import { getFlowSteps, hasArrangedFlowSteps } from "./flow-steps";
import type { HandlerCtx } from "./handler-context";
import { listMembers } from "./members";
import { hasCandidateNotes } from "./notes";
import { encodePhase } from "./phase-store";
import { listConnectedMemberIds } from "./progress";
import { getSharingState } from "./sharing-state";
import { getSkippedSteps, isVotingSkipped } from "./skipped-steps";
import { hasCastAnyVote, hasCompletedVoting } from "./votes";

// 並べ替えたルームは並びの次へ、並べ替えていないルームは今と同じく外したステップを飛ばして進む。
export function nextRoomPhase(sql: SqlStorage, current: RoomPhase): RoomPhase {
  return hasArrangedFlowSteps(sql)
    ? nextFlowPhase(current, getFlowSteps(sql))
    : getNextRoomPhase(current, getSkippedSteps(sql));
}

type AdvanceScope = Pick<HandlerCtx, "sql" | "broadcaster">;

// 接続中が 1 人（AI の席は数えない）の投票ステップか（ADR 0037 の 1 人の例外）。
export function isSoloVoting(
  phase: RoomPhase,
  connected: readonly string[],
): boolean {
  return isVotingStep(phase) && connected.length === 1;
}

// 参加者も接続中も 1 人だけのルームの、その人の userId（AI の席は人に数えない）。
// 外れて接続の切れた人がいるルームは、複数人のルームとして今までどおり扱う。
export function getSoloUserId(ctx: AdvanceScope): string | null {
  const connected = listConnectedMemberIds(ctx.sql, ctx.broadcaster);
  if (connected.length !== 1) return null;
  return listMembers(ctx.sql).length === 1 ? connected[0] : null;
}

// 投票が、自動で進めてよいところまで済んでいるか（ADR 0069）。投票のステップ以外は true。
// 全員の投票がそろった予告と時間切れの予告だけがこの条件を見る。人が押した
// 「次のステップへ」は、票が残っている人がいても進める（getAdvanceBlock は投票を見ない）。
export function isVotingSettled(
  ctx: AdvanceScope,
  current: RoomPhase,
): boolean {
  if (current.kind !== "step" || !isVotingStep(current)) return true;
  // 自由に並べたルームで、投票する候補がまだ無い投票は待たない（ADR 0045）。
  if (
    hasArrangedFlowSteps(ctx.sql) &&
    !hasCandidateNotes(ctx.sql, current.phase)
  )
    return true;
  const connectedUserIds = listConnectedMemberIds(ctx.sql, ctx.broadcaster);
  // 接続中が 1 人（AI の席は数えない）なら、1 票で済んだとみなす（ADR 0037 の 1 人の例外）。
  if (connectedUserIds.length === 1)
    return hasCastAnyVote(ctx.sql, connectedUserIds[0], current.phase);
  return (
    connectedUserIds.length > 0 &&
    connectedUserIds.every((userId) =>
      hasCompletedVoting(ctx.sql, userId, current.phase),
    )
  );
}

// 工程固有の条件で進めない理由。null なら進める。message が null のときは
// 進む先が無い（最終ステップ）ので、エラーを返さずに何もしない。
// 完了の表明と時間切れは条件に含めない（ADR 0037）。投票の完了も含めない（ADR 0069）。
export function getAdvanceBlock(
  ctx: AdvanceScope,
  current: RoomPhase,
): { message: string | null } | null {
  if (isLobby(current))
    return { message: "ロビー中は次フェーズに進めません。" };
  if (isRoomClosed(ctx.sql))
    return { message: "完了したルームは変更できません。" };
  // フリーボードからは、書いた付箋があれば投票・決定へ進める。
  if (current.kind === "free")
    return hasCandidateNotes(ctx.sql, 3)
      ? null
      : { message: "付箋がないため投票へ進めません。" };
  if (isSharingStep(current)) {
    const sharing = getSharingState(ctx.sql);
    if (sharing && sharing.status !== "complete")
      return { message: "発表順が一巡するまで次へ進めません。" };
  }
  // 自由に並べたルーム（ADR 0045）は、材料のないステップを空のまま進める。決定のステップでは、
  // 候補があれば決めるまで進めない。並べ替えていないルームは今と同じ判定のまま。
  if (hasArrangedFlowSteps(ctx.sql))
    return getArrangedAdvanceBlock(ctx, current);
  if (isResultStep(current) && !hasCandidateNotes(ctx.sql, current.phase))
    return { message: "候補がないため次のフェーズへ進めません。" };
  // 候補のない投票からは決定へ進めない（決める付箋が無い。画面の isBoardAdvanceBlocked と同じ）。
  // 票の有無は見ない（ADR 0069）。
  if (isVotingStep(current) && !hasCandidateNotes(ctx.sql, current.phase))
    return { message: "候補がないため次のステップへ進めません。" };
  const next = nextRoomPhase(ctx.sql, current);
  if (
    isVotingStep(next) &&
    !isSharingStep(current) &&
    !hasCandidateNotes(ctx.sql, current.phase)
  )
    return { message: "この操作を行う権限がありません。" };
  // 開始待ちで外したステップを飛ばして投票・決定に入るときも、候補がなければ進めない。
  // 飛ばさなければ手前のステップ（グループ化・投票）で止まっていたため。
  const skipsSteps =
    encodePhase(next) !== encodePhase(getNextRoomPhase(current, []));
  if (
    skipsSteps &&
    next.kind === "step" &&
    next.phase === current.phase &&
    (isVotingStep(next) || isResultStep(next)) &&
    !hasCandidateNotes(ctx.sql, current.phase)
  )
    return { message: "候補がないため次のステップへ進めません。" };
  // 次のステップが無い状態では nextRoomPhase が current をそのまま返す。
  // ここで no-op を配信すると、クライアントの decision 表示がフェーズ単位で
  // 無条件クリアされてしまう（DB上の decision は残るため、再接続時の snapshot
  // で復活し不整合になる）。
  if (next === current) return { message: null };
  // フェーズ境界を越えるときは、現在フェーズの決定が確定していることを
  // 要求する（fail-closed）。
  if (
    next.kind === "step" &&
    current.phase !== next.phase &&
    !getDecision(ctx.sql, current.phase)
  )
    return { message: "決定が確定するまで次のフェーズへ進めません。" };
  return null;
}

function getArrangedAdvanceBlock(
  ctx: AdvanceScope,
  current: Extract<RoomPhase, { kind: "step" }>,
): { message: string | null } | null {
  const candidates = hasCandidateNotes(ctx.sql, current.phase);
  if (
    isResultStep(current) &&
    candidates &&
    !getDecision(ctx.sql, current.phase)
  )
    return { message: "決定が確定するまで次へ進めません。" };
  const next = nextRoomPhase(ctx.sql, current);
  if (next === current) return { message: null };
  return null;
}

// 決選投票を始められない理由。null なら始められる。決定のステップで、まだ決まっておらず、
// 戻る投票があり、選んだ付箋がどれもこのフェーズの共有した付箋で 2 枚以上あるときだけ始められる。
export function getRunoffBlock(
  ctx: AdvanceScope,
  current: RoomPhase,
  candidateNoteIds: readonly string[],
): { message: string } | null {
  const forbidden = { message: "この操作を行う権限がありません。" };
  if (
    current.kind !== "step" ||
    !isResultStep(current) ||
    isRoomClosed(ctx.sql) ||
    getDecision(ctx.sql, current.phase) ||
    isVotingSkipped(ctx.sql, current.phase) ||
    runoffTargetPhase(ctx.sql, current) === null
  )
    return forbidden;
  const ids = [...new Set(candidateNoteIds)];
  if (ids.length < 2) return forbidden;
  const found = ids.filter(
    (id) =>
      ctx.sql
        .exec(
          "SELECT 1 FROM notes WHERE id = ?1 AND phase = ?2 AND visibility = 'shared'",
          id,
          current.phase,
        )
        .toArray().length > 0,
  );
  return found.length === ids.length ? null : forbidden;
}

// 決選投票で戻る投票のステップ。並べ替えたルームは、同じフェーズで今より前のいちばん近い投票へ戻る。
export function runoffTargetPhase(
  sql: SqlStorage,
  current: Extract<RoomPhase, { kind: "step" }>,
): RoomPhase | null {
  if (hasArrangedFlowSteps(sql))
    return previousFlowPhaseOfKind(current, getFlowSteps(sql), "vote");
  return { ...current, step: VOTING_STEP_BY_PHASE[current.phase] };
}
