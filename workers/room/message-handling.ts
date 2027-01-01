// 参加者の操作 1 つの流れ。断る（message-gate.ts）→ 操作ごとの処理へ渡す → 後始末
// （投票の進み・予告・成果の保全）。各処理の対応表 clientMessageHandlers もここで合成する。

import { isVotingStep } from "../../contracts/phase";
import type { ClientMessage } from "../../contracts/room-protocol";
import { adoptionFocusHandlers } from "./adoption-focus-handlers";
import { startCompletionNotice } from "./advance-notice-flow";
import { aiRequestHandlers } from "./ai-requests";
import { syncRoomAlarm } from "./alarms";
import { autoGroupingHandlers } from "./auto-grouping";
import { boardBranchHandlers } from "./board-branches";
import { boardFeatureHandlers } from "./board-features";
import { boardImageHandlers } from "./board-images";
import { boardModeHandlers } from "./board-mode";
import { boardShapeHandlers } from "./board-shapes";
import { boardStrokeHandlers } from "./board-strokes";
import type { RoomBroadcaster } from "./broadcast";
import {
  graphPositionHandlers,
  outcomeItemPositionHandlers,
} from "./continuation-board-positions";
import { decisionHandlers } from "./decision-handlers";
import { demoNoteHandlers } from "./demo-notes";
import { demoRoomHandlers } from "./demo-room";
import { isDemoRoom } from "./demo-room-store";
import { entryLockHandlers } from "./entry-lock";
import { flowStepsHandlers } from "./flow-steps";
import { freePresentationHandlers } from "./free-presentation";
import { groupArrangeHandlers } from "./group-arrange";
import { groupHandlers } from "./groups";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { hostHandlers } from "./host-transfer";
import { ideaMapHandlers } from "./idea-map";
import { ideaMapSettingsHandlers } from "./idea-map-settings";
import { memberAvatarHandlers } from "./member-avatar-handlers";
import { memberNameHandlers } from "./member-name";
import { memberRemovalHandlers } from "./member-removal";
import { isMember } from "./members";
import {
  checkMessage,
  outsiderReply,
  type ParticipationCheck,
  unconfirmedReply,
} from "./message-gate";
import {
  isBoardMutation,
  optimisticOperationIdOf,
  ruleOf,
} from "./message-rules";
import { moveHandlers } from "./move-operations";
import { syncMovePresence } from "./move-store";
import { nearNoteSearchHandlers } from "./near-note-search";
import { noteCommentHandlers } from "./note-comments";
import { noteHandlers } from "./note-handlers";
import { noteStyleHandlers } from "./note-style";
import { noteUndeleteHandlers } from "./note-undelete";
import { findNote } from "./notes";
import { outcomeBreakHandlers } from "./outcome-break";
import { canPublishOutcome } from "./outcome-publish";
import { phaseHandlers } from "./phase";
import { rollbackHandlers } from "./phase-rollback";
import { getPhase, getPhaseRevision } from "./phase-store";
import { prdCardHandlers } from "./prd-card";
import { presenceHandlers } from "./presence";
import { broadcastProgress, bumpProgressRevision } from "./progress";
import { recipeConsultHandlers } from "./recipe-consult";
import { getRoomName, roomNameHandlers } from "./room-name";
import { OUTCOME_PRESERVE_FAILED, type RoomUpkeep } from "./room-upkeep";
import { replyShareStatus } from "./share-operations";
import { captureSharedOutcome } from "./shared-outcomes";
import { sharingHandlers } from "./sharing";
import { sharingReactionHandlers } from "./sharing-reactions";
import { getSharingState } from "./sharing-state";
import { skippedStepsHandlers } from "./skipped-steps";
import { startPhaseHandlers } from "./start-phase";
import { stepMinutesHandlers } from "./step-minutes";
import { stitchPromptHandlers } from "./stitch-prompt";
import { getTimerState, timerHandlers } from "./timer";
import { touchScreenHandlers } from "./touch-screens";
import { listCompletedVoterIds } from "./votes";
import { wordSwapHandlers } from "./word-swaps";
import type { WritingInterviewService } from "./writing-interview";

