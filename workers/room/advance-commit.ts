// 次のステップへの移行の確定。進めてよいかの判定は advance-conditions.ts、予告は advance-notice-flow.ts、操作の受け口は phase.ts。
import { getInitialIdeaMapSizeLevel } from "../../contracts/board";
import { isGroupingLockedStep } from "../../contracts/flow-steps";
import {
  isGroupingStep,
  isIdeaMappingStep,
  isIdeaSharingStep,
  isLobby,
  isPersonalWritingStep,
  isResultStep,
  isSharingStep,
  isVotingStep,
  type RoomPhase,
} from "../../contracts/phase";
import {
  getAdvanceBlock,
  getSoloUserId,
  nextRoomPhase,
} from "./advance-conditions";
import { shareAiNotesOnStepEntry } from "./ai-seats";
import { syncRoomAlarm } from "./alarms";
import { moveNotesBetweenBoardAndMap } from "./board-map-positions";
import { clearDecision } from "./decisions";
import {
  fillEmptyDemoPhase,
  isDemoRoom,
  placeDemoIdeas,
  placeSoloDemoNotes,
} from "./demo-room-store";
import { clearUsedNoteDragIds } from "./drag-operations";
import { getFlowSteps, hasArrangedFlowSteps } from "./flow-steps";
import {
  broadcastInvestmentResult,
  finalizeInvestment,
} from "./free-investment";
import { getFreePresentation } from "./free-presentation";
import { finalizeGrouping } from "./groups";
import {
  type HandlerCtx,
  replyForbidden,
  runAuthorizedMutationTransaction,
} from "./handler-context";
import { listMembers } from "./members";
import {
  discardEmptyPrivateNotes,
  discardEmptySharedNotes,
  discardPrivateNotes,
} from "./note-discard";
import {
  excludeNotesForBulkOperation,
  listAutomaticExclusionCandidates,
  type NoteRow,
} from "./notes";
import { broadcastPhaseUpdated } from "./phase-broadcast";
import { captureRollbackCheckpoint } from "./phase-rollback";
import {
  encodePhase,
  getPhase,
  getPhaseRevision,
  savePhase,
} from "./phase-store";
import { recordProgressTransition } from "./progress-history";
import {
  completeSharingWithoutTurns,
  resetSharingForPhase,
} from "./sharing-state";
import { getTimerState, resetTimerState } from "./timer";
import { clearPhaseVotes } from "./votes";

