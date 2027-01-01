// 進行状態（lobby / 課題整理のステップ）の真実と、進行操作・境界ゲート。
import {
  getInitialIdeaMapSizeLevel,
  isIdeaValueFeasibilityMapCoordinate,
} from "../../contracts/board";
import { DEMO_NOTICE_MS } from "../../contracts/demo-room";
import {
  firstFlowPhase,
  isGroupingLockedStep,
  nextFlowPhase,
  previousFlowPhaseOfKind,
} from "../../contracts/flow-steps";
import {
  getNextRoomPhase,
  getRoomPhaseLabel,
  isGroupingStep,
  isIdeaMappingStep,
  isIdeaSharingStep,
  isLobby,
  isPersonalWritingStep,
  isRestartWritingAllowedStep,
  isResultStep,
  isSharingStep,
  isVotingStep,
  type PHASE_STEP_COUNTS,
  type RoomPhase,
  RoomPhaseSchema,
  stepKindOf,
  VOTING_STEP_BY_PHASE,
} from "../../contracts/phase";
import { PHASE_NUMBERS, type StepKind } from "../../contracts/room-flow";
import {
  ADVANCE_NOTICE_MS,
  type AdvanceNotice,
  type AdvanceNoticeEndReason,
  type ClientMessage,
} from "../../contracts/room-protocol";
import {
  DEFAULT_START_PHASE,
  type StartPhase,
} from "../../contracts/start-phase";
import {
  broadcastAdvanceNotice,
  clearAdvanceNotice,
  getAdvanceNotice,
  holdVotesNotice,
  isVotesNoticeHeld,
  listRunoffCandidateIds,
  saveAdvanceNotice,
  saveRunoffNotice,
  takeSharingDoneNotice,
} from "./advance-notice";
import { shareAiNotesOnStepEntry } from "./ai-seats";
import { syncRoomAlarm } from "./alarms";
import { getBoardMode } from "./board-mode-store";
import { isRoomClosed } from "./completed-rooms";
import { clearDecision, getDecision } from "./decisions";
import {
  fillEmptyDemoPhase,
  isDemoRoom,
  placeDemoIdeas,
  placeSoloDemoNotes,
} from "./demo-room-store";
import { clearUsedNoteDragIds } from "./drag-operations";
import {
  getFlowSteps,
  hasArrangedFlowSteps,
  resolveFlowPhase,
} from "./flow-steps";
import {
  broadcastInvestmentResult,
  finalizeInvestment,
} from "./free-investment";
import { getFreePresentation } from "./free-presentation";
import { finalizeGrouping } from "./groups";
import {
  type HandlerCtx,
  type MessageHandlers,
  replyForbidden,
  runAuthorizedMutationTransaction,
} from "./handler-context";
import { isMember, listMembers } from "./members";
import {
  deleteNote,
  excludeNotesForBulkOperation,
  hasCandidateNotes,
  listAutomaticExclusionCandidates,
  type NoteRow,
  setNoteExcluded,
} from "./notes";
import { canPublishOutcome } from "./outcome-publish";
import {
  captureRollbackCheckpoint,
  clearRollbackHistory,
  getRollbackTarget,
} from "./phase-rollback";
import { bumpProgressRevision, listConnectedMemberIds } from "./progress";
import {
  isAdditionalWriting,
  recordProgressTransition,
} from "./progress-history";
import {
  completeSharingWithoutTurns,
  getSharingState,
  resetSharingForPhase,
} from "./sharing-state";
import { getSkippedSteps, isVotingSkipped } from "./skipped-steps";
import { getStartPhase } from "./start-phase-store";
import { getTimerState, resetTimerState } from "./timer";
import { deleteNoteVotes, hasCastAnyVote, hasCompletedVoting } from "./votes";

export function getPhase(sql: SqlStorage): RoomPhase {
  const rows = sql.exec("SELECT phase FROM room_state WHERE id = 1").toArray();
  const row = rows[0] as { phase: string } | undefined;
  return resolveFlowPhase(sql, decodePhase(row?.phase ?? "lobby"));
}

// 最初のステップの下書き（本人専用付箋）だけは、タイマーの開始・終了に関わらず
// 作成・編集・削除できる。最初のステップは 1-1、アイデアから始めたルームは 3-1。
// 可視性と作者の検証は各note handlerで別途行う。
export function isTimerExemptPersonalNoteMutation(
  phase: RoomPhase,
  message: ClientMessage,
  startPhase: StartPhase = DEFAULT_START_PHASE,
): boolean {
  // フリーボードのタイマーは目安なので、付箋の操作はいつでもできる。掴んで動かす
  // note:move:start / preview / commit / inverse は、工程の判定と同じく note:move として扱う。
  if (phase.kind === "free")
    return FREE_BOARD_MUTATIONS.includes(
      isNoteMoveTransactionMessage(message) ? "note:move" : message.type,
    );
  if (
    !(
      phase.kind === "step" &&
      isPersonalWritingStep(phase) &&
      phase.phase === startPhase
    )
  )
    return false;
  switch (message.type) {
    case "note:create":
    case "note:update-content":
    case "note:delete":
      return true;
    default:
      return false;
  }
}

function isNoteMoveTransactionMessage(message: ClientMessage): boolean {
  return (
    message.type === "note:move:inverse" ||
    message.type === "note:move:start" ||
    message.type === "note:move:preview" ||
    message.type === "note:move:commit"
  );
}

export function savePhase(sql: SqlStorage, phase: RoomPhase): void {
  sql.exec(
    "UPDATE room_state SET phase = ?1, phase_revision = phase_revision + 1 WHERE id = 1",
    encodePhase(phase),
  );
  // 工程が変わったら、前の工程の予告は理由を問わず無効にする。
  clearAdvanceNotice(sql);
  bumpProgressRevision(sql);
}

