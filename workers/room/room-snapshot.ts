// 1 人へ届ける、ルームの今の状態の全体（snapshot）。その人に見せてよい物だけを入れる。
// 付箋は visibility.ts、本人だけの物（下書き・額・依頼）は userId で絞る。
import {
  isSharingStep,
  isVotingStep,
  notePhaseOf,
} from "../../contracts/phase";
import { filterVisible, projectNoteForViewer } from "../visibility";
import { getAdvanceNotice } from "./advance-notice";
import type { AiRequestService } from "./ai-requests";
import { listAiSeats } from "./ai-seats";
import { listBoardBranches, listLeftBranches } from "./board-branches";
import { getBoardFeatures } from "./board-features-store";
import { listBoardImages } from "./board-images";
import { getBoardMode } from "./board-mode-store";
import { listBoardShapes } from "./board-shapes";
import { listBoardStrokes } from "./board-strokes";
import type { RoomBroadcaster } from "./broadcast";
import { isContinuationRoom, readContinuation } from "./canvas-continuation";
import {
  graphPositionsForSnapshot,
  outcomeItemPositionsForSnapshot,
} from "./continuation-board-positions";
import { getCarryovers, getDecision } from "./decisions";
import { readDemoRoom } from "./demo-room-store";
import { isEntryLocked } from "./entry-lock";
import { getFlowSteps } from "./flow-steps";
import {
  getInvestmentResult,
  isInvestmentEligible,
  myInvestments,
} from "./free-investment";
import {
  currentFreePresenterId,
  getFreePresentation,
} from "./free-presentation";
import { listBoardGroups } from "./groups";
import { buildIdeaMapServerState } from "./idea-map";
import { getIdeaMapSettings } from "./idea-map-settings";
import { listMembers } from "./members";
import { moveRevisions } from "./move-operations";
import { getNoteStyle } from "./note-style-store";
import { listNotes } from "./notes";
import { outcomeBreakSeenFor } from "./outcome-break";
import { getRollbackTarget } from "./phase-rollback";
import {
  getPendingPhaseTransition,
  getPhase,
  getPhaseRevision,
} from "./phase-store";
import { prdCardForSnapshot } from "./prd-card";
import { getProgressState } from "./progress";
import { isAdditionalWriting } from "./progress-history";
import type { RecipeConsultService } from "./recipe-consult";
import { getRoomName } from "./room-name";
import { getSharingState, resetSharingForPhase } from "./sharing-state";
import { getSkippedSteps } from "./skipped-steps";
import { getStartPhase } from "./start-phase-store";
import { getStepMinutes } from "./step-minutes";
import type { StitchPromptService } from "./stitch-prompt";
import { getTimerState } from "./timer";
import { touchScreensForSnapshot } from "./touch-screens";
import { listCompletedVoterIds } from "./votes";
import type { WritingInterviewService } from "./writing-interview";

/** snapshot に要る物。AI の結果は、作る側の service が本人に見せてよい分だけを返す。 */
export type SnapshotScope = {
  sql: SqlStorage;
  broadcaster: RoomBroadcaster;
  recipeConsult: RecipeConsultService;
  stitchPrompt: StitchPromptService;
  writingInterviews: WritingInterviewService;
  aiRequests: AiRequestService;
};