// 次のステップへの移行を確定する。付箋の掃除・遷移・タイマー停止・予告の消去を
// 同じストレージトランザクションで行う。呼び出し元は getAdvanceBlock を通して
// から呼ぶ（current はステップで、進む先がある）。
export async function commitAdvance(
  ctx: HandlerCtx,
  current: RoomPhase,
  expectedRevision: number,
): Promise<boolean> {
  if (current.kind === "free")
    return commitFreeBoardAdvance(ctx, current, expectedRevision);
  if (current.kind !== "step") return false;
  const next = nextRoomPhase(ctx.sql, current);
  if (next.kind !== "step" || next === current) return false;
  const crossesPhaseBoundary = !isLobby(next) && current.phase !== next.phase;
  const entersVotingStep = !isVotingStep(current) && isVotingStep(next);
  // アイデアの書く→共有、共有→2軸へ進むときに、2軸の大きさを最初に決める。
  // 並べ替えたルーム（ADR 0045）は、どのフェーズでも2軸評価へ入るときに決める（まだ決めていなければ）。
  const arrangedEntersMap =
    hasArrangedFlowSteps(ctx.sql) &&
    isIdeaMappingStep(next) &&
    !isIdeaMappingStep(current);
  // 課題・問いのフェーズに置いた2軸評価（ADR 0045）。そのフェーズの盤面の座標（px）と2軸の座標
  // （0〜100）は別なので、入るときと出るときに付箋の座標を移し替える。アイデアのフェーズは共有から
  // 先がずっと2軸の上なので移し替えない。
  const mapsOutsideIdeas =
    hasArrangedFlowSteps(ctx.sql) &&
    current.phase !== 3 &&
    next.phase === current.phase &&
    isIdeaMappingStep(next) !== isIdeaMappingStep(current);
  const initializesIdeaMapSize =
    (current.phase === 3 &&
      next.phase === 3 &&
      ((isPersonalWritingStep(current) && isIdeaSharingStep(next)) ||
        (isIdeaSharingStep(current) && isIdeaMappingStep(next)))) ||
    arrangedEntersMap;
  const entersIdeaMapStep =
    isIdeaSharingStep(next) && !isIdeaSharingStep(current);
  // 投票終了時点の結果で候補整理を行う。
  const completesVoting = isVotingStep(current) && isResultStep(next);
  const refreshesSnapshot =
    (!isResultStep(current) && isResultStep(next)) ||
    crossesPhaseBoundary ||
    isSharingStep(current) ||
    entersVotingStep ||
    entersIdeaMapStep ||
    mapsOutsideIdeas ||
    isSharingStep(next);
  let timerWasReset = false;
  let automaticExclusion:
    | { operationId: string; targets: NoteRow[] }
    | undefined;
  let discardedEmptySharedNotes = false;
  // 付箋の掃除・遷移・タイマー停止を同じストレージトランザクションで
  // 確定する。途中失敗時に一部だけが次ステップの状態にならないようにする。
  const committed = await runAuthorizedMutationTransaction(ctx, async () => {
    // 確定の直前にもう一度、工程・更新番号・工程固有の条件を検査する。
    if (
      getPhaseRevision(ctx.sql) !== expectedRevision ||
      encodePhase(getPhase(ctx.sql)) !== encodePhase(current) ||
      getAdvanceBlock(ctx, current) !== null
    ) {
      replyForbidden(ctx);
      return false;
    }
    if (isPersonalWritingStep(current))
      fillEmptyDemoPhase(ctx.sql, current.phase);
    captureRollbackCheckpoint(ctx.sql, current);
    // 投票などの後の整理では、保存したグループの中身と名前を近さで作り直さない。
    if (
      isGroupingStep(current) &&
      !isGroupingLockedStep(current, getFlowSteps(ctx.sql))
    ) {
      finalizeGrouping(ctx.storage, current.phase);
    }
    recordProgressTransition(ctx.sql, current, next, "next");
    discardedEmptySharedNotes = discardEmptySharedNotes(ctx.sql, current.phase);
    if (
      current.kind === "step" &&
      (isPersonalWritingStep(current) || isSharingStep(current)) &&
      next.kind === "step" &&
      next.phase === current.phase &&
      next.step > current.step
    ) {
      discardEmptyPrivateNotes(ctx.sql, current.phase);
    }
    if (crossesPhaseBoundary) {
      discardPrivateNotes(ctx.sql);
    }
    if (mapsOutsideIdeas)
      moveNotesBetweenBoardAndMap(
        ctx.sql,
        current.phase,
        isIdeaMappingStep(next) ? "map" : "board",
      );
    if (initializesIdeaMapSize) {
      const initializedRow = ctx.sql
        .exec("SELECT idea_map_size_initialized FROM room_state WHERE id = 1")
        .toArray()[0] as { idea_map_size_initialized: number } | undefined;
      if (initializedRow?.idea_map_size_initialized !== 1) {
        // 初回共有は本文付き下書き、旧ルームの未初期化評価は共有済み案を基準にする。
        // 並べ替えたルームで2軸評価へ入るときは、そのフェーズの共有済みの付箋を数える。
        const count = ctx.sql
          .exec(
            "SELECT content FROM notes WHERE phase = ?2 AND visibility = ?1",
            isPersonalWritingStep(current) ? "private" : "shared",
            arrangedEntersMap ? next.phase : 3,
          )
          .toArray()
          .filter(({ content }) => String(content).trim() !== "").length;
        const sizeLevel = getInitialIdeaMapSizeLevel(count);
        ctx.sql.exec(
          "UPDATE room_state SET idea_map_size_level = ?1, idea_map_size_initialized = 1 WHERE id = 1",
          sizeLevel,
        );
      }
    }
    if (completesVoting) {
      const targets = listAutomaticExclusionCandidates(ctx.sql, current.phase);
      if (targets.length > 0) {
        const operationId = crypto.randomUUID();
        excludeNotesForBulkOperation(
          ctx.sql,
          targets.map(({ id }) => id),
          operationId,
          new Date().toISOString(),
        );
        automaticExclusion = { operationId, targets };
      }
    }
    // 自由に並べたルームで、同じフェーズの2つ目の決定へ入るときは前の決定を外して決め直す
    // （フェーズの最後の決定を持ち越す、ADR 0045）。2つ目の投票へ入るときも票を空にする。
    if (hasArrangedFlowSteps(ctx.sql) && next.phase === current.phase) {
      if (isResultStep(next)) clearDecision(ctx.sql, next.phase);
      if (entersVotingStep) clearPhaseVotes(ctx.sql, next.phase);
    }
    savePhase(ctx.sql, next);
    ctx.sql.exec("DELETE FROM pending_phase_transition WHERE id = 1");
    // 共有へ進んだら誰かの開始操作を待たず、1人目の発表を予約する。
    resetSharingForPhase(ctx.sql, next, true);
    // つないだ AI の付箋は発表を待たずに盤面へ出す（ADR 0055）。発表順には AI の席を入れない。
    // 参加者も接続中も 1 人のルームは、その人の付箋も発表なしで出し、一巡したことにする（ADR 0037）。
    if (isSharingStep(next) && !isSharingStep(current)) {
      // 展示のデモは、全員の付箋を発表なしで出す。
      const soloUserId = getSoloUserId(ctx);
      const demo = isDemoRoom(ctx.sql);
      const sharedUserIds = demo
        ? listMembers(ctx.sql).map(({ userId }) => userId)
        : soloUserId === null
          ? []
          : [soloUserId];
      shareAiNotesOnStepEntry(ctx.sql, next, sharedUserIds);
      if (demo && isIdeaSharingStep(next)) placeDemoIdeas(ctx.sql);
      else if (
        demo &&
        sharedUserIds.length === 1 &&
        next.kind === "step" &&
        next.phase !== 3
      )
        placeSoloDemoNotes(ctx.sql, next.phase);
      if (demo || soloUserId !== null) completeSharingWithoutTurns(ctx.sql);
    }
    if (crossesPhaseBoundary) {
      clearUsedNoteDragIds(ctx.sql);
    }
    timerWasReset = resetTimerState(ctx.sql);
    await syncRoomAlarm(ctx.storage, ctx.sql);
    return true;
  });
  if (!committed) return false;
  ctx.broadcaster.retireAllActiveDrags();
  // 投票ステップでは note:updated の count を秘匿しているため、結果ステップ
  // へ遷移した接続中の参加者にも完全な投票集計を届け直す。フェーズ境界を
  // 越えるときも、持ち越し（carryovers）を含む最新 snapshot を再送してから
  // phase:updated を配る。マイ付箋を破棄したときも、破棄をクライアントへ
  // 伝える経路は snapshot の再送しかない（note:deleted は配信しない）。
  if (refreshesSnapshot || discardedEmptySharedNotes) {
    ctx.refreshSnapshots();
  } else if (timerWasReset) {
    ctx.broadcaster.broadcastToAll({
      type: "timer:updated",
      timer: getTimerState(ctx.sql),
      serverNow: Date.now(),
    });
  }
  if (automaticExclusion) {
    ctx.broadcaster.broadcastToAll({
      type: "note:bulk-excluded",
      operationId: automaticExclusion.operationId,
      count: automaticExclusion.targets.length,
      source: "phase-transition",
    });
  }
  broadcastPhaseUpdated(ctx, next);
  return true;
}

