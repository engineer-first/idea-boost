// note:* メッセージのハンドラ。各ハンドラは
// 「認可（author / 可視性）→ 保存 → 配信 → 必要なら自動再編成」の順で閉じる。

import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_SPAWN_JITTER,
  NOTE_SPAWN_X_MIN,
  NOTE_SPAWN_Y_MIN,
} from "../../contracts/board";
import {
  FREE_BOARD_NOTE_LIMIT,
  placeFreeBoardNote,
  placeFreeBoardNoteInArea,
  placeFreeBoardNoteNear,
} from "../../contracts/free-board-placement";
import {
  isGroupingStep,
  isIdeaSharingStep,
  isPersonalWritingStep,
  isVotingStep,
  notePhaseOf,
} from "../../contracts/phase";
import {
  canPublishNoteInTurn,
  canReturnNoteToPrivateInTurn,
} from "../../contracts/sharing";
import { listAiSeatIds } from "./ai-seats";
import { listBoardStrokeBounds } from "./board-strokes";
import type { SocketAttachment } from "./broadcast";
import { continuationFootprints } from "./canvas-continuation";
import { getDecision } from "./decisions";
import {
  hasReachedNoteDragStartRateLimit,
  hasUsedNoteDragId,
  recordUsedNoteDragId,
} from "./drag-operations";
import { autoReorganize, removeNoteGroups } from "./groups";
import {
  type HandlerCtx,
  type MessageHandlers,
  replyForbidden,
} from "./handler-context";
import { broadcastIdeaMapState, isIdeaMapVisiblePhase } from "./idea-map";
import { getMemberColor } from "./members";
import { hasMoveLock } from "./move-operations";
import { isNoteContentLockedNow } from "./note-content-lock";
import { saveDeletedNote } from "./note-undelete";
import {
  bringNoteToFront,
  broadcastNoteInserted,
  broadcastNoteUpdated,
  broadcastVoteUpdated,
  canEdit,
  deleteNote,
  excludeNotesForBulkOperation,
  findNote,
  insertNote,
  isVisibleTo,
  listBulkExclusionCandidates,
  listBulkRestoreTargets,
  moveNote,
  type NoteRow,
  nextStackOrder,
  publishNote,
  requireNoteInCurrentPhase,
  restoreNotesForBulkOperation,
  setNoteExcluded,
  toProtocolNote,
  touchNote,
  unpublishNoteAtIndex,
  updateNoteFontSize,
} from "./notes";
import {
  getPhase,
  getPhaseRevision,
  isTimerExemptPersonalNoteMutation,
} from "./phase";
import { commitShare } from "./share-operations";
import { getSharingState } from "./sharing-state";
import { getStartPhase } from "./start-phase-store";
import { getTimerState } from "./timer";
import {
  addUserNoteVote,
  addVoteSticker,
  countUserNoteVotes,
  deleteNoteVotes,
  findVoteSticker,
  hasCompletedVoting,
  hasReachedVoteLimit,
  moveVoteSticker,
  removeOneUserNoteVote,
  removeUserNoteVotes,
  removeVoteSticker,
} from "./votes";

function broadcastVotingStatusIfChanged(
  ctx: HandlerCtx,
  wasComplete: boolean,
): void {
  const phase = getPhase(ctx.sql);
  if (phase.kind !== "step" || !isVotingStep(phase)) return;
  const isComplete = hasCompletedVoting(ctx.sql, ctx.userId, phase.phase);
  if (isComplete === wasComplete) return;
  ctx.broadcaster.broadcastToAll({
    type: "member_vote_status",
    userId: ctx.userId,
    isComplete,
  });
}

function autoReorganizeAtGroupingStep(ctx: HandlerCtx): void {
  const phase = getPhase(ctx.sql);
  if (isGroupingStep(phase) && phase.kind === "step") {
    autoReorganize(ctx.storage, ctx.broadcaster, phase.phase);
  }
}

// 個人執筆ステップでは自分の private 付箋だけが変更対象。前フェーズから
// 残っている共有付箋は記録として凍結する（canEdit の「shared は全員編集可」
// が個人執筆ステップへ漏れ込むのを塞ぐ）。
function isFrozenSharedNoteAtPersonalStep(
  ctx: HandlerCtx,
  row: NoteRow,
): boolean {
  return (
    row.visibility !== "private" && isPersonalWritingStep(getPhase(ctx.sql))
  );
}

// フリーボードの板に出ている付箋の占める範囲。長い付箋は高さも数える。
/** 置き場所を探すときは、成果から続けたルームの札とその上の帯も避ける（枚数には数えない）。 */
function withContinuation(
  sql: SqlStorage,
  footprints: { x: number; y: number; height: number }[],
): { x: number; y: number; height: number }[] {
  return footprints.concat(continuationFootprints(sql));
}

