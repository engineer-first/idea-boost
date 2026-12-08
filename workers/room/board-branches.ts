// フリーボードの枝。選んだ付箋（親）から枝を伸ばして子の付箋を書く・付箋どうしをつなぐ・外す。
// 枝は在籍者全員に見える共有付箋どうしだけを結び、在籍者全員に届ける。誰が引いたかは画面に出さない。
// 枝は線を描くだけで、付箋の位置は縛らない。枝を切ったフリーボードでは受けない。

import {
  CANVAS_COORDINATE_LIMIT,
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_WIDTH,
} from "../../contracts/board";
import {
  BOARD_BRANCH_GAP_X,
  type BoardBranch,
  wouldCreateCycle,
} from "../../contracts/board-branch";
import { isBoardFeatureOn } from "../../contracts/board-features";
import {
  FREE_BOARD_GAP,
  FREE_BOARD_NOTE_LIMIT,
} from "../../contracts/free-board-placement";
import { notePhaseOf } from "../../contracts/phase";
import type { ServerMessage } from "../../contracts/room-protocol";
import { getBoardFeatures } from "./board-features-store";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { getMemberColor, isMember } from "./members";
import {
  broadcastNoteInserted,
  findNote,
  insertNote,
  isVisibleTo,
  type NoteRow,
  nextStackOrder,
} from "./notes";
import { getPhase } from "./phase";

export function listBoardBranches(sql: SqlStorage): BoardBranch[] {
  return sql
    .exec<{ parent_note_id: string; child_note_id: string }>(
      "SELECT parent_note_id, child_note_id FROM board_branches ORDER BY created_at, rowid",
    )
    .toArray()
    .map((row) => ({
      parentId: String(row.parent_note_id),
      childId: String(row.child_note_id),
    }));
}

/** 枝を使えるときの、今のフェーズの付箋の段。使えなければ null。 */
function branchPhase(ctx: HandlerCtx): number | null {
  const phase = getPhase(ctx.sql);
  const notePhase = notePhaseOf(phase);
  if (
    ctx.authorizeMutation?.() === false ||
    !isMember(ctx.sql, ctx.userId) ||
    phase.kind !== "free" ||
    notePhase === null ||
    !isBoardFeatureOn(getBoardFeatures(ctx.sql), "branch")
  )
    return null;
  return notePhase;
}

/** 枝で結べる付箋（今のフェーズの、在籍者全員に見える共有付箋）。 */
function branchableNote(
  ctx: HandlerCtx,
  noteId: string,
  notePhase: number,
): NoteRow | null {
  const row = findNote(ctx.sql, noteId);
  if (
    !row ||
    row.phase !== notePhase ||
    row.visibility !== "shared" ||
    !isVisibleTo(row, ctx.userId)
  )
    return null;
  return row;
}

function broadcastToMembers(
  ctx: HandlerCtx,
  message: Extract<ServerMessage, { type: "branch:added" | "branch:deleted" }>,
): void {
  ctx.broadcaster.broadcastGroup(message, (viewerId) =>
    isMember(ctx.sql, viewerId),
  );
}

function saveBranch(ctx: HandlerCtx, branch: BoardBranch): void {
  ctx.sql.exec(
    "INSERT INTO board_branches(child_note_id, parent_note_id, author_id, created_at) VALUES(?1, ?2, ?3, ?4) ON CONFLICT(child_note_id) DO UPDATE SET parent_note_id = excluded.parent_note_id, author_id = excluded.author_id, created_at = excluded.created_at",
    branch.childId,
    branch.parentId,
    ctx.userId,
    Date.now(),
  );
  broadcastToMembers(ctx, { type: "branch:added", branch });
}

/** 親の右に、今ある子の下へ続けて置く。子が無ければ親と同じ高さ。 */
function placeChild(
  ctx: HandlerCtx,
  parent: NoteRow,
): { x: number; y: number } {
  const children = ctx.sql
    .exec<{ y: number; content: string; font_size: number }>(
      `SELECT n.y, n.content, COALESCE(a.font_size, ?2) AS font_size
         FROM board_branches b
         JOIN notes n ON n.id = b.child_note_id
         LEFT JOIN note_appearances a ON a.note_id = n.id
        WHERE b.parent_note_id = ?1`,
      parent.id,
      NOTE_DEFAULT_FONT_SIZE,
    )
    .toArray();
  const y =
    children.length === 0
      ? parent.y
      : Math.max(
          ...children.map(
            (child) =>
              Number(child.y) +
              getNoteHeight(String(child.content), Number(child.font_size)),
          ),
        ) + FREE_BOARD_GAP;
  const clamp = (value: number) =>
    Math.min(
      CANVAS_COORDINATE_LIMIT,
      Math.max(-CANVAS_COORDINATE_LIMIT, value),
    );
  return {
    x: clamp(parent.x + NOTE_WIDTH + BOARD_BRANCH_GAP_X),
    y: clamp(y),
  };
}

export const boardBranchHandlers: MessageHandlers<
  "branch:grow" | "branch:connect" | "branch:disconnect"
> = {
  "branch:grow": (ctx, message) => {
    const notePhase = branchPhase(ctx);
    const parent =
      notePhase === null
        ? null
        : branchableNote(ctx, message.parentId, notePhase);
    if (notePhase === null || !parent) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "この付箋から枝を伸ばせません。",
        operationId: message.operationId,
      });
      return;
    }
    const count = Number(
      ctx.sql
        .exec<{ n: number }>(
          "SELECT COUNT(*) AS n FROM notes WHERE phase = ?1 AND visibility = 'shared'",
          notePhase,
        )
        .one().n,
    );
    if (count >= FREE_BOARD_NOTE_LIMIT) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: `フリーボードに出せる付箋は ${FREE_BOARD_NOTE_LIMIT} 枚までです。`,
        operationId: message.operationId,
      });
      return;
    }
    const now = new Date().toISOString();
    const position = placeChild(ctx, parent);
    const note: NoteRow = {
      id: crypto.randomUUID(),
      author_id: ctx.userId,
      content: message.content,
      visibility: "shared",
      color: getMemberColor(ctx.sql, ctx.userId) ?? "yellow",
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
    saveBranch(ctx, { parentId: parent.id, childId: note.id });
  },
  "branch:connect": (ctx, message) => {
    const notePhase = branchPhase(ctx);
    if (
      notePhase === null ||
      !branchableNote(ctx, message.parentId, notePhase) ||
      !branchableNote(ctx, message.childId, notePhase) ||
      wouldCreateCycle(
        listBoardBranches(ctx.sql),
        message.parentId,
        message.childId,
      )
    ) {
      replyForbidden(ctx);
      return;
    }
    saveBranch(ctx, { parentId: message.parentId, childId: message.childId });
  },
  "branch:disconnect": (ctx, message) => {
    if (branchPhase(ctx) === null) {
      replyForbidden(ctx);
      return;
    }
    // もう外れている枝（二人が同時に外した）は、何もしない。
    const deleted =
      ctx.sql
        .exec(
          "DELETE FROM board_branches WHERE child_note_id = ? RETURNING child_note_id",
          message.childId,
        )
        .toArray().length > 0;
    if (!deleted) return;
    broadcastToMembers(ctx, {
      type: "branch:deleted",
      childId: message.childId,
    });
  },
};