export function getPhaseRevision(sql: SqlStorage): number {
  return Number(
    sql.exec("SELECT phase_revision FROM room_state WHERE id = 1").one()
      .phase_revision,
  );
}

// 旧デプロイで保存待ちを予約したルームにも待機や二重進行を復活させない。
// snapshot の互換フィールドは維持するが、新規予約は作らない。
export function getPendingPhaseTransition(_sql: SqlStorage): null {
  return null;
}

export async function completeExpiredPhaseTransition(
  ctx: HandlerCtx,
): Promise<void> {
  ctx.sql.exec("DELETE FROM pending_phase_transition WHERE id = 1");
  await syncRoomAlarm(ctx.storage, ctx.sql);
}

function matchesExpectedPhase(
  ctx: Pick<HandlerCtx, "sql">,
  message: { expectedPhase: RoomPhase; expectedRevision: number },
): boolean {
  return (
    encodePhase(getPhase(ctx.sql)) === encodePhase(message.expectedPhase) &&
    getPhaseRevision(ctx.sql) === message.expectedRevision
  );
}

// 同じ位置（開始待ち・フリーボード・フェーズ×ステップ番号）か。添えたステップの種類は比べない。
export function isSamePhasePosition(a: RoomPhase, b: RoomPhase): boolean {
  return encodePhase(a) === encodePhase(b);
}

function encodePhase(phase: RoomPhase): string {
  if (isLobby(phase)) return "lobby";
  if (phase.kind === "free") return "free";
  return `phase${phase.phase}-step${phase.step}`;
}

// 保存形式は encodePhase が書く「lobby / free / phaseN-stepM」だけ。旧フラット形式
// （writing / phase1..4）は migration normalize-legacy-phase-values が保存時に
// 正規化済み。未知の値は lobby へ fail-safe する（進行を勝手に進めない側に倒す）。
function decodePhase(value: string): RoomPhase {
  if (value === "lobby") return { kind: "lobby" };
  if (value === "free") return { kind: "free" };
  const match = /^phase(\d+)-step(\d+)$/.exec(value);
  if (!match) return { kind: "lobby" };
  const parsed = RoomPhaseSchema.safeParse({
    kind: "step",
    phase: Number(match[1]),
    step: Number(match[2]),
  });
  return parsed.success ? parsed.data : { kind: "lobby" };
}

// 並べ替えたルームは並びの次へ、並べ替えていないルームは今と同じく外したステップを飛ばして進む。
function nextRoomPhase(sql: SqlStorage, current: RoomPhase): RoomPhase {
  return hasArrangedFlowSteps(sql)
    ? nextFlowPhase(current, getFlowSteps(sql))
    : getNextRoomPhase(current, getSkippedSteps(sql));
}

// 同フェーズの下書きは保持し、次フェーズまたは最終完了時に破棄する。
export function discardPrivateNotes(sql: SqlStorage): void {
  sql.exec(
    `DELETE FROM note_vote_stickers
     WHERE note_id IN (SELECT id FROM notes WHERE visibility = 'private')`,
  );
  sql.exec(
    `DELETE FROM note_votes
     WHERE note_id IN (SELECT id FROM notes WHERE visibility = 'private')`,
  );
  sql.exec(
    `DELETE FROM note_appearances
     WHERE note_id IN (SELECT id FROM notes WHERE visibility = 'private')`,
  );
  sql.exec("DELETE FROM notes WHERE visibility = 'private'");
}

function discardEmptySharedNotes(sql: SqlStorage, phase: number): boolean {
  const rows = sql
    .exec(
      "SELECT id, content FROM notes WHERE phase = ?1 AND visibility = 'shared'",
      phase,
    )
    .toArray() as Array<{ id: string; content: string }>;
  const noteIds = new Set(
    rows.filter(({ content }) => content.trim() === "").map(({ id }) => id),
  );
  if (noteIds.size === 0) return false;

  const groups = sql
    .exec("SELECT id, note_ids FROM groups")
    .toArray() as Array<{ id: string; note_ids: string }>;
  for (const group of groups) {
    const groupNoteIds = JSON.parse(group.note_ids) as string[];
    if (groupNoteIds.some((noteId) => noteIds.has(noteId))) {
      sql.exec("DELETE FROM groups WHERE id = ?1", group.id);
    }
  }

  for (const noteId of noteIds) {
    deleteNoteVotes(sql, noteId);
    deleteNote(sql, noteId);
  }
  return true;
}

function discardEmptyPrivateNotes(sql: SqlStorage, phase: number): void {
  const rows = sql
    .exec(
      "SELECT id, content FROM notes WHERE phase = ?1 AND visibility = 'private'",
      phase,
    )
    .toArray() as Array<{ id: string; content: string }>;
  for (const { id, content } of rows) {
    if (content.trim() === "") deleteNote(sql, id);
  }
}