export function listFreeBoardFootprints(
  sql: SqlStorage,
  phase: number,
): { x: number; y: number; height: number }[] {
  return sql
    .exec<{ x: number; y: number; content: string; font_size: number }>(
      `SELECT n.x, n.y, n.content, COALESCE(a.font_size, ?2) AS font_size
         FROM notes n LEFT JOIN note_appearances a ON a.note_id = n.id
        WHERE n.phase = ?1 AND n.visibility = 'shared'`,
      phase,
      NOTE_DEFAULT_FONT_SIZE,
    )
    .toArray()
    .map((row) => ({
      x: Number(row.x),
      y: Number(row.y),
      height: getNoteHeight(String(row.content), Number(row.font_size)),
    }));
}

async function contentDigest(content: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(content),
  );
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export const noteHandlers: MessageHandlers<
  | "note:create"
  | "note:publish"
  | "note:unpublish"
  | "note:update-content"
  | "note:content-status"
  | "note:update-font-size"
  | "note:move"
  | "note:bring-to-front"
  | "note:duplicate"
  | "note:drag:start"
  | "note:drag:move"
  | "note:drag:end"
  | "note:exclude"
  | "note:restore"
  | "note:bulk-exclude"
  | "note:bulk-restore"
  | "note:delete"
  | "note:vote"
  | "note:vote-reset"
  | "note:vote-remove"
  | "note:vote-sticker:add"
  | "note:vote-sticker:move"
  | "note:vote-sticker:remove"