const clientMessageHandlers: MessageHandlers<ClientMessage["type"]> = {
  ...hostHandlers,
  ...memberRemovalHandlers,
  ...memberNameHandlers,
  ...memberAvatarHandlers,
  ...roomNameHandlers,
  ...entryLockHandlers,
  ...stepMinutesHandlers,
  ...ideaMapSettingsHandlers,
  ...skippedStepsHandlers,
  ...flowStepsHandlers,
  ...boardModeHandlers,
  ...startPhaseHandlers,
  ...boardFeatureHandlers,
  ...noteStyleHandlers,
  ...boardStrokeHandlers,
  ...boardShapeHandlers,
  ...noteCommentHandlers,
  ...boardImageHandlers,
  ...boardBranchHandlers,
  ...noteUndeleteHandlers,
  ...recipeConsultHandlers,
  ...stitchPromptHandlers,
  ...outcomeBreakHandlers,
  ...prdCardHandlers,
  ...graphPositionHandlers,
  ...outcomeItemPositionHandlers,
  ...touchScreenHandlers,
  ...aiRequestHandlers,
  ...freePresentationHandlers,
  ...adoptionFocusHandlers,
  ...noteHandlers,
  ...moveHandlers,
  "note:share:status": (ctx, message) => {
    if (!replyShareStatus(ctx, message.operationId))
      ctx.reply({
        type: "note:share:result",
        operationId: message.operationId,
        status: "unknown",
      });
  },
  ...decisionHandlers,
  ...groupHandlers,
  ...autoGroupingHandlers,
  ...nearNoteSearchHandlers,
  ...wordSwapHandlers,
  ...groupArrangeHandlers,
  ...demoNoteHandlers,
  ...demoRoomHandlers,
  ...ideaMapHandlers,
  ...phaseHandlers,
  ...rollbackHandlers,
  ...timerHandlers,
  ...sharingHandlers,
  ...presenceHandlers,
  ...sharingReactionHandlers,
};

/** 操作を受けるのに要る物。保全は RoomDO の入口を通す（テストと検証用の RoomDO が差し替えるため）。 */
type MessageScope = {
  storage: DurableObjectStorage;
  broadcaster: RoomBroadcaster;
  participation: ParticipationCheck;
  upkeep: RoomUpkeep;
  writingInterviews: WritingInterviewService;
  createHandlerCtx: (
    ws: WebSocket,
    userId: string,
    operationId?: string,
  ) => HandlerCtx;
  recordSharedActivity: () => Promise<void>;
  preserveSharedOutcome: () => Promise<void>;
};

/** 投票のステップなら、投票を終えた人の一覧。違えば null。 */
function votingProgressOf(sql: SqlStorage): string | null {
  const phase = getPhase(sql);
  return phase.kind === "step" && isVotingStep(phase)
    ? JSON.stringify(listCompletedVoterIds(sql, phase.phase).sort())
    : null;
}

/** 盤面のほかに、みんなが使っている印になる物（タイマー・共有の発表・テーマ）。 */
function sharedActivityOf(sql: SqlStorage): string {
  return JSON.stringify({
    timer: getTimerState(sql),
    sharing: getSharingState(sql),
    roomName: getRoomName(sql),
  });
}