// WebSocket を直接送られても状態が変わらないよう、変更系メッセージを
// room-do.ts の handleClientMessage 前段で一元的に判定する。
export function isBoardMutation(message: ClientMessage): boolean {
  switch (message.type) {
    case "note:create":
    case "note:publish":
    case "note:unpublish":
    case "note:update-content":
    case "note:update-font-size":
    case "note:move:inverse":
    case "note:move:start":
    case "note:move:preview":
    case "note:move:commit":
    case "note:move":
    case "note:bring-to-front":
    case "note:duplicate":
    case "note:drag:start":
    case "note:drag:move":
    case "note:drag:end":
    case "note:exclude":
    case "note:restore":
    case "note:bulk-exclude":
    case "note:bulk-restore":
    case "note:delete":
    case "note:undelete":
    case "note:vote":
    case "note:vote-reset":
    case "note:vote-remove":
    case "note:vote-sticker:add":
    case "note:vote-sticker:move":
    case "note:vote-sticker:remove":
    case "note:decide":
    case "decision:clear":
    case "group:create":
    case "group:update-name":
    case "group:delete":
    case "group:auto:apply":
    case "group:arrange":
    case "demo:notes:add":
    case "idea-map:resize":
    case "stroke:add":
    case "stroke:delete":
    case "stroke:erase":
    case "stroke:restore":
    case "shape:add":
    case "shape:update":
    case "shape:delete":
    case "shape:restore":
    case "image:place":
    case "image:delete":
    case "image:undelete":
    case "branch:grow":
    case "branch:connect":
    case "branch:disconnect":
      return true;
    // 付箋のコメント（ADR 0070）は付箋の位置・票・決定を変えないので、盤面の操作に数えない
    // （タイマーが止まっている間・決めた後も書ける）。書ける所は note-comments.ts が確かめる。
    case "note:comment:add":
    case "note:comment:delete":
    case "reaction:send":
    case "cursor:update":
    case "view:update":
    case "presenter-follow:update":
    case "note:share:status":
    case "note:move:status":
    case "group:auto:prepare":
    case "group:auto:preview":
    case "note:search-near":
    case "word-swaps:open":
    case "note:move:cancel":
    case "note:content-status":
    case "cursor:leave":
    case "adoption-focus:update":
    case "host:transfer":
    case "member:remove":
    case "room:rename":
    case "room:entry-lock":
    case "room:step-minutes":
    case "room:idea-map-settings":
    case "room:skipped-steps":
    case "room:flow-steps":
    case "room:recipe-consult":
    case "stitch-prompt:draft":
    case "outcome-break:seen":
    case "stitch-prompt:examples":
    // PRD の札は自由な盤面で時計に関係なく置ける。書ける人は prd-card.ts の canEdit で確かめる。
    case "prd-card:place":
    case "prd-card:move":
    case "prd-card:resize":
    // 元の成果の AI のカードの置き場所も同じ。書ける人は continuation-board-positions.ts の canEdit で確かめる。
    case "graph-card:move":
    case "outcome-item:move":
    case "touch-screen:edit":
    case "touch-screen:writing":
    case "ai-request:create":
    case "ai-request:cancel":
    case "card-request:create":
    case "card-request:cancel":
    case "free-presentation:start":
    case "free-presentation:reorder":
    case "free-presentation:advance":
    case "free-presentation:stop":
    case "free-investment:set":
    case "free-investment:close":
    case "room:board-mode":
    case "room:start-phase":
    // デモの見本は、今のステップで入れてよいかを demo-room.ts が確かめる。
    case "demo:setup":
    case "demo:fill":
    case "room:board-features":
    case "room:note-style":
    case "member:rename":
    case "member:cycle-avatar":
    case "start_phase":
    case "phase:rollback":
    case "phase:next":
    case "phase:hold":
    case "phase:ready":
    case "outcome:publish":
    case "phase:restart-writing":
    case "phase:revote":
    case "phase:runoff":
    case "sharing:start":
    case "sharing:advance":
    case "sharing:reclaim":
    case "sharing:guide":
    case "timer:start":
    case "timer:pause":
    case "timer:resume":
    case "timer:extend":
    case "timer:stop":
    case "timer:reset":
      return false;
  }
}

// フリーボードは白板として、付箋を書く・直す・動かす・消すこと、ペンで描く・消すこと、枝を伸ばす・つなぐ・外すこと、
// シールを貼る・動かす・外すこと（投票はいつでも入って抜けられる板の上の道具）を許す。
// 選んだ付箋をグループにする・名前を変える・解くことも許す（近さで自動にまとめはしない）。
// 決定・除外は流れに沿って進めるときの操作なので受けない。
const FREE_BOARD_MUTATIONS: readonly ClientMessage["type"][] = [
  // AI でグループ分けの「これにする」。押した人が案を見た後に送る。
  "group:auto:apply",
  // 選んだ付箋をグループにして、重心のあたりへ寄せる（group-arrange.ts）。
  "group:arrange",
  "note:create",
  "note:update-content",
  "note:update-font-size",
  "note:move",
  "note:bring-to-front",
  "note:duplicate",
  "note:drag:start",
  "note:drag:move",
  "note:drag:end",
  "note:delete",
  // 消した本人が、消した付箋を元に戻す（控えは note-undelete.ts）。
  "note:undelete",
  "stroke:add",
  "stroke:delete",
  "stroke:erase",
  "stroke:restore",
  // 図形・線・矢印・文字を置く・直す・消す・戻す（board-shapes.ts）。
  "shape:add",
  "shape:update",
  "shape:delete",
  "shape:restore",
  // 画面のカードを動かす・並べる・消す・戻す（置くのは HTTP。board-images.ts）。
  "image:place",
  "image:delete",
  "image:undelete",
  "branch:grow",
  "branch:connect",
  "branch:disconnect",
  "note:vote-sticker:add",
  "note:vote-sticker:move",
  "note:vote-sticker:remove",
  "note:vote-remove",
  "group:create",
  "group:update-name",
  "group:delete",
  // 決定は工程ではなく、いつでも入って抜けられるモードで選ぶ。
  "note:decide",
  "decision:clear",
];