/** 接続直後に現在状態を丸ごと届ける（再接続の復帰パスも兼ねる）。 */
export function sendSnapshot(
  scope: SnapshotScope,
  ws: WebSocket,
  userId: string,
): void {
  const { sql, broadcaster } = scope;
  const phase = getPhase(sql);
  // 更新前から共有中のルームも、最初の接続で一度だけ順番を作る。
  if (isSharingStep(phase) && !getSharingState(sql)) {
    resetSharingForPhase(sql, phase);
  }
  const ideaMapState = buildIdeaMapServerState(sql, broadcaster, phase);
  const notes = filterVisible(
    { viewerId: userId },
    listNotes(sql, userId, notePhaseOf(phase) ?? undefined),
  ).map((note) => projectNoteForViewer({ viewerId: userId, phase }, note));

  broadcaster.sendTo(ws, {
    type: "snapshot",
    roomName: getRoomName(sql),
    entryLocked: isEntryLocked(sql),
    stepMinutes: getStepMinutes(sql),
    ideaMapSettings: getIdeaMapSettings(sql),
    skippedSteps: getSkippedSteps(sql),
    flowSteps: getFlowSteps(sql),
    boardMode: getBoardMode(sql),
    startPhase: getStartPhase(sql),
    demo: readDemoRoom(sql, userId) ?? undefined,
    boardFeatures: getBoardFeatures(sql),
    noteStyle: getNoteStyle(sql),
    strokes: phase.kind === "free" ? listBoardStrokes(sql) : undefined,
    shapes: phase.kind === "free" ? listBoardShapes(sql) : undefined,
    images: phase.kind === "free" ? listBoardImages(sql) : undefined,
    branches:
      phase.kind === "free" ? listBoardBranches(sql, userId) : undefined,
    leftBranches:
      phase.kind === "free" ? listLeftBranches(sql, userId) : undefined,
    continuation: readContinuation(sql) ?? undefined,
    ...prdCardForSnapshot(sql),
    graphPositions: graphPositionsForSnapshot(sql),
    outcomeItemPositions: outcomeItemPositionsForSnapshot(sql),
    ...touchScreensForSnapshot(sql, broadcaster, userId),
    recipeConsult: scope.recipeConsult.state(),
    // 下書きは本人の分だけ入れる。
    stitchPrompt:
      phase.kind === "free" ? scope.stitchPrompt.state(userId) : undefined,
    // 一区切りの案内を見たかは、本人の分だけ入れる。
    outcomeBreakSeen: outcomeBreakSeenFor(sql, userId),
    // 個人の付箋から作るインタビューなので、本人の分だけ入れる。
    writingInterviews: scope.writingInterviews.list(userId),
    aiRequests:
      phase.kind === "free" ? scope.aiRequests.state(userId) : undefined,
    cardRequests:
      phase.kind === "free" && isContinuationRoom(sql)
        ? scope.aiRequests.cards.list(userId)
        : undefined,
    freePresentation:
      phase.kind === "free" ? getFreePresentation(sql) : undefined,
    // 途中の額は本人の分だけ。ほかの人の額と途中の合計は入れない（ADR 0049）。
    // 結果は、フリーボードから決定へ進んだ後も見返せるよう、フェーズを問わず入れる。
    freeInvestment: {
      mine: myInvestments(sql, userId),
      eligible: isInvestmentEligible(sql, userId),
      result: getInvestmentResult(sql),
    },
    moveProtocolVersion: 1,
    shareProtocolVersion: 1,
    noteCreateProtocolVersion: 1,
    ...moveRevisions(sql),
    sharing: getSharingState(sql),
    notes,
    // フェーズ2では既存のフェーズ1グループも表示しない。
    groups: listBoardGroups(sql, userId, phase),
    members: listMembers(sql),
    aiSeats: listAiSeats(sql),
    phase,
    phaseRevision: getPhaseRevision(sql),
    ...(isAdditionalWriting(sql, phase) ? { isAdditionalWriting: true } : {}),
    pendingPhaseTransition: getPendingPhaseTransition(sql),
    rollbackTarget: getRollbackTarget(sql),
    rollbackRevision: Number(
      sql.exec("SELECT rollback_revision FROM room_state WHERE id=1").one()
        .rollback_revision,
    ),
    ideaMapSizeLevel: ideaMapState.sizeLevel,
    ideaMapSizeInitialized: ideaMapState.initialized,
    ideaMapDragging: ideaMapState.isDragging,
    decision:
      phase.kind === "step"
        ? getDecision(sql, phase.phase)
        : phase.kind === "free"
          ? getDecision(sql, 3)
          : null,
    outcomePublished:
      sql.exec("SELECT outcome_published FROM room_state WHERE id = 1").one()
        .outcome_published === 1,
    carryovers: phase.kind === "step" ? getCarryovers(sql, phase.phase) : [],
    completedVoterIds:
      phase.kind === "step" && isVotingStep(phase)
        ? listCompletedVoterIds(sql, phase.phase)
        : [],
    progress: getProgressState(sql, broadcaster, phase, getPhaseRevision(sql)),
    advanceNotice: getAdvanceNotice(sql),
    timer: getTimerState(sql),
    serverNow: Date.now(),
  });
  // 今の発表者。フリーボードは発表（ADR 0048）の今の番の人、それ以外は共有の発表者。
  const sharing = getSharingState(sql);
  const activePresenterId =
    phase.kind === "free"
      ? currentFreePresenterId(sql)
      : sharing?.status === "active" &&
          sharing.startsAt === null &&
          sharing.currentIndex !== null
        ? (sharing.order[sharing.currentIndex]?.userId ?? null)
        : null;
  if (activePresenterId) {
    broadcaster.sendTo(ws, {
      type: "presenter-follow:status",
      presenterUserId: activePresenterId,
      isFollowed: broadcaster.isPresenterFollowed(activePresenterId),
    });
  }
  // フリーボードの発表では、入り直した聞く人へ今の視点を渡す（ADR 0048）。
  const presenterView =
    phase.kind === "free" && activePresenterId && activePresenterId !== userId
      ? broadcaster.presenterViewOf(activePresenterId)
      : null;
  if (activePresenterId && presenterView)
    broadcaster.sendTo(ws, {
      type: "view:updated",
      userId: activePresenterId,
      view: presenterView,
    });
}