/** 1 つの操作を、断るか、処理へ渡して後始末（投票の進み・予告・成果の保全）まで行う。 */
export async function handleClientMessage(
  scope: MessageScope,
  ws: WebSocket,
  userId: string,
  message: ClientMessage,
): Promise<void> {
  const { storage, broadcaster, upkeep } = scope;
  const { sql } = storage;
  if (
    !ruleOf(message).transient &&
    !(await scope.participation.mayOperate(userId))
  ) {
    broadcaster.sendTo(ws, unconfirmedReply(message));
    return;
  }
  if (!isMember(sql, userId)) {
    broadcaster.sendTo(ws, outsiderReply(message));
    return;
  }
  const ctx = scope.createHandlerCtx(
    ws,
    userId,
    optimisticOperationIdOf(message),
  );
  if (message.type === "note:share:status") {
    clientMessageHandlers["note:share:status"](ctx, message);
    return;
  }
  if (
    (message.type === "note:publish" || message.type === "note:unpublish") &&
    message.operationId &&
    replyShareStatus(ctx, message.operationId)
  )
    return;
  if (message.type === "note:move:status") {
    moveHandlers["note:move:status"](ctx, message);
    syncMovePresence(sql, broadcaster);
    return;
  }
  const gate = checkMessage(sql, message);
  if (gate.refusal !== null) {
    ctx.reply({ type: "error", code: "forbidden", message: gate.refusal });
    return;
  }
  const { phase } = gate;
  // message.type とペイロード型の相関は TS がインデックスアクセス越しに
  // 追えないため、呼び出し時だけ widening する。網羅性は
  // clientMessageHandlers の型注釈で担保済み。
  const handler = clientMessageHandlers[message.type] as (
    ctx: HandlerCtx,
    message: ClientMessage,
  ) => void | Promise<void>;
  // 完了も、次のステップへ進むときと同じ予告を出してから確定する（alarm の takeDueCompletionNotice）。
  if (message.type === "outcome:publish" && canPublishOutcome(sql, phase)) {
    if (
      sql.exec("SELECT outcome_published FROM room_state WHERE id=1").one()
        .outcome_published === 1
    ) {
      ctx.reply({ type: "outcome:published", published: true });
      return;
    }
    if (await startCompletionNotice(ctx)) return;
    if (!(await upkeep.publishOutcome())) ctx.reply(OUTCOME_PRESERVE_FAILED);
    return;
  }
  const affectsOutcome =
    (isBoardMutation(message) || message.type === "demo:fill") &&
    !message.type.startsWith("note:drag:") &&
    (!message.type.startsWith("note:move:") ||
      message.type === "note:move:commit" ||
      message.type === "note:move:inverse");
  const phaseBefore = getPhaseRevision(sql);
  const votingProgressBefore = votingProgressOf(sql);
  const before = affectsOutcome
    ? JSON.stringify(captureSharedOutcome(sql, 0))
    : null;
  const affectsSharedActivity =
    message.type === "room:rename" ||
    message.type.startsWith("timer:") ||
    message.type.startsWith("sharing:");
  const activityBefore = affectsSharedActivity ? sharedActivityOf(sql) : null;
  let rejected = false;
  const reply = ctx.reply;
  ctx.reply = (response) => {
    if (response.type === "error") rejected = true;
    reply(response);
  };
  let sharedDragEnded = false;
  ctx.onSharedDragEnd = () => {
    sharedDragEnded = true;
  };
  await handler(ctx, message);
  // 1 人のルームで書いた枚数がそろったら、インタビューを 1 回作る（ADR 0056）。
  if (
    !rejected &&
    !isDemoRoom(sql) &&
    (message.type === "note:create" || message.type === "note:update-content")
  )
    scope.writingInterviews.maybeGenerate(ctx.userId);
  const votingProgressAfter =
    rejected || votingProgressBefore === null ? null : votingProgressOf(sql);
  const votingProgressChanged =
    votingProgressAfter !== null &&
    votingProgressAfter !== votingProgressBefore;
  // 投票を終えた人が変わったときだけ配る。1 票ごとに配ると、投票した時がほかの人に分かる。
  if (
    !rejected &&
    votingProgressChanged &&
    (message.type.startsWith("note:vote") || message.type === "demo:fill")
  ) {
    const currentProgressPhase = getPhase(sql);
    if (
      currentProgressPhase.kind === "step" &&
      isVotingStep(currentProgressPhase)
    ) {
      bumpProgressRevision(sql);
      broadcastProgress(
        sql,
        broadcaster,
        currentProgressPhase,
        getPhaseRevision(sql),
      );
    }
  }
  if (isBoardMutation(message) || message.type === "member:remove")
    syncMovePresence(sql, broadcaster);
  if (
    message.type.startsWith("note:move:") ||
    message.type.startsWith("note:drag:")
  )
    await syncRoomAlarm(storage, sql);
  // 延長の期限切れで交代したら、一巡した時の予告を出してから終える。
  if (!rejected && (await upkeep.advanceSharingAfterExtendedTimer())) {
    await upkeep.reconcileAdvanceNotice();
    return;
  }
  // 票の出し入れ・採用の取り消し・延長などで、予告の前提が変わっていれば合わせる。
  // 工程が進んだ後の記録は reconcile 側で済ませる。
  if (
    await upkeep.reconcileAdvanceNotice({
      votesJustCompleted: votingProgressChanged,
    })
  )
    return;
  const after = affectsOutcome
    ? JSON.stringify(captureSharedOutcome(sql, 0))
    : null;
  const sharedVote =
    message.type.startsWith("note:vote") &&
    "noteId" in message &&
    typeof message.noteId === "string" &&
    findNote(sql, message.noteId)?.visibility === "shared";
  if (getPhaseRevision(sql) !== phaseBefore) await upkeep.recordAdvance();
  else if (before !== after || (!rejected && (sharedVote || sharedDragEnded)))
    await scope.preserveSharedOutcome();
  else if (
    !rejected &&
    affectsSharedActivity &&
    activityBefore !== sharedActivityOf(sql)
  )
    await scope.recordSharedActivity();
}