// フェーズ×ステップの種類ごとに許す操作（ADR 0045）。同じフェーズの同じ種類は、並びのどこに
// 置いても同じ操作を許す。既定の並びにない組み合わせ（課題の2軸など）は何も許さない。
const allowedBoardMutationsByPhase: {
  [Phase in keyof typeof PHASE_STEP_COUNTS]: Partial<
    Record<StepKind, readonly ClientMessage["type"][]>
  >;
} = {
  1: {
    write: [
      "note:create",
      "note:update-content",
      "note:update-font-size",
      "note:delete",
    ],
    share: [
      "note:publish",
      "note:unpublish",
      "note:update-content",
      "note:update-font-size",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
    group: [
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
      "group:create",
      "group:update-name",
      "group:auto:apply",
      // 選んだ付箋を人の手でグループにする・解く（group-arrange.ts）。
      "group:arrange",
      "demo:notes:add",
    ],
    vote: [
      "note:vote",
      "note:vote-reset",
      "note:vote-remove",
      "note:vote-sticker:add",
      "note:vote-sticker:move",
      "note:vote-sticker:remove",
    ],
    decide: [
      "note:exclude",
      "note:restore",
      "note:bulk-exclude",
      "note:bulk-restore",
      "note:decide",
      "decision:clear",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
  },
  2: {
    // Step 2-1（問いの個人執筆）は自分専用付箋の作成・編集・削除だけ。
    write: [
      "note:create",
      "note:update-content",
      "note:update-font-size",
      "note:delete",
    ],
    // Step 2-2（共有）は個人執筆済み付箋の publish と、共有後の共同編集。
    // 作成・削除・グループ操作は、フェーズ2の以降のステップでも許可しない。
    share: [
      "note:publish",
      "note:unpublish",
      "note:update-content",
      "note:update-font-size",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
    vote: [
      "note:vote",
      "note:vote-reset",
      "note:vote-remove",
      "note:vote-sticker:add",
      "note:vote-sticker:move",
      "note:vote-sticker:remove",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
    decide: [
      "note:exclude",
      "note:restore",
      "note:bulk-exclude",
      "note:bulk-restore",
      "note:decide",
      "decision:clear",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
  },
  3: {
    write: [
      "note:create",
      "note:update-content",
      "note:update-font-size",
      "note:delete",
    ],
    share: [
      "note:publish",
      "note:unpublish",
      "note:update-content",
      "note:update-font-size",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
      "idea-map:resize",
    ],
    map: [
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
      "idea-map:resize",
    ],
    vote: [
      "note:vote",
      "note:vote-reset",
      "note:vote-remove",
      "note:vote-sticker:add",
      "note:vote-sticker:move",
      "note:vote-sticker:remove",
    ],
    decide: [
      "note:exclude",
      "note:restore",
      "note:bulk-exclude",
      "note:bulk-restore",
      "note:decide",
      "decision:clear",
      "note:move",
      "note:bring-to-front",
      "note:drag:start",
      "note:drag:move",
      "note:drag:end",
    ],
  },
};

function isIdeaValueFeasibilityMapPositionMessage(
  message: ClientMessage,
): message is Extract<
  ClientMessage,
  {
    type: "note:publish" | "note:move" | "note:drag:move" | "note:drag:end";
  }
> {
  return (
    message.type === "note:publish" ||
    message.type === "note:move" ||
    message.type === "note:drag:move" ||
    message.type === "note:drag:end"
  );
}

// アイデアの共有・2軸・決定では、付箋の位置を2軸の座標として扱う。
function isIdeaValueFeasibilityMappingStep(phase: RoomPhase): boolean {
  const kind = stepKindOf(phase);
  return (
    phase.kind === "step" &&
    phase.phase === 3 &&
    (kind === "share" || kind === "map" || kind === "decide")
  );
}

// 今のステップで許す操作。開始待ち・フリーボードは表を使わないので空。
export function listAllowedBoardMutations(
  phase: RoomPhase,
): readonly ClientMessage["type"][] {
  const kind = stepKindOf(phase);
  if (phase.kind !== "step" || !kind) return [];
  // 既定に無い組み合わせ（問いのグループ化・課題の2軸など、ADR 0045 の自由な並び）は、
  // その種類が既定にあるフェーズと同じ操作を許す。
  return (
    allowedBoardMutationsByPhase[phase.phase]?.[kind] ??
    PHASE_NUMBERS.map(
      (other) => allowedBoardMutationsByPhase[other][kind],
    ).find((allowed) => allowed !== undefined) ??
    []
  );
}

// 変更系メッセージをハンドラより前に判定する。null は許可、文字列は拒否理由。
// author / 可視性の認可は、このゲート通過後に各ハンドラで検証する。
export function getBoardMutationForbiddenMessage(
  phase: RoomPhase,
  message: ClientMessage,
): string | null {
  if (!isBoardMutation(message)) return null;
  if (isNoteMoveTransactionMessage(message))
    return getBoardMutationForbiddenMessage(phase, {
      type: "note:move",
      noteId: "",
      x: 0,
      y: 0,
    });
  if (isLobby(phase)) return "ボード開始前はボードを変更できません。";
  if (phase.kind === "free")
    return FREE_BOARD_MUTATIONS.includes(message.type)
      ? null
      : "フリーボードではこの操作を行えません。";
  if (
    isIdeaValueFeasibilityMappingStep(phase) &&
    isIdeaValueFeasibilityMapPositionMessage(message)
  ) {
    const position =
      message.type === "note:drag:end" ? message.position : message;
    if (
      position &&
      (!isIdeaValueFeasibilityMapCoordinate(position.x) ||
        !isIdeaValueFeasibilityMapCoordinate(position.y))
    ) {
      return `${getRoomPhaseLabel(phase)}では2軸マップ内（0〜100）の位置を指定してください。`;
    }
  }
  const allowed = listAllowedBoardMutations(phase);
  if (allowed.includes(message.type)) return null;
  return `${getRoomPhaseLabel(phase)}ではこの操作を行えません。`;
}

type AdvanceScope = Pick<HandlerCtx, "sql" | "broadcaster">;

// 接続中が 1 人（AI の席は数えない）の投票ステップか（ADR 0037 の 1 人の例外）。
function isSoloVoting(phase: RoomPhase, connected: readonly string[]): boolean {
  return isVotingStep(phase) && connected.length === 1;
}

// 参加者も接続中も 1 人だけのルームの、その人の userId（AI の席は人に数えない）。
// 外れて接続の切れた人がいるルームは、複数人のルームとして今までどおり扱う。
function getSoloUserId(ctx: AdvanceScope): string | null {
  const connected = listConnectedMemberIds(ctx.sql, ctx.broadcaster);
  if (connected.length !== 1) return null;
  return listMembers(ctx.sql).length === 1 ? connected[0] : null;
}

// 投票が、自動で進めてよいところまで済んでいるか（ADR 0069）。投票のステップ以外は true。
// 全員の投票がそろった予告と時間切れの予告だけがこの条件を見る。人が押した
// 「次のステップへ」は、票が残っている人がいても進める（getAdvanceBlock は投票を見ない）。
function isVotingSettled(ctx: AdvanceScope, current: RoomPhase): boolean {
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

// そのフェーズの付箋の票とシールを消す（投票のやり直しと、同じフェーズの2つ目の投票）。
function clearPhaseVotes(sql: SqlStorage, phase: number): void {
  sql.exec(
    "DELETE FROM note_vote_stickers WHERE note_id IN (SELECT id FROM notes WHERE phase = ?1)",
    phase,
  );
  sql.exec(
    "DELETE FROM note_votes WHERE note_id IN (SELECT id FROM notes WHERE phase = ?1)",
    phase,
  );
}

async function startAdvanceNotice(
  ctx: Pick<HandlerCtx, "sql" | "storage" | "broadcaster">,
  trigger: AdvanceNotice["trigger"],
  initiatorUserId: string | null,
  runoffCandidateIds?: readonly string[],
  completes = false,
): Promise<void> {
  // 予告の長さは、きっかけ・ステップ・移動先によらず ADVANCE_NOTICE_MS の 1 つだけ。
  // 展示のデモだけは待ち時間を短くする。
  const now = Date.now();
  const notice: AdvanceNotice = {
    noticeId: crypto.randomUUID(),
    phaseRevision: getPhaseRevision(ctx.sql),
    trigger,
    initiatorUserId,
    endsAt: now + (isDemoRoom(ctx.sql) ? DEMO_NOTICE_MS : ADVANCE_NOTICE_MS),
    durationMs: ADVANCE_NOTICE_MS,
    ...(runoffCandidateIds ? { runoff: true as const } : {}),
    ...(completes ? { completes: true as const } : {}),
  };
  if (runoffCandidateIds)
    ctx.storage.transactionSync(() =>
      saveRunoffNotice(ctx.sql, notice, runoffCandidateIds),
    );
  else saveAdvanceNotice(ctx.sql, notice);
  await syncRoomAlarm(ctx.storage, ctx.sql);
  ctx.broadcaster.broadcastToAll({
    type: "phase:notice",
    notice,
    serverNow: now,
  });
}

async function cancelAdvanceNotice(
  ctx: Pick<HandlerCtx, "sql" | "storage" | "broadcaster">,
  reason?: AdvanceNoticeEndReason,
): Promise<void> {
  if (!clearAdvanceNotice(ctx.sql)) return;
  await syncRoomAlarm(ctx.storage, ctx.sql);
  if (reason) broadcastAdvanceNotice(ctx.broadcaster, null, reason);
}

// 予告を、いまの共有状態に合わせる。クライアントの操作・接続の増減・alarm の
// たびに呼び、次を1か所で決める。
// - 条件を満たさなくなった予告、延長された時間切れの予告、見る人がいない予告を消す。
//   自動で出した予告（投票がそろった・時間切れ）は、投票がそろわなくなっても消す。
//   人が押した予告は、票が残っている人がいても続ける（ADR 0069）
// - 最後の1票で全員の投票がそろった時（votesJustCompleted）に予告を出す。
//   接続中が1人でも予告を出す（次へ進む前に必ず止められるようにする）
// - 時間切れで、工程固有の条件を満たしていれば予告を出す（共有の工程を除く）。
//   投票のステップは、投票がそろうまで時間切れでは出さない
// 工程を進めたときは true を返す。
export async function reconcileAdvanceNotice(
  ctx: HandlerCtx,
  options: { votesJustCompleted?: boolean } = {},
): Promise<boolean> {
  const phase = getPhase(ctx.sql);
  const connected = listConnectedMemberIds(ctx.sql, ctx.broadcaster);
  const timer = getTimerState(ctx.sql);
  const blocked = getAdvanceBlock(ctx, phase) !== null;
  const votingSettled = isVotingSettled(ctx, phase);
  const notice = getAdvanceNotice(ctx.sql);
  if (notice) {
    // 決選投票と完了の予告は、次のステップへ進む条件ではなく、それぞれを始められる条件で見る。
    const noticeBlocked = notice.completes
      ? !canPublishOutcome(ctx.sql, phase)
      : notice.runoff
        ? getRunoffBlock(ctx, phase, listRunoffCandidateIds(ctx.sql)) !== null
        : blocked;
    // 全員が切断した予告は、知らせる相手がいないので理由を配らずに消す。
    if (connected.length === 0 || isRoomClosed(ctx.sql))
      await cancelAdvanceNotice(ctx);
    else if (notice.trigger === "timer" && timer.status !== "ended")
      await cancelAdvanceNotice(ctx, "extended");
    // 押した人がルームから外れたら、その人の要求は取り下げたものとして扱う。
    else if (
      notice.initiatorUserId !== null &&
      !isMember(ctx.sql, notice.initiatorUserId)
    )
      await cancelAdvanceNotice(ctx, "withdrawn");
    else if (noticeBlocked || (notice.trigger !== "member" && !votingSettled))
      await cancelAdvanceNotice(ctx, "unmet");
    else return false;
  }
  if (
    blocked ||
    !votingSettled ||
    connected.length === 0 ||
    phase.kind !== "step"
  )
    return false;
  if (
    options.votesJustCompleted &&
    // 展示のデモは、票が入ったところを見せてから進行役が進める。
    !isDemoRoom(ctx.sql) &&
    isVotingStep(phase) &&
    !isVotesNoticeHeld(ctx.sql, getPhaseRevision(ctx.sql))
  ) {
    await startAdvanceNotice(ctx, "votes", null);
    return false;
  }
  // 共有のステップで最後の人の発表が終わったら、誰も押さなくても予告を出す。
  // 一巡した時に付けた印を消して出すので、止めた後・入り直しでは出し直さない。
  // 1 人のルーム（入った時点で一巡したことにする）と巻き戻しでは印が無いので出さない。
  if (isSharingStep(phase)) {
    const sharing = getSharingState(ctx.sql);
    if (
      sharing?.status === "complete" &&
      takeSharingDoneNotice(ctx.sql, sharing.revision)
    ) {
      await startAdvanceNotice(ctx, "sharing", null);
      return false;
    }
  }
  // 1 人の投票の時間切れの予告は「まって！」でも止められる（ADR 0037 の 1 人の例外）。
  // 止めた後は自動で出し直さず、本人の「次のステップへ」で進む。
  if (
    timer.status === "ended" &&
    isSoloVoting(phase, connected) &&
    isVotesNoticeHeld(ctx.sql, getPhaseRevision(ctx.sql))
  )
    return false;
  // 共有の時間切れは発表者の交代に使う（sharing.ts）。工程は進めない。
  // 展示のデモは、説明している間に勝手に進まないよう、時間切れでは進めない。
  if (timer.status === "ended" && !isSharingStep(phase) && !isDemoRoom(ctx.sql))
    await startAdvanceNotice(ctx, "timer", null);
  return false;
}

// 完了の予告を始める（ADR 0072）。予告を見る人がいない（接続中が0人の）ときは false を返し、
// 呼び出し元がそのまま完了する。予告中の2回目は予告を作り直さない（残り時間を延ばさない）。
export async function startCompletionNotice(ctx: HandlerCtx): Promise<boolean> {
  if (getAdvanceNotice(ctx.sql)) return true;
  if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0)
    return false;
  if (ctx.authorizeMutation?.() === false) {
    ctx.broadcaster.authorize(ctx.ws);
    return true;
  }
  await startAdvanceNotice(ctx, "member", ctx.userId, undefined, true);
  return true;
}

// 完了の予告の時間が過ぎていれば、予告を消してその予告を返す。完了（成果の保全と全員への配信）は
// RoomDO が行う。条件を満たさなくなっていれば、完了せずに予告だけを消す。
export async function takeDueCompletionNotice(
  ctx: HandlerCtx,
  now: number = Date.now(),
): Promise<AdvanceNotice | null> {
  const notice = getAdvanceNotice(ctx.sql);
  if (!notice?.completes || notice.endsAt > now) return null;
  if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0) {
    await cancelAdvanceNotice(ctx);
    return null;
  }
  if (
    notice.phaseRevision !== getPhaseRevision(ctx.sql) ||
    !canPublishOutcome(ctx.sql, getPhase(ctx.sql))
  ) {
    await cancelAdvanceNotice(ctx, "unmet");
    return null;
  }
  clearAdvanceNotice(ctx.sql);
  return notice;
}

// 予告の時間が過ぎていれば、通常の進行と同じ確定前検査を通して工程を進める。
export async function completeDueAdvanceNotice(
  ctx: HandlerCtx,
  now: number = Date.now(),
): Promise<boolean> {
  const notice = getAdvanceNotice(ctx.sql);
  if (!notice || notice.completes || notice.endsAt > now) return false;
  const phase = getPhase(ctx.sql);
  // 切断の通知が届かないまま誰もいなくなったルームは進めない（reconcile と同じ決まり）。
  if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0) {
    await cancelAdvanceNotice(ctx);
    return false;
  }
  const runoffCandidateIds = notice.runoff
    ? listRunoffCandidateIds(ctx.sql)
    : null;
  if (
    notice.phaseRevision !== getPhaseRevision(ctx.sql) ||
    (runoffCandidateIds
      ? getRunoffBlock(ctx, phase, runoffCandidateIds)
      : getAdvanceBlock(ctx, phase)) !== null ||
    // 自動で出した予告は、投票がそろっていなければ進めない（人が押した予告は進める）。
    (notice.trigger !== "member" && !isVotingSettled(ctx, phase))
  ) {
    await cancelAdvanceNotice(ctx, "unmet");
    return false;
  }
  const committed = runoffCandidateIds
    ? await commitRunoff(ctx, phase, notice.phaseRevision, runoffCandidateIds)
    : await commitAdvance(ctx, phase, notice.phaseRevision);
  // 確定できなかった予告を残すと alarm が繰り返されるので、必ず消す。
  if (!committed) await cancelAdvanceNotice(ctx, "unmet");
  return committed;
}

// 次のステップへの移行を確定する。付箋の掃除・遷移・タイマー停止・予告の消去を
// 同じストレージトランザクションで行う。呼び出し元は getAdvanceBlock を通して
// から呼ぶ（current はステップで、進む先がある）。
async function commitAdvance(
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
  ctx.broadcaster.broadcastToAll({
    type: "phase:updated",
    groupRevision: Number(
      ctx.sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
        .group_revision,
    ),
    mapRevision: Number(
      ctx.sql.exec("SELECT map_revision FROM room_state WHERE id=1").one()
        .map_revision,
    ),
    phase: next,
    ...(isAdditionalWriting(ctx.sql, next)
      ? { isAdditionalWriting: true }
      : {}),
    phaseRevision: getPhaseRevision(ctx.sql),
    rollbackTarget: getRollbackTarget(ctx.sql),
  });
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
  ctx.broadcaster.broadcastToAll({
    type: "phase:updated",
    groupRevision: Number(
      ctx.sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
        .group_revision,
    ),
    mapRevision: Number(
      ctx.sql.exec("SELECT map_revision FROM room_state WHERE id=1").one()
        .map_revision,
    ),
    phase: next,
    phaseRevision: getPhaseRevision(ctx.sql),
    rollbackTarget: getRollbackTarget(ctx.sql),
  });
  return true;
}

// フェーズ進行は在籍者が行える。
export const phaseHandlers: MessageHandlers<
  | "start_phase"
  | "phase:next"
  | "phase:hold"
  | "phase:ready"
  | "phase:restart-writing"
  | "phase:revote"
  | "phase:runoff"
> = {
  // ロビー → Step 1-1（ボード開始）。在籍メンバーが開始できる。
  start_phase: (ctx, _message) => {
    if (!isLobby(getPhase(ctx.sql))) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "すでに開始済みです。",
      });
      return;
    }
    // フリーボードを選んだルームは、1-1 ではなくフリーボードに入る。
    // アイデアから始めるルームは、課題と問いのフェーズを通らず 3-1 に入る。
    const firstStep: RoomPhase =
      getBoardMode(ctx.sql) === "free"
        ? { kind: "free" }
        : hasArrangedFlowSteps(ctx.sql)
          ? firstFlowPhase(getFlowSteps(ctx.sql))
          : { kind: "step", phase: getStartPhase(ctx.sql), step: 1 };
    ctx.storage.transactionSync(() => {
      recordProgressTransition(ctx.sql, getPhase(ctx.sql), firstStep, "next");
      savePhase(ctx.sql, firstStep);
    });
    ctx.broadcaster.broadcastToAll({
      type: "phase:updated",
      groupRevision: Number(
        ctx.sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
          .group_revision,
      ),
      mapRevision: Number(
        ctx.sql.exec("SELECT map_revision FROM room_state WHERE id=1").one()
          .map_revision,
      ),
      phase: firstStep,
      phaseRevision: getPhaseRevision(ctx.sql),
      rollbackTarget: getRollbackTarget(ctx.sql),
    });
  },

  // 完了の表明は廃止した（ADR 0037）。開いたままの旧クライアントが送っても
  // 状態を変えず、エラーも返さない。
  "phase:ready": () => {},

  // 現在のステップ → 次のステップ。工程固有の条件を満たしていれば誰でも送れる。
  // 接続中が1人でも予告を始める（1人で使うときも「まって！」で止められるように）。
  // 予告を見る人がいない（接続中が0人の）ときだけ、予告なしで進める。
  "phase:next": async (ctx, message) => {
    const current = getPhase(ctx.sql);
    if (!matchesExpectedPhase(ctx, message)) {
      replyForbidden(ctx);
      return;
    }
    const blocked = getAdvanceBlock(ctx, current);
    if (blocked) {
      // 最終ステップなど進む先が無いときは、何も配らずに終える。
      if (blocked.message)
        ctx.reply({
          type: "error",
          code: "forbidden",
          message: blocked.message,
        });
      return;
    }
    // 予告中の2回目は予告を作り直さない（残り時間を延ばさない）。
    if (getAdvanceNotice(ctx.sql)) return;
    if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0) {
      await commitAdvance(ctx, current, message.expectedRevision);
      return;
    }
    // 前段の非同期待機の間に期限・在籍が失われた要求では、予告を始めない。
    if (ctx.authorizeMutation?.() === false) {
      ctx.broadcaster.authorize(ctx.ws);
      return;
    }
    await startAdvanceNotice(ctx, "member", ctx.userId);
  },

  // 予告の取り消し。押した本人もほかの人も「まって！」で同じ要求を送る。
  "phase:hold": async (ctx, message) => {
    const notice = getAdvanceNotice(ctx.sql);
    // 時間切れの予告は「＋1分」（timer:extend）でだけ止められる。
    // 1 人の投票だけは「まって！」でも止められる（ADR 0037 の 1 人の例外）。
    if (
      !notice ||
      notice.noticeId !== message.noticeId ||
      (notice.trigger === "timer" &&
        !isSoloVoting(
          getPhase(ctx.sql),
          listConnectedMemberIds(ctx.sql, ctx.broadcaster),
        ))
    ) {
      replyForbidden(ctx);
      return;
    }
    if (ctx.authorizeMutation?.() === false) {
      ctx.broadcaster.authorize(ctx.ws);
      return;
    }
    ctx.storage.transactionSync(() => {
      clearAdvanceNotice(ctx.sql);
      if (notice.trigger === "votes" || notice.trigger === "timer")
        holdVotesNotice(ctx.sql, notice.phaseRevision);
    });
    await syncRoomAlarm(ctx.storage, ctx.sql);
    // 止めた人は配らない。押した本人がやめたことだけは理由で区別する。
    broadcastAdvanceNotice(
      ctx.broadcaster,
      null,
      notice.initiatorUserId === ctx.userId ? "withdrawn" : "held",
    );
  },
  "phase:restart-writing": (ctx, message) => restartPhase(ctx, message, false),
  "phase:revote": (ctx, message) => restartPhase(ctx, message, true),

  // 決選投票。選んだ付箋だけで投票し直す前に、次のステップへ進むときと同じ予告を出す。
  // 予告の時間が過ぎたら completeDueAdvanceNotice が commitRunoff で確定する。
  "phase:runoff": async (ctx, message) => {
    const current = getPhase(ctx.sql);
    if (
      !matchesExpectedPhase(ctx, message) ||
      getAdvanceNotice(ctx.sql) !== null ||
      getRunoffBlock(ctx, current, message.candidateNoteIds) !== null
    ) {
      replyForbidden(ctx);
      return;
    }
    if (ctx.authorizeMutation?.() === false) {
      ctx.broadcaster.authorize(ctx.ws);
      return;
    }
    // 予告を見る人がいない（接続中が0人の）ときは、次のステップへ進むときと同じく予告なしで確定する。
    if (listConnectedMemberIds(ctx.sql, ctx.broadcaster).length === 0) {
      await commitRunoff(ctx, current, message.expectedRevision, [
        ...message.candidateNoteIds,
      ]);
      return;
    }
    await startAdvanceNotice(ctx, "member", ctx.userId, [
      ...message.candidateNoteIds,
    ]);
  },
};

