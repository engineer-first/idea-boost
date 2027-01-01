// フリーボードの枝。選んだ付箋（親）から枝を伸ばして子の付箋を書く・付箋どうしをつなぐ・外す。
// 枝は在籍者全員に見える共有付箋どうしだけを結び、在籍者全員に届ける。誰が引いたかは画面に出さない。
// 枝は線を描くだけで、付箋の位置は縛らない。

import { NOTE_DEFAULT_FONT_SIZE } from "../../contracts/board";
import {
  type BoardBranch,
  type BoardBranchSide,
  placeBranchChild,
  wouldCreateCycle,
} from "../../contracts/board-branch";
import { FREE_BOARD_NOTE_LIMIT } from "../../contracts/free-board-placement";
import { notePhaseOf } from "../../contracts/phase";
import type { ServerMessage } from "../../contracts/room-protocol";
import { visibleTo } from "../visibility";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { getMemberColor, isMember } from "./members";
import { listFreeBoardFootprints } from "./note-handlers";
import {
  broadcastNoteInserted,
  findNote,
  insertNote,
  isVisibleTo,
  type NoteRow,
  nextStackOrder,
} from "./notes";
import { getPhase } from "./phase-store";

function allBoardBranches(sql: SqlStorage): BoardBranch[] {
  return sql
    .exec<{ parent_note_id: string; child_note_id: string }>(
      "SELECT parent_note_id, child_note_id FROM board_branches",
    )
    .toArray()
    .map((row) => ({
      parentId: String(row.parent_note_id),
      childId: String(row.child_note_id),
    }));
}

/** 見る人が親と子の両方の付箋を見られる枝だけを返す（見えない付箋の id を渡さない）。 */
export function listBoardBranches(
  sql: SqlStorage,
  viewerId: string,
): BoardBranch[] {
  return visibleBranchRows(sql, viewerId).map((row) => ({
    parentId: String(row.parent_note_id),
    childId: String(row.child_note_id),
  }));
}

/** 見る人に見える枝のうち、根の左へ伸ばした枝の子（枝の並びの順）。 */
export function listLeftBranches(sql: SqlStorage, viewerId: string): string[] {
  return visibleBranchRows(sql, viewerId)
    .filter((row) => row.side === "left")
    .map((row) => String(row.child_note_id));
}

function visibleBranchRows(sql: SqlStorage, viewerId: string) {
  return sql
    .exec<{
      parent_note_id: string;
      child_note_id: string;
      side: string | null;
      parent_visibility: NoteRow["visibility"];
      parent_author: string;
      child_visibility: NoteRow["visibility"];
      child_author: string;
    }>(
      `SELECT b.parent_note_id, b.child_note_id, b.side,
              p.visibility AS parent_visibility, p.author_id AS parent_author,
              c.visibility AS child_visibility, c.author_id AS child_author
         FROM board_branches b
         JOIN notes p ON p.id = b.parent_note_id
         JOIN notes c ON c.id = b.child_note_id
        ORDER BY COALESCE(b.sort_order, b.created_at), b.rowid`,
    )
    .toArray()
    .filter(
      (row) =>
        visibleTo(
          { viewerId },
          {
            visibility: row.parent_visibility,
            authorId: String(row.parent_author),
          },
        ) &&
        visibleTo(
          { viewerId },
          {
            visibility: row.child_visibility,
            authorId: String(row.child_author),
          },
        ),
    );
}

/** 枝の付箋を見られる在籍者にだけ届ける。 */
function broadcastToViewers(
  ctx: HandlerCtx,
  message: Extract<
    ServerMessage,
    {
      type:
        | "branch:added"
        | "branch:reordered"
        | "branch:deleted"
        | "branch:sided";
    }
  >,
  notes: readonly NoteRow[],
): void {
  ctx.broadcaster.broadcastGroup(
    message,
    (viewerId) =>
      isMember(ctx.sql, viewerId) &&
      notes.every((note) => isVisibleTo(note, viewerId)),
  );
}