> = {
  "note:create": (ctx, message) => {
    const phase = getPhase(ctx.sql);
    const notePhase = notePhaseOf(phase);
    if (notePhase === null) {
      replyForbidden(ctx);
      return;
    }
    const now = new Date().toISOString();
    const color = getMemberColor(ctx.sql, ctx.userId) ?? "yellow";
    // フリーボードは書いたらすぐ全員の板に出し、置き場所はアプリが空いた所に決める。
    const free = phase.kind === "free";
    const footprints = free ? listFreeBoardFootprints(ctx.sql, notePhase) : [];
    if (free && footprints.length >= FREE_BOARD_NOTE_LIMIT) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: `フリーボードに出せる付箋は ${FREE_BOARD_NOTE_LIMIT} 枚までです。`,
        operationId: message.operationId,
      });
      return;
    }
    // 書いた人の見えている所が届けば、その中の空いた所へ散らして置く。
    const position = free
      ? message.placementArea
        ? placeFreeBoardNoteInArea(
            withContinuation(ctx.sql, footprints),
            message.placementArea,
            {
              random: Math.random,
              strokes: listBoardStrokeBounds(ctx.sql),
              height: getNoteHeight(
                message.content ?? "",
                NOTE_DEFAULT_FONT_SIZE,
              ),
            },
          )
        : placeFreeBoardNote(withContinuation(ctx.sql, footprints))
      : {
          x: NOTE_SPAWN_X_MIN + Math.random() * NOTE_SPAWN_JITTER,
          y: NOTE_SPAWN_Y_MIN + Math.random() * NOTE_SPAWN_JITTER,
        };

    const note: NoteRow = {
      id: crypto.randomUUID(),
      author_id: ctx.userId,
      content: message.content ?? "",
      visibility: free ? "shared" : "private",
      color: color,
      font_size: NOTE_DEFAULT_FONT_SIZE,
      x: position.x,
      y: position.y,
      stack_order: nextStackOrder(ctx.sql),
      created_at: now,
      updated_at: now,
      phase: notePhase,
      excluded: false,
    };
    insertNote(ctx.sql, note);
    broadcastNoteInserted(ctx.sql, ctx.broadcaster, note, message.operationId);
  },

  // フリーボードでは、ほかの人の付箋も複製できる。複製は複製した人の付箋として、元のすぐ隣に出す。
  "note:duplicate": (ctx, message) => {
    const refuse = (reason?: string) =>
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: reason ?? "この付箋は複製できません。",
        operationId: message.operationId,
      });
    const phase = getPhase(ctx.sql);
    const notePhase = notePhaseOf(phase);
    const source = findNote(ctx.sql, message.noteId);
    if (
      phase.kind !== "free" ||
      notePhase === null ||
      !source ||
      source.phase !== notePhase ||
      source.visibility !== "shared" ||
      !isVisibleTo(source, ctx.userId)
    ) {
      refuse();
      return;
    }
    const footprints = listFreeBoardFootprints(ctx.sql, notePhase);
    if (footprints.length >= FREE_BOARD_NOTE_LIMIT) {
      refuse(
        `フリーボードに出せる付箋は ${FREE_BOARD_NOTE_LIMIT} 枚までです。`,
      );
      return;
    }
    const now = new Date().toISOString();
    const position = placeFreeBoardNoteNear(
      source,
      withContinuation(ctx.sql, footprints),
    );
    const note: NoteRow = {
      id: crypto.randomUUID(),
      author_id: ctx.userId,
      content: source.content,
      visibility: "shared",
      color: getMemberColor(ctx.sql, ctx.userId) ?? "yellow",
      font_size: source.font_size,
      x: position.x,
      y: position.y,
      stack_order: nextStackOrder(ctx.sql),
      created_at: now,
      updated_at: now,
      phase: notePhase,
      excluded: false,
    };
    insertNote(ctx.sql, note);
    broadcastNoteInserted(ctx.sql, ctx.broadcaster, note, message.operationId);
  },

  "note:publish": (ctx, message) => {
    if (message.operationId) {
      commitShare(ctx, message, (nextCtx, clean) => {
        if (clean.type === "note:publish")
          noteHandlers["note:publish"](nextCtx, clean);
      });
      return;
    }
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (row.author_id !== ctx.userId || row.visibility !== "private") {
      replyForbidden(ctx);
      return;
    }
    if (
      !canPublishNoteInTurn(
        getPhase(ctx.sql),
        getSharingState(ctx.sql),
        ctx.userId,
      )
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "付箋を共有できるのは自分の発表中だけです。",
      });
      return;
    }
    const updatedAt = new Date().toISOString();
    const stackOrder = publishNote(
      ctx.sql,
      message.noteId,
      message.x,
      message.y,
      updatedAt,
    );
    broadcastNoteInserted(ctx.sql, ctx.broadcaster, {
      ...row,
      visibility: "shared",
      x: message.x,
      y: message.y,
      stack_order: stackOrder,
      updated_at: updatedAt,
    });
    autoReorganizeAtGroupingStep(ctx);
  },

  "note:unpublish": (ctx, message) => {
    if (message.operationId) {
      commitShare(ctx, message, (nextCtx, clean) => {
        if (clean.type === "note:unpublish")
          noteHandlers["note:unpublish"](nextCtx, clean);
      });
      return;
    }
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (row.author_id !== ctx.userId || row.visibility !== "shared") {
      replyForbidden(ctx);
      return;
    }
    const phase = getPhase(ctx.sql);
    if (
      !canReturnNoteToPrivateInTurn(phase, getSharingState(ctx.sql), ctx.userId)
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "付箋を戻せるのは自分の発表中だけです。",
      });
      return;
    }
    if (hasMoveLock(ctx.sql, message.noteId)) {
      replyForbidden(ctx);
      return;
    }
    const owner = ctx.broadcaster.findActiveDrag(message.noteId);
    if (owner && owner.socket !== ctx.ws) {
      replyForbidden(ctx);
      return;
    }
    // 3-2 ではドックへ戻す pointerup/cancel まで匿名 map lock を維持する。
    // 他フェーズでは従来どおり unpublish と同時にドラッグを終了する。
    if (owner?.socket === ctx.ws && !isIdeaMapVisiblePhase(phase)) {
      ctx.broadcaster.retireActiveDrag(ctx.ws);
    }
    // shared の行を消す通知は、可視性を変える前に全メンバーへ送る。
    ctx.broadcaster.broadcast(
      { type: "note:deleted", noteId: message.noteId },
      toProtocolNote(ctx.sql, row, ctx.userId),
    );
    const updatedAt = new Date().toISOString();
    if (!isGroupingStep(phase)) removeNoteGroups(ctx, message.noteId, phase);
    const reorderedPrivateNotes = unpublishNoteAtIndex(
      ctx.sql,
      message.noteId,
      ctx.userId,
      row.phase,
      message.privateIndex ?? Number.MAX_SAFE_INTEGER,
      updatedAt,
    );
    for (const reordered of reorderedPrivateNotes) {
      if (reordered.id === message.noteId) continue;
      broadcastNoteUpdated(ctx.sql, ctx.broadcaster, reordered);
    }
    const returned = reorderedPrivateNotes.find(
      (candidate) => candidate.id === message.noteId,
    );
    if (!returned) return;
    // private 化後は作者だけに同じIDの付箋を復帰させる。
    broadcastNoteInserted(ctx.sql, ctx.broadcaster, returned);
    autoReorganizeAtGroupingStep(ctx);
  },

  "note:update-content": async (ctx, message) => {
    // WebCrypto は非同期なので、権限とフェーズの検査は計算が終わった後に行う。
    const digest = await contentDigest(message.content);
    // 受信時に有効でも、digestの待機中に期限切れ・キックが起き得る。
    if (
      !ctx.broadcaster.authorize(ctx.ws) ||
      ctx.authorizeMutation?.() === false
    )
      return;
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    const freeBoard = getPhase(ctx.sql).kind === "free";
    if (
      !canEdit(row, ctx.userId) ||
      row.excluded ||
      isFrozenSharedNoteAtPersonalStep(ctx, row) ||
      isDecidedFreeBoardNote(ctx, row.id) ||
      // 本流の付箋は、共有した後も書いた本人だけが直す（フリーボードは板にいる人なら誰でも）。
      // AI が書いた付箋は人が直せる（ADR 0055）。
      (!freeBoard &&
        row.author_id !== ctx.userId &&
        !listAiSeatIds(ctx.sql).has(row.author_id)) ||
      isNoteContentLockedNow(ctx.sql, row)
    ) {
      replyForbidden(ctx);
      return;
    }
    // フリーボードは共同で編む板なので、後から確定したほうが勝つ。見ていた版が古くても、今の版の続きとして保存する。
    const expectedContentRevision = freeBoard
      ? (row.content_revision ?? 0)
      : message.expectedContentRevision;
    const prior = ctx.sql
      .exec(
        "SELECT user_id, note_id, content_digest, expected_content_revision, expected_phase_revision, content_revision FROM note_content_receipts WHERE operation_id = ?1",
        message.operationId,
      )
      .toArray()[0] as
      | {
          user_id: string;
          note_id: string;
          content_digest: string;
          expected_content_revision: number;
          expected_phase_revision: number;
          content_revision: number;
        }
      | undefined;
    if (prior) {
      const rollbackRevision = Number(
        ctx.sql
          .exec("SELECT rollback_revision FROM room_state WHERE id=1")
          .one().rollback_revision,
      );
      if (prior.expected_phase_revision < rollbackRevision) {
        ctx.reply({
          type: "error",
          code: "content-conflict",
          message: "ステップを戻したため、この保存は取り消されています。",
        });
        return;
      }
      if (
        prior.user_id === ctx.userId &&
        prior.note_id === message.noteId &&
        prior.content_digest === digest &&
        (freeBoard ||
          prior.expected_content_revision === expectedContentRevision) &&
        prior.expected_phase_revision === message.expectedPhaseRevision
      ) {
        ctx.reply({
          type: "note:content-saved",
          operationId: message.operationId,
          noteId: message.noteId,
          contentRevision: prior.content_revision,
        });
      } else {
        ctx.reply({
          type: "error",
          code: "content-conflict",
          message: "同じ保存IDで別の本文を保存できません。",
        });
      }
      return;
    }
    if (
      getPhaseRevision(ctx.sql) !== message.expectedPhaseRevision ||
      (row.content_revision ?? 0) !== expectedContentRevision
    ) {
      ctx.reply({
        type: "error",
        code: "content-conflict",
        message: "付箋の本文が先に更新されました。",
      });
      return;
    }
    // 最初のステップ（1-1、アイデアから始めたルームは 3-1）の個人下書きは、タイマー状態に関係なく本文を確定できる。
    // それ以外の工程も時間切れ後は操作可だが、digest待機中の未開始・一時停止は拒否する。
    if (
      !["running", "ended"].includes(getTimerState(ctx.sql).status) &&
      !isTimerExemptPersonalNoteMutation(
        getPhase(ctx.sql),
        message,
        getStartPhase(ctx.sql),
      )
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "タイマーが動作していないため、ボードを操作できません。",
      });
      return;
    }
    const updatedAt = new Date().toISOString();
    const contentRevision = expectedContentRevision + 1;
    const keepsHistory =
      row.content !== message.content &&
      listAiSeatIds(ctx.sql).has(row.author_id);
    ctx.storage.transactionSync(() => {
      // AI が書いた文を人が直すときは、直す前の本文を残す（AI の結果は消さない）。
      if (keepsHistory)
        ctx.sql.exec(
          "INSERT INTO note_content_history (note_id, content, replaced_at) VALUES (?1, ?2, ?3)",
          row.id,
          row.content,
          Date.now(),
        );
      ctx.sql.exec(
        "UPDATE notes SET content = ?2, updated_at = ?3 WHERE id = ?1",
        message.noteId,
        message.content,
        updatedAt,
      );
      ctx.sql.exec(
        "INSERT INTO note_content_versions (note_id, content_revision) VALUES (?1, ?2) ON CONFLICT(note_id) DO UPDATE SET content_revision = excluded.content_revision WHERE note_content_versions.content_revision = ?3",
        message.noteId,
        contentRevision,
        expectedContentRevision,
      );
      if (Number(ctx.sql.exec("SELECT changes() AS count").one().count) !== 1)
        throw new Error("本文のrevisionが競合しました。");
      ctx.sql.exec(
        "INSERT INTO note_content_receipts (operation_id, user_id, note_id, content_digest, expected_content_revision, expected_phase_revision, content_revision, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        message.operationId,
        ctx.userId,
        message.noteId,
        digest,
        expectedContentRevision,
        message.expectedPhaseRevision,
        contentRevision,
        updatedAt,
      );
    });
    broadcastNoteUpdated(ctx.sql, ctx.broadcaster, {
      ...row,
      content: message.content,
      content_revision: contentRevision,
      updated_at: updatedAt,
    });
    ctx.reply({
      type: "note:content-saved",
      operationId: message.operationId,
      noteId: message.noteId,
      contentRevision,
    });
  },
  "note:content-status": (ctx, message) => {
    const receipt = ctx.sql
      .exec(
        "SELECT note_id, content_revision FROM note_content_receipts WHERE operation_id = ?1 AND user_id = ?2 AND expected_phase_revision >= (SELECT rollback_revision FROM room_state WHERE id=1)",
        message.operationId,
        ctx.userId,
      )
      .toArray()[0] as
      | { note_id: string; content_revision: number }
      | undefined;
    ctx.reply(
      receipt
        ? {
            type: "note:content-status-result",
            operationId: message.operationId,
            status: "accepted",
            noteId: receipt.note_id,
            contentRevision: receipt.content_revision,
          }
        : {
            type: "note:content-status-result",
            operationId: message.operationId,
            status: "unknown",
          },
    );
  },

  "note:update-font-size": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      !canEdit(row, ctx.userId) ||
      row.excluded ||
      isFrozenSharedNoteAtPersonalStep(ctx, row)
    ) {
      replyForbidden(ctx);
      return;
    }
    const updatedAt = new Date().toISOString();
    updateNoteFontSize(ctx.sql, message.noteId, message.fontSize, updatedAt);
    broadcastNoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      {
        ...row,
        font_size: message.fontSize,
        updated_at: updatedAt,
      },
      message.operationId,
    );
  },

  "note:move": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (row.visibility !== "shared" || !canEdit(row, ctx.userId)) {
      replyForbidden(ctx);
      return;
    }
    if (hasMoveLock(ctx.sql, message.noteId)) {
      replyForbidden(ctx);
      return;
    }
    const owner = ctx.broadcaster.findActiveDrag(message.noteId);
    if (owner) {
      replyForbidden(ctx);
      return;
    }
    const updatedAt = new Date().toISOString();
    const positionChanged = row.x !== message.x || row.y !== message.y;
    const stackOrder = moveNote(
      ctx.sql,
      message.noteId,
      message.x,
      message.y,
      updatedAt,
    );
    broadcastNoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      findNote(ctx.sql, message.noteId) ?? {
        ...row,
        x: message.x,
        y: message.y,
        stack_order: stackOrder,
        updated_at: updatedAt,
      },
    );
    if (positionChanged) {
      autoReorganizeAtGroupingStep(ctx);
    }
  },

  "note:bring-to-front": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      row.visibility !== "shared" ||
      row.excluded ||
      !canEdit(row, ctx.userId) ||
      ctx.broadcaster.findActiveDrag(message.noteId) ||
      hasMoveLock(ctx.sql, message.noteId)
    ) {
      replyForbidden(ctx);
      return;
    }
    const updatedAt = new Date().toISOString();
    const stackOrder = bringNoteToFront(ctx.sql, message.noteId, updatedAt);
    broadcastNoteUpdated(ctx.sql, ctx.broadcaster, {
      ...row,
      stack_order: stackOrder,
      updated_at: updatedAt,
    });
  },

  "note:drag:start": (ctx, message) => {
    const row = findNote(ctx.sql, message.noteId);
    const phase = getPhase(ctx.sql);
    const current = ctx.broadcaster.activeDragFor(ctx.ws);
    const competing = ctx.broadcaster.findActiveDrag(message.noteId);
    const isActiveRetry = Boolean(
      current?.noteId === message.noteId && current.dragId === message.dragId,
    );
    const isPrivateIdeaMapDrag = Boolean(
      row?.visibility === "private" &&
        isIdeaSharingStep(phase) &&
        row.phase === 3 &&
        row.author_id === ctx.userId,
    );
    const accepted = Boolean(
      row &&
        (row.visibility === "shared" || isPrivateIdeaMapDrag) &&
        row.phase === notePhaseOf(phase) &&
        canEdit(row, ctx.userId) &&
        (isActiveRetry ||
          (!current &&
            !hasUsedNoteDragId(ctx.sql, ctx.userId, message.dragId) &&
            !hasReachedNoteDragStartRateLimit(ctx.sql, ctx.userId))) &&
        !hasMoveLock(ctx.sql, message.noteId) &&
        (!competing ||
          (competing.socket === ctx.ws && competing.dragId === message.dragId)),
    );
    if (accepted) {
      recordUsedNoteDragId(ctx.sql, ctx.userId, message.dragId);
      ctx.sql.exec(
        "INSERT OR REPLACE INTO legacy_note_drag_leases(user_id,drag_id,lease_until) VALUES (?1,?2,?3)",
        ctx.userId,
        message.dragId,
        Date.now() + 15_000,
      );
      const attachment =
        (ctx.ws.deserializeAttachment() as SocketAttachment | null) ?? {
          userId: ctx.userId,
        };
      ctx.ws.serializeAttachment({
        ...attachment,
        activeDrag: {
          noteId: message.noteId,
          dragId: message.dragId,
          leaseUntil: Date.now() + 15_000,
        },
      } satisfies SocketAttachment);
    }
    ctx.reply({
      type: "note:drag:result",
      dragId: message.dragId,
      accepted,
    });
    if (accepted && isIdeaMapVisiblePhase(phase)) {
      broadcastIdeaMapState(ctx.sql, ctx.broadcaster);
    }
  },

  "note:drag:move": (ctx, message) => {
    const active = ctx.broadcaster.activeDragFor(ctx.ws);
    if (
      !active ||
      active.noteId !== message.noteId ||
      active.dragId !== message.dragId
    ) {
      return;
    }
    ctx.sql.exec(
      "UPDATE legacy_note_drag_leases SET lease_until=?3 WHERE user_id=?1 AND drag_id=?2",
      ctx.userId,
      message.dragId,
      Date.now() + 15_000,
    );
    ctx.ws.serializeAttachment({
      ...active.attachment,
      activeDrag: {
        noteId: active.noteId,
        dragId: active.dragId,
        leaseUntil: Date.now() + 15_000,
      },
    } satisfies SocketAttachment);
    const row = findNote(ctx.sql, message.noteId);
    const phase = getPhase(ctx.sql);
    if (
      row?.visibility === "private" &&
      isIdeaSharingStep(phase) &&
      row.phase === 3 &&
      row.author_id === ctx.userId
    ) {
      // private drag start は内容を共有せず lock だけを保持する。
      return;
    }
    if (row?.visibility !== "shared" || !canEdit(row, ctx.userId)) {
      ctx.broadcaster.retireActiveDrag(ctx.ws);
      if (isIdeaMapVisiblePhase(phase)) {
        broadcastIdeaMapState(ctx.sql, ctx.broadcaster);
      }
      return;
    }
    const updatedAt = new Date().toISOString();
    const stackOrder = moveNote(
      ctx.sql,
      message.noteId,
      message.x,
      message.y,
      updatedAt,
    );
    broadcastNoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      findNote(ctx.sql, message.noteId) ?? {
        ...row,
        x: message.x,
        y: message.y,
        stack_order: stackOrder,
        updated_at: updatedAt,
      },
    );
  },

  "note:drag:end": (ctx, message) => {
    const active = ctx.broadcaster.activeDragFor(ctx.ws);
    if (
      !active ||
      active.noteId !== message.noteId ||
      active.dragId !== message.dragId
    ) {
      return;
    }
    ctx.sql.exec(
      "DELETE FROM legacy_note_drag_leases WHERE user_id=?1 AND drag_id=?2",
      ctx.userId,
      message.dragId,
    );
    const row = findNote(ctx.sql, message.noteId);
    const phase = getPhase(ctx.sql);
    ctx.broadcaster.retireActiveDrag(ctx.ws);
    if (
      row?.visibility === "private" &&
      isIdeaSharingStep(phase) &&
      row.phase === 3 &&
      row.author_id === ctx.userId
    ) {
      broadcastIdeaMapState(ctx.sql, ctx.broadcaster);
      return;
    }
    if (row?.visibility !== "shared" || !canEdit(row, ctx.userId)) {
      if (isIdeaMapVisiblePhase(phase)) {
        broadcastIdeaMapState(ctx.sql, ctx.broadcaster);
      }
      return;
    }
    const updatedAt = new Date().toISOString();
    let stackOrder = row.stack_order;
    if (message.position) {
      stackOrder = moveNote(
        ctx.sql,
        message.noteId,
        message.position.x,
        message.position.y,
        updatedAt,
      );
    }
    const current =
      findNote(ctx.sql, message.noteId) ??
      (message.position
        ? {
            ...row,
            x: message.position.x,
            y: message.position.y,
            stack_order: stackOrder,
            updated_at: updatedAt,
          }
        : row);
    broadcastNoteUpdated(ctx.sql, ctx.broadcaster, current);
    if (isIdeaMapVisiblePhase(phase)) {
      broadcastIdeaMapState(ctx.sql, ctx.broadcaster);
    }
    autoReorganizeAtGroupingStep(ctx);
    ctx.onSharedDragEnd?.();
  },

  "note:exclude": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      row.visibility !== "shared" ||
      row.excluded ||
      getDecision(ctx.sql, row.phase)?.noteId === row.id
    ) {
      replyForbidden(ctx);
      return;
    }
    const updatedAt = new Date().toISOString();
    setNoteExcluded(ctx.sql, row.id, true, updatedAt, message.operationId);
    if (ctx.broadcaster.retireAdoptionFocusForNote(row.id)) {
      ctx.broadcaster.broadcastToAll({
        type: "adoption-focus:updated",
        noteId: null,
      });
    }
    broadcastNoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      {
        ...row,
        excluded: true,
        updated_at: updatedAt,
      },
      message.operationId,
    );
  },

  "note:restore": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      row.visibility !== "shared" ||
      !row.excluded ||
      (message.expectedExclusionOperationId !== undefined &&
        toProtocolNote(ctx.sql, row, ctx.userId).exclusionOperationId !==
          message.expectedExclusionOperationId)
    ) {
      replyForbidden(ctx);
      return;
    }
    const updatedAt = new Date().toISOString();
    setNoteExcluded(ctx.sql, row.id, false, updatedAt);
    broadcastNoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      {
        ...row,
        excluded: false,
        updated_at: updatedAt,
      },
      message.operationId,
    );
  },

  "note:bulk-exclude": (ctx, message) => {
    const phase = getPhase(ctx.sql);
    if (phase.kind !== "step") {
      replyForbidden(ctx);
      return;
    }
    const operationId = message.operationId ?? crypto.randomUUID();
    const updatedAt = new Date().toISOString();
    let targets: NoteRow[] = [];
    ctx.storage.transactionSync(() => {
      targets = listBulkExclusionCandidates(ctx.sql, phase.phase);
      excludeNotesForBulkOperation(
        ctx.sql,
        targets.map(({ id }) => id),
        operationId,
        updatedAt,
      );
    });
    if (
      targets.some(({ id }) => ctx.broadcaster.retireAdoptionFocusForNote(id))
    ) {
      ctx.broadcaster.broadcastToAll({
        type: "adoption-focus:updated",
        noteId: null,
      });
    }
    for (const row of targets) {
      broadcastNoteUpdated(ctx.sql, ctx.broadcaster, {
        ...row,
        excluded: true,
        updated_at: updatedAt,
      });
    }
    ctx.reply({
      type: "note:bulk-excluded",
      operationId,
      count: targets.length,
      source: "manual",
    });
  },

  "note:bulk-restore": (ctx, message) => {
    const phase = getPhase(ctx.sql);
    if (phase.kind !== "step") {
      replyForbidden(ctx);
      return;
    }
    const updatedAt = new Date().toISOString();
    let targets: NoteRow[] = [];
    ctx.storage.transactionSync(() => {
      targets = listBulkRestoreTargets(
        ctx.sql,
        phase.phase,
        message.operationId,
      );
      restoreNotesForBulkOperation(
        ctx.sql,
        targets.map(({ id }) => id),
        updatedAt,
      );
    });
    for (const row of targets) {
      broadcastNoteUpdated(ctx.sql, ctx.broadcaster, {
        ...row,
        excluded: false,
        updated_at: updatedAt,
      });
    }
    ctx.reply({
      type: "note:bulk-restored",
      operationId: message.operationId,
      count: targets.length,
    });
  },

  "note:delete": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      row.author_id !== ctx.userId ||
      row.excluded ||
      isFrozenSharedNoteAtPersonalStep(ctx, row) ||
      isDecidedFreeBoardNote(ctx, row.id)
    ) {
      replyForbidden(ctx);
      return;
    }
    if (ctx.broadcaster.findActiveDrag(message.noteId)) {
      replyForbidden(ctx);
      return;
    }
    // フリーボードでは、消した本人が元に戻せるよう、グループから抜く前の状態を控える。
    saveDeletedNote(ctx, message.noteId);
    if (!isGroupingStep(getPhase(ctx.sql)))
      removeNoteGroups(ctx, message.noteId, getPhase(ctx.sql));
    deleteNote(ctx.sql, message.noteId);
    deleteNoteVotes(ctx.sql, message.noteId);
    ctx.broadcaster.broadcast(
      { type: "note:deleted", noteId: message.noteId },
      toProtocolNote(ctx.sql, row, ctx.userId),
    );

    // 付箋が削除されたので自動再編成を実行
    autoReorganizeAtGroupingStep(ctx);
  },

  "note:vote": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      row.visibility !== "shared" ||
      !isVisibleTo(row, ctx.userId) ||
      row.excluded
    ) {
      replyForbidden(ctx);
      return;
    }
    const phase = getPhase(ctx.sql);
    if (phase.kind !== "step") {
      replyForbidden(ctx);
      return;
    }
    const wasComplete = hasCompletedVoting(ctx.sql, ctx.userId, phase.phase);

    const ownCount = countUserNoteVotes(
      ctx.sql,
      message.noteId,
      ctx.userId,
      message.kind,
    );
    // 主観投票は同じ付箋への再投票でトグル解除になる。
    if (message.kind === "subjective" && ownCount > 0) {
      removeUserNoteVotes(ctx.sql, message.noteId, ctx.userId, message.kind);
    } else {
      if (hasReachedVoteLimit(ctx.sql, ctx.userId, message.kind, phase.phase)) {
        ctx.reply({
          type: "error",
          code: "forbidden",
          message: "投票上限を超えています。",
        });
        return;
      }
      addUserNoteVote(ctx.sql, message.noteId, ctx.userId, message.kind);
    }

    const updatedAt = new Date().toISOString();
    touchNote(ctx.sql, message.noteId, updatedAt);
    broadcastVoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      { ...row, updated_at: updatedAt },
      ctx.userId,
      message.operationId,
    );
    broadcastVotingStatusIfChanged(ctx, wasComplete);
  },

  "note:vote-reset": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      row.visibility !== "shared" ||
      !isVisibleTo(row, ctx.userId) ||
      row.excluded
    ) {
      replyForbidden(ctx);
      return;
    }

    const phase = getPhase(ctx.sql);
    const wasComplete =
      phase.kind === "step" &&
      hasCompletedVoting(ctx.sql, ctx.userId, phase.phase);

    removeUserNoteVotes(ctx.sql, message.noteId, ctx.userId, message.kind);

    const updatedAt = new Date().toISOString();
    touchNote(ctx.sql, message.noteId, updatedAt);
    broadcastVoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      { ...row, updated_at: updatedAt },
      ctx.userId,
      message.operationId,
    );
    broadcastVotingStatusIfChanged(ctx, wasComplete);
  },

  "note:vote-remove": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      row.visibility !== "shared" ||
      !isVisibleTo(row, ctx.userId) ||
      row.excluded
    ) {
      replyForbidden(ctx);
      return;
    }

    const phase = getPhase(ctx.sql);
    const wasComplete =
      phase.kind === "step" &&
      hasCompletedVoting(ctx.sql, ctx.userId, phase.phase);

    if (
      !removeOneUserNoteVote(ctx.sql, message.noteId, ctx.userId, message.kind)
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "取り消せる投票がありません。",
      });
      return;
    }

    const updatedAt = new Date().toISOString();
    touchNote(ctx.sql, message.noteId, updatedAt);
    broadcastVoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      { ...row, updated_at: updatedAt },
      ctx.userId,
      message.operationId,
    );
    broadcastVotingStatusIfChanged(ctx, wasComplete);
  },

  "note:vote-sticker:add": (ctx, message) => {
    const row = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!row) return;
    if (
      row.visibility !== "shared" ||
      !isVisibleTo(row, ctx.userId) ||
      row.excluded
    ) {
      replyForbidden(ctx);
      return;
    }
    // フリーボードでは板の上でいつでも貼れる。付箋はアイデアのフェーズ（3）の上限で数える。
    const votePhase = notePhaseOf(getPhase(ctx.sql));
    if (votePhase === null) {
      replyForbidden(ctx);
      return;
    }
    const wasComplete = hasCompletedVoting(ctx.sql, ctx.userId, votePhase);
    const existing = findVoteSticker(ctx.sql, message.stickerId);
    if (existing) {
      const isSameSticker =
        existing.note_id === message.noteId &&
        existing.user_id === ctx.userId &&
        existing.kind === message.kind &&
        existing.x === message.x &&
        existing.y === message.y;
      if (isSameSticker) {
        broadcastVoteUpdated(
          ctx.sql,
          ctx.broadcaster,
          row,
          ctx.userId,
          message.operationId,
        );
        return;
      }
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "同じシールは重ねて貼れません。",
      });
      return;
    }
    if (hasReachedVoteLimit(ctx.sql, ctx.userId, message.kind, votePhase)) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "投票上限を超えています。",
      });
      return;
    }
    if (
      !addVoteSticker(
        ctx.sql,
        {
          id: message.stickerId,
          kind: message.kind,
          x: message.x,
          y: message.y,
        },
        message.noteId,
        ctx.userId,
      )
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "同じシールは重ねて貼れません。",
      });
      return;
    }

    const updatedAt = new Date().toISOString();
    touchNote(ctx.sql, message.noteId, updatedAt);
    broadcastVoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      { ...row, updated_at: updatedAt },
      ctx.userId,
      message.operationId,
    );
    broadcastVotingStatusIfChanged(ctx, wasComplete);
  },

  "note:vote-sticker:move": (ctx, message) => {
    const sticker = findVoteSticker(ctx.sql, message.stickerId);
    if (!sticker || sticker.user_id !== ctx.userId) {
      replyForbidden(ctx);
      return;
    }
    const source = requireNoteInCurrentPhase(ctx, sticker.note_id);
    if (!source) return;
    const target = requireNoteInCurrentPhase(ctx, message.noteId);
    if (!target) return;
    if (
      target.visibility !== "shared" ||
      source.visibility !== "shared" ||
      !isVisibleTo(target, ctx.userId) ||
      target.excluded ||
      source.excluded
    ) {
      replyForbidden(ctx);
      return;
    }

    const updatedAt = new Date().toISOString();
    ctx.storage.transactionSync(() => {
      moveVoteSticker(
        ctx.sql,
        message.stickerId,
        message.noteId,
        message.x,
        message.y,
      );
      touchNote(ctx.sql, source.id, updatedAt);
      if (target.id !== source.id) touchNote(ctx.sql, target.id, updatedAt);
    });
    if (source.id !== target.id) {
      broadcastVoteUpdated(
        ctx.sql,
        ctx.broadcaster,
        { ...source, updated_at: updatedAt },
        ctx.userId,
      );
    }
    broadcastVoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      { ...target, updated_at: updatedAt },
      ctx.userId,
      message.operationId,
    );
  },

  "note:vote-sticker:remove": (ctx, message) => {
    const sticker = findVoteSticker(ctx.sql, message.stickerId);
    if (!sticker || sticker.user_id !== ctx.userId) {
      replyForbidden(ctx);
      return;
    }
    const row = requireNoteInCurrentPhase(ctx, sticker.note_id);
    if (
      row?.visibility !== "shared" ||
      !isVisibleTo(row, ctx.userId) ||
      row.excluded
    ) {
      if (row) replyForbidden(ctx);
      return;
    }

    const phase = getPhase(ctx.sql);
    const wasComplete =
      phase.kind === "step" &&
      hasCompletedVoting(ctx.sql, ctx.userId, phase.phase);

    removeVoteSticker(ctx.sql, message.stickerId);
    const updatedAt = new Date().toISOString();
    touchNote(ctx.sql, row.id, updatedAt);
    broadcastVoteUpdated(
      ctx.sql,
      ctx.broadcaster,
      { ...row, updated_at: updatedAt },
      ctx.userId,
      message.operationId,
    );
    broadcastVotingStatusIfChanged(ctx, wasComplete);
  },
};

// フリーボードは決めた後も板を自由に使えるが、決めた付箋の本文だけは変えない・消さない。
// 成果は決めたときの本文で組み立てるので、変えたいときは決定を取り消してから直す。
function isDecidedFreeBoardNote(ctx: HandlerCtx, noteId: string): boolean {
  return (
    getPhase(ctx.sql).kind === "free" &&
    getDecision(ctx.sql, 3)?.noteId === noteId
  );
}