// 決選投票を始められない理由。null なら始められる。決定のステップで、まだ決まっておらず、
// 戻る投票があり、選んだ付箋がどれもこのフェーズの共有した付箋で 2 枚以上あるときだけ始められる。
function getRunoffBlock(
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
function runoffTargetPhase(
  sql: SqlStorage,
  current: Extract<RoomPhase, { kind: "step" }>,
): RoomPhase | null {
  if (hasArrangedFlowSteps(sql))
    return previousFlowPhaseOfKind(current, getFlowSteps(sql), "vote");
  return { ...current, step: VOTING_STEP_BY_PHASE[current.phase] };
}

// 決選投票を確定する。前の回の票の数を残し、選んだ付箋だけを候補にして（選ばなかった付箋は除外、
// 選んだ除外済みの付箋は戻す）、票を空にして投票へ戻る。工程の更新と同じトランザクションで行う。
async function commitRunoff(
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
  ctx.broadcaster.broadcastToAll({
    type: "phase:updated",
    groupRevision: Number(
      ctx.sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
        .group_revision,
    ),
    mapRevision: Number(
      ctx.sql.exec("SELECT map_revision FROM room_state WHERE id=1").one()
        .map_revision,
    ),
    phase: next,
    phaseRevision: getPhaseRevision(ctx.sql),
    rollbackTarget: getRollbackTarget(ctx.sql),
  });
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
async function restartPhase(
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
  ctx.broadcaster.broadcastToAll({
    type: "phase:updated",
    groupRevision: Number(
      ctx.sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
        .group_revision,
    ),
    mapRevision: Number(
      ctx.sql.exec("SELECT map_revision FROM room_state WHERE id=1").one()
        .map_revision,
    ),
    phase: next,
    ...(isAdditionalWriting(ctx.sql, next)
      ? { isAdditionalWriting: true }
      : {}),
    phaseRevision: getPhaseRevision(ctx.sql),
    rollbackTarget: getRollbackTarget(ctx.sql),
  });
}

// 2軸の座標（0〜100）と盤面の座標の対応。2軸の基準の広さ（1600×900）を盤面の px に当てる。
const MAP_TO_BOARD = { width: 1600, height: 900 } as const;
// 2軸へ移すときに使う範囲。端に貼り付かないよう、内側 10〜90 に収める。
const MAP_MARGIN = 10;

// 課題・問いのフェーズに置いた2軸評価へ入る・出るときに、そのフェーズの共有した付箋の座標を移し替える。
// 入るときは盤面の並びをそのまま縮めて2軸の内側へ（上ほど価値が高い）、出るときは2軸の並びのまま
// 盤面の広さへ戻す。どちらも並びの左右・上下は変えない。
function moveNotesBetweenBoardAndMap(
  sql: SqlStorage,
  notePhase: number,
  to: "map" | "board",
): void {
  const rows = sql
    .exec(
      "SELECT id, x, y FROM notes WHERE phase = ?1 AND visibility = 'shared'",
      notePhase,
    )
    .toArray()
    .map((row) => ({ id: String(row.id), x: Number(row.x), y: Number(row.y) }));
  if (rows.length === 0) return;
  const now = new Date().toISOString();
  const place = (id: string, x: number, y: number) =>
    sql.exec(
      "UPDATE notes SET x = ?2, y = ?3, updated_at = ?4 WHERE id = ?1",
      id,
      x,
      y,
      now,
    );
  if (to === "board") {
    for (const row of rows)
      place(
        row.id,
        Math.round((row.x / 100) * MAP_TO_BOARD.width),
        Math.round(((100 - row.y) / 100) * MAP_TO_BOARD.height),
      );
    return;
  }
  const xs = rows.map((row) => row.x);
  const ys = rows.map((row) => row.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const spanX = Math.max(...xs) - left;
  const spanY = Math.max(...ys) - top;
  const inner = 100 - 2 * MAP_MARGIN;
  for (const row of rows) {
    const across = spanX > 0 ? (row.x - left) / spanX : 0.5;
    const down = spanY > 0 ? (row.y - top) / spanY : 0.5;
    place(
      row.id,
      Math.round((MAP_MARGIN + across * inner) * 10) / 10,
      Math.round((100 - MAP_MARGIN - down * inner) * 10) / 10,
    );
  }
}