/** 枝を使えるときの、今のフェーズの付箋の段。使えなければ null。 */
function branchPhase(ctx: HandlerCtx): number | null {
  const phase = getPhase(ctx.sql);
  const notePhase = notePhaseOf(phase);
  if (
    ctx.authorizeMutation?.() === false ||
    !isMember(ctx.sql, ctx.userId) ||
    phase.kind !== "free" ||
    notePhase === null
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

/** 親の子のうち、今のフェーズの共有付箋だけを兄弟の順で返す（見えない付箋は並べ替えの目印にしない）。 */
function sharedChildrenOf(
  ctx: HandlerCtx,
  parentId: string,
  notePhase: number,
): string[] {
  return ctx.sql
    .exec<{ child_note_id: string }>(
      `SELECT b.child_note_id FROM board_branches b
         JOIN notes n ON n.id = b.child_note_id
        WHERE b.parent_note_id = ?1 AND n.visibility = 'shared' AND n.phase = ?2
        ORDER BY COALESCE(b.sort_order, b.created_at), b.rowid`,
      parentId,
      notePhase,
    )
    .toArray()
    .map((row) => String(row.child_note_id));
}

/**
 * 枝を保存して届ける。`before` を渡すと、親の子のうちその子の前へ入れる（null・兄弟でない id は最後）。
 * 渡さなければ、新しくつないだ枝を最後に足す（同じ親へのつなぎ直しは何もしない）。
 * `side` は根の左右のどちらへ伸ばすか。渡さなければ、同じ親のままなら今の向き、別の親へなら右。
 */
function saveBranch(
  ctx: HandlerCtx,
  parent: NoteRow,
  child: NoteRow,
  notePhase: number,
  before?: string | null,
  side?: BoardBranchSide,
): void {
  const current = ctx.sql
    .exec<{ parent_note_id: string; side: string | null }>(
      "SELECT parent_note_id, side FROM board_branches WHERE child_note_id = ?",
      child.id,
    )
    .toArray()[0];
  const sameParent =
    current !== undefined && String(current.parent_note_id) === parent.id;
  const currentSide: BoardBranchSide =
    current?.side === "left" ? "left" : "right";
  const nextSide: BoardBranchSide =
    side ?? (sameParent ? currentSide : "right");
  const sideChanged = nextSide !== currentSide;
  if (sameParent && before === undefined && !sideChanged) return;
  let order: string[] | null = null;
  let placedBefore: string | null | undefined;
  if (before !== undefined) {
    const children = sharedChildrenOf(ctx, parent.id, notePhase);
    const siblings = children.filter((id) => id !== child.id);
    const index = before === null ? -1 : siblings.indexOf(before);
    placedBefore = index < 0 ? null : before;
    order =
      index < 0
        ? [...siblings, child.id]
        : [...siblings.slice(0, index), child.id, ...siblings.slice(index)];
    // 同じ親のまま並びが変わらないなら、並びは保存も送信もしない。
    if (sameParent && order.join() === children.join()) {
      if (!sideChanged) return;
      order = null;
      placedBefore = undefined;
    }
  }
  const storedSide = nextSide === "left" ? "left" : null;
  if (sameParent && order === null)
    ctx.sql.exec(
      "UPDATE board_branches SET side = ?1 WHERE child_note_id = ?2",
      storedSide,
      child.id,
    );
  else
    ctx.sql.exec(
      "INSERT INTO board_branches(child_note_id, parent_note_id, created_at, side) VALUES(?1, ?2, ?3, ?4) ON CONFLICT(child_note_id) DO UPDATE SET parent_note_id = excluded.parent_note_id, created_at = excluded.created_at, sort_order = NULL, side = excluded.side",
      child.id,
      parent.id,
      Date.now(),
      storedSide,
    );
  // 兄弟を新しい順で振り直す（同じ時刻につないだ枝も順がはっきりする）。
  order?.forEach((id, sortOrder) => {
    ctx.sql.exec(
      "UPDATE board_branches SET sort_order = ?1 WHERE child_note_id = ?2",
      sortOrder,
      id,
    );
  });
  // 向きは枝より先に届け、左へ伸ばした枝を右に一度出さない。
  if (sideChanged)
    broadcastToViewers(
      ctx,
      { type: "branch:sided", childId: child.id, side: nextSide },
      [parent, child],
    );
  // 枝は前からの形で足し（古いタブも読める）、順は別の知らせで届ける。
  if (!sameParent)
    broadcastToViewers(
      ctx,
      {
        type: "branch:added",
        branch: { parentId: parent.id, childId: child.id },
      },
      [parent, child],
    );
  if (placedBefore !== undefined)
    broadcastToViewers(
      ctx,
      {
        type: "branch:reordered",
        childId: child.id,
        beforeChildId: placedBefore,
      },
      [parent, child],
    );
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
    const position = placeBranchChild(
      parent,
      listFreeBoardFootprints(ctx.sql, notePhase),
      message.side,
    );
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
    saveBranch(ctx, parent, note, notePhase, undefined, message.side);
  },
  "branch:connect": (ctx, message) => {
    const notePhase = branchPhase(ctx);
    const parent =
      notePhase === null
        ? null
        : branchableNote(ctx, message.parentId, notePhase);
    const child =
      notePhase === null
        ? null
        : branchableNote(ctx, message.childId, notePhase);
    if (
      notePhase === null ||
      !parent ||
      !child ||
      // 輪の判定は、見える・見えないに関わらずすべての枝で行う。
      wouldCreateCycle(allBoardBranches(ctx.sql), parent.id, child.id)
    ) {
      // 二人がほぼ同時に操作して付箋が消えた・輪になったときなど。権限の話ではない。
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "この 2 枚は枝でつなげませんでした。",
      });
      return;
    }
    saveBranch(
      ctx,
      parent,
      child,
      notePhase,
      message.beforeChildId,
      message.side,
    );
  },
  "branch:disconnect": (ctx, message) => {
    const notePhase = branchPhase(ctx);
    const child =
      notePhase === null
        ? null
        : branchableNote(ctx, message.childId, notePhase);
    if (!child) {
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
    broadcastToViewers(ctx, { type: "branch:deleted", childId: child.id }, [
      child,
    ]);
  },
};
