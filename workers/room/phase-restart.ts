// 前の書く・投票へ戻る操作（もう一度書く・再投票・決選投票）の確定。
import {
  isGroupingLockedStep,
  previousFlowPhaseOfKind,
} from "../../contracts/flow-steps";
import {
  isGroupingStep,
  isRestartWritingAllowedStep,
  isResultStep,
  type RoomPhase,
  VOTING_STEP_BY_PHASE,
} from "../../contracts/phase";
import type { ClientMessage } from "../../contracts/room-protocol";
import { getRunoffBlock, runoffTargetPhase } from "./advance-conditions";
import { syncRoomAlarm } from "./alarms";
import { isRoomClosed } from "./completed-rooms";
import { getDecision } from "./decisions";
import { getFlowSteps, hasArrangedFlowSteps } from "./flow-steps";
import { finalizeGrouping } from "./groups";
import { type HandlerCtx, replyForbidden } from "./handler-context";
import { hasCandidateNotes, setNoteExcluded } from "./notes";
import { broadcastPhaseUpdated } from "./phase-broadcast";
import { clearRollbackHistory } from "./phase-rollback";
import {
  encodePhase,
  getPhase,
  getPhaseRevision,
  matchesExpectedPhase,
  savePhase,
} from "./phase-store";
import { recordProgressTransition } from "./progress-history";
import { resetSharingForPhase } from "./sharing-state";
import { isVotingSkipped } from "./skipped-steps";
import { resetTimerState } from "./timer";
import { clearPhaseVotes } from "./votes";

// 決選投票を確定する。前の回の票の数を残し、選んだ付箋だけを候補にして（選ばなかった付箋は除外、
// 選んだ除外済みの付箋は戻す）、票を空にして投票へ戻る。工程の更新と同じトランザクションで行う。
export async function commitRunoff(
  ctx: HandlerCtx,
  current: RoomPhase,
  expectedRevision: number,
  candidateNoteIds: readonly string[],
): Promise<boolean> {
  if (current.kind !== "step") return false;
  const next = runoffTargetPhase(ctx.sql, current);
  if (next === null) return false;
  const candidates = new Set(candidateNoteIds);
  const committed = ctx.storage.transactionSync(() => {
    if (
      getPhaseRevision(ctx.sql) !== expectedRevision ||
      encodePhase(getPhase(ctx.sql)) !== encodePhase(current) ||
      getRunoffBlock(ctx, current, candidateNoteIds) !== null ||
      ctx.authorizeMutation?.() === false
    )
      return false;
    clearRollbackHistory(ctx.sql);
    recordProgressTransition(ctx.sql, current, next, "revote");
    keepPreviousVotes(ctx.sql, current.phase);
    const updatedAt = new Date().toISOString();
    for (const row of ctx.sql
      .exec(
        "SELECT id, excluded FROM notes WHERE phase = ?1 AND visibility = 'shared'",
        current.phase,
      )
      .toArray()) {
      const id = String(row.id);
      const shouldExclude = !candidates.has(id);
      if ((Number(row.excluded) === 1) !== shouldExclude)
        setNoteExcluded(ctx.sql, id, shouldExclude, updatedAt);
    }
    clearPhaseVotes(ctx.sql, current.phase);
    savePhase(ctx.sql, next);
    ctx.sql.exec("DELETE FROM pending_phase_transition WHERE id = 1");
    resetSharingForPhase(ctx.sql, next);
    resetTimerState(ctx.sql);
    return true;
  });
  if (!committed) return false;
  ctx.broadcaster.retireAllActiveDrags();
  await syncRoomAlarm(ctx.storage, ctx.sql);
  ctx.refreshSnapshots();
  broadcastPhaseUpdated(ctx, next);
  return true;
}

// 票が入った付箋の、いまの回の票の数を「前の回」として残す。票の無い付箋は、
// それより前に票が入った回の数をそのまま持つ（決選投票で外れた付箋の結果も消さない）。
function keepPreviousVotes(sql: SqlStorage, phase: number): void {
  sql.exec(
    `INSERT INTO note_previous_votes (note_id, subjective, objective)
     SELECT v.note_id,
       SUM(CASE WHEN v.kind = 'subjective' THEN 1 ELSE 0 END),
       SUM(CASE WHEN v.kind = 'objective' THEN 1 ELSE 0 END)
     FROM note_vote_stickers v
     JOIN notes n ON n.id = v.note_id
     WHERE n.phase = ?1 AND n.visibility = 'shared'
     GROUP BY v.note_id
     ON CONFLICT(note_id) DO UPDATE SET
       subjective = excluded.subjective, objective = excluded.objective`,
    phase,
  );
}

// 両ループも通常の前進と同じ権威状態・競合チェックで確定する。
export async function restartPhase(
  ctx: HandlerCtx,
  message: Extract<
    ClientMessage,
    { type: "phase:restart-writing" | "phase:revote" }
  >,
  revote: boolean,
): Promise<void> {
  const current = getPhase(ctx.sql);
  if (
    !matchesExpectedPhase(ctx, message) ||
    current.kind !== "step" ||
    getDecision(ctx.sql, current.phase) ||
    (revote
      ? !isResultStep(current) ||
        !hasCandidateNotes(ctx.sql, current.phase) ||
        isVotingSkipped(ctx.sql, current.phase)
      : !isRestartWritingAllowedStep(current))
  ) {
    replyForbidden(ctx);
    return;
  }
  // 並べ替えたルームは、同じフェーズで今より前のいちばん近い投票・書くへ戻る。
  const arranged = hasArrangedFlowSteps(ctx.sql)
    ? previousFlowPhaseOfKind(
        current,
        getFlowSteps(ctx.sql),
        revote ? "vote" : "write",
      )
    : null;
  if (hasArrangedFlowSteps(ctx.sql) && !arranged) {
    replyForbidden(ctx);
    return;
  }
  const next: RoomPhase = arranged ?? {
    ...current,
    step: revote ? VOTING_STEP_BY_PHASE[current.phase] : 1,
  };
  if (isRoomClosed(ctx.sql) || !matchesExpectedPhase(ctx, message)) {
    replyForbidden(ctx);
    return;
  }
  const committed = ctx.storage.transactionSync(() => {
    if (ctx.authorizeMutation?.() === false) return false;
    clearRollbackHistory(ctx.sql);
    if (
      !revote &&
      isGroupingStep(current) &&
      current.kind === "step" &&
      !isGroupingLockedStep(current, getFlowSteps(ctx.sql))
    )
      finalizeGrouping(ctx.storage, current.phase);
    recordProgressTransition(
      ctx.sql,
      current,
      next,
      revote ? "revote" : "restart-writing",
    );
    if (revote) clearPhaseVotes(ctx.sql, current.phase);
    savePhase(ctx.sql, next);
    ctx.sql.exec("DELETE FROM pending_phase_transition WHERE id = 1");
    resetSharingForPhase(ctx.sql, next);
    resetTimerState(ctx.sql);
    return true;
  });
  if (!committed) {
    ctx.broadcaster.authorize(ctx.ws);
    return;
  }
  ctx.broadcaster.retireAllActiveDrags();
  // 共有の交代待機中はtimerがidleでも開始予約がある。
  await syncRoomAlarm(ctx.storage, ctx.sql);
  ctx.refreshSnapshots();
  broadcastPhaseUpdated(ctx, next);
}