// フリーボードから決定へ移る。書いた付箋はすでに全員の板にあるアイデアなので、
// 掃除や持ち越しはせず、工程だけを進める。戻る先（rollback）は作らない。
// 投票は板の上でいつでも自由に入れるもので、全員の投票完了は待たない。
// 投票の工程（3-4→3-5）と違い、票の無い付箋も外さず決定の候補に残す。
async function commitFreeBoardAdvance(
  ctx: HandlerCtx,
  current: Extract<RoomPhase, { kind: "free" }>,
  expectedRevision: number,
): Promise<boolean> {
  const next = nextRoomPhase(ctx.sql, current);
  if (next.kind !== "step") return false;
  let investment: ReturnType<typeof finalizeInvestment> = null;
  const committed = await runAuthorizedMutationTransaction(ctx, async () => {
    if (
      getPhaseRevision(ctx.sql) !== expectedRevision ||
      encodePhase(getPhase(ctx.sql)) !== encodePhase(current) ||
      getAdvanceBlock(ctx, current) !== null
    ) {
      replyForbidden(ctx);
      return false;
    }
    recordProgressTransition(ctx.sql, current, next, "next");
    savePhase(ctx.sql, next);
    ctx.sql.exec("DELETE FROM pending_phase_transition WHERE id = 1");
    // フリーボードの発表は、フリーボードの間だけのもの（ADR 0048）。
    // 投資の途中なら締め切って合計を残す（入れた額を黙って捨てない。ADR 0049）。
    const presentation = getFreePresentation(ctx.sql);
    investment = presentation
      ? finalizeInvestment(ctx.sql, presentation)
      : null;
    ctx.sql.exec("DELETE FROM free_presentation");
    resetTimerState(ctx.sql);
    await syncRoomAlarm(ctx.storage, ctx.sql);
    return true;
  });
  if (!committed) return false;
  if (investment) broadcastInvestmentResult(ctx.broadcaster, investment);
  ctx.broadcaster.retireAllActiveDrags();
  // 投票の数え方と候補を、投票の工程の形で全員に配り直す。
  ctx.refreshSnapshots();
  broadcastPhaseUpdated(ctx, next);
  return true;
}
