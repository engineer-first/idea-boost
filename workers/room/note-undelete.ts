// フリーボードで消した付箋を、消した本人が元に戻す。
// 消すときに、付箋の行・表示設定・枝・票・コメント・グループの所属を控え（deleted_notes）に残し、
// 戻すときに今の板と食い違わない分だけを戻して、全員の板へ配信する。
// - 枝：相手の付箋が残っていて、つなぎ直しても輪にならず、子に別の親が無いときだけ戻す。
// - 票：貼った人が今も上限に届いていない分だけ戻す（消した後に別の付箋へ貼り直していることがある）。
// - グループ：まだあれば入れ直す。消したことで解けていたら、残りの付箋がどのグループにも
//   入っていないときだけ、同じ id と名前で作り直す。
import { wouldCreateCycle } from "../../contracts/board-branch";
import { FREE_BOARD_NOTE_LIMIT } from "../../contracts/free-board-placement";
import { NOTE_UNDELETE_WINDOW_MS } from "../../contracts/note-undelete";
import { notePhaseOf } from "../../contracts/phase";
import type { DotVoteKind, ProtocolGroup } from "../../contracts/room-protocol";
import {
  canViewBoardGroup,
  getGroupRevision,
  isFreeBoardGroupingFrozen,
  listGroups,
} from "./groups";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { listFreeBoardFootprints } from "./note-handlers";
import { broadcastNoteInserted, findNote, isVisibleTo } from "./notes";
import { getPhase } from "./phase-store";
import { hasReachedVoteLimit } from "./votes";

type Row = Record<string, SqlStorageValue>;
type Payload = {
  note: Row;
  appearance: Row | null;
  // side は根の左へ伸ばした枝だけ。前の控えには無い（右）。
  branches: { parentId: string; childId: string; side?: "left" }[];
  stickers: Row[];
  // 付箋のコメント（ADR 0070）。前の控えには無い。
  comments?: Row[];
  group: Pick<ProtocolGroup, "id" | "name" | "noteIds" | "createdAt"> | null;
};

// 控えに残すのは自分の SELECT * で読んだ列だけ。戻すときも列名をこの形に限って組み立てる。
const COLUMN = /^[a-z_]+$/;
function insertRow(sql: SqlStorage, table: string, row: Row): void {
  const columns = Object.keys(row);
  // 控えが壊れていたら、取引ごと取り消す（付箋の無いシールや、戻せない控えを残さない）。
  if (!columns.every((column) => COLUMN.test(column)))
    throw new Error(`消した付箋の控えの列名が不正です: ${table}`);
  sql.exec(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map((_, i) => `?${i + 1}`).join(", ")})`,
    ...columns.map((column) => row[column]),
  );
}

/**
 * フリーボードで付箋を消す前に呼ぶ。グループから抜く前・行を消す前の状態を控える。
 * 古い控えはここで片づける。
 */
export function saveDeletedNote(ctx: HandlerCtx, noteId: string): void {
  if (getPhase(ctx.sql).kind !== "free") return;
  const now = Date.now();
  pruneDeletedNotes(ctx.sql, now);
  const note = ctx.sql
    .exec<Row>("SELECT * FROM notes WHERE id = ?1", noteId)
    .toArray()[0];
  // 控えるのは全員の板に出ていた付箋だけ。本人だけのメモは、消したらそのまま消す。
  if (!note || note.visibility !== "shared") return;
  const appearance =
    ctx.sql
      .exec<Row>("SELECT * FROM note_appearances WHERE note_id = ?1", noteId)
      .toArray()[0] ?? null;
  const branches = ctx.sql
    .exec<{
      parent_note_id: string;
      child_note_id: string;
      side: string | null;
    }>(
      `SELECT parent_note_id, child_note_id, side FROM board_branches
        WHERE child_note_id = ?1 OR parent_note_id = ?1
        ORDER BY created_at, rowid`,
      noteId,
    )
    .toArray()
    .map((row) => ({
      parentId: String(row.parent_note_id),
      childId: String(row.child_note_id),
      ...(row.side === "left" ? { side: "left" as const } : {}),
    }));
  const stickers = ctx.sql
    .exec<Row>(
      "SELECT * FROM note_vote_stickers WHERE note_id = ?1 ORDER BY created_at, id",
      noteId,
    )
    .toArray();
  const comments = ctx.sql
    .exec<Row>(
      "SELECT * FROM note_comments WHERE note_id = ?1 ORDER BY created_at, rowid",
      noteId,
    )
    .toArray();
  const group =
    listGroups(ctx.sql).find((candidate) =>
      candidate.noteIds.includes(noteId),
    ) ?? null;
  const payload: Payload = {
    note,
    appearance,
    branches,
    stickers,
    comments,
    group: group
      ? {
          id: group.id,
          name: group.name,
          noteIds: group.noteIds,
          createdAt: group.createdAt,
        }
      : null,
  };
  ctx.sql.exec(
    `INSERT INTO deleted_notes (note_id, deleted_by, deleted_at, payload)
     VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(note_id) DO UPDATE SET deleted_by = ?2, deleted_at = ?3, payload = ?4`,
    noteId,
    ctx.userId,
    now,
    JSON.stringify(payload),
  );
}

/** 戻せる間を過ぎた控えを片づける。消すときと戻すときに呼ぶ。 */
function pruneDeletedNotes(sql: SqlStorage, now: number): void {
  sql.exec(
    "DELETE FROM deleted_notes WHERE deleted_at < ?1",
    now - NOTE_UNDELETE_WINDOW_MS,
  );
}

function allBranches(sql: SqlStorage) {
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

function restoreBranches(
  ctx: HandlerCtx,
  payload: Payload,
  notePhase: number,
): { parentId: string; childId: string; side?: "left" }[] {
  const restored: { parentId: string; childId: string; side?: "left" }[] = [];
  for (const branch of payload.branches) {
    const other =
      branch.parentId === payload.note.id ? branch.childId : branch.parentId;
    const row = findNote(ctx.sql, other);
    if (!row || row.phase !== notePhase || row.visibility !== "shared")
      continue;
    const current = allBranches(ctx.sql);
    if (
      current.some((existing) => existing.childId === branch.childId) ||
      wouldCreateCycle(current, branch.parentId, branch.childId)
    )
      continue;
    ctx.sql.exec(
      "INSERT INTO board_branches(child_note_id, parent_note_id, created_at, side) VALUES(?1, ?2, ?3, ?4)",
      branch.childId,
      branch.parentId,
      Date.now(),
      branch.side === "left" ? "left" : null,
    );
    restored.push(branch);
  }
  return restored;
}

function restoreStickers(
  ctx: HandlerCtx,
  payload: Payload,
  notePhase: number,
): void {
  for (const sticker of payload.stickers) {
    const userId = String(sticker.user_id);
    const kind = String(sticker.kind) as DotVoteKind;
    if (
      !isMember(ctx.sql, userId) ||
      hasReachedVoteLimit(ctx.sql, userId, kind, notePhase)
    )
      continue;
    // 同じ id のシールがあれば戻さない（ほかの人のシールを消したり重ねたりしない）。
    const exists = ctx.sql
      .exec("SELECT 1 FROM note_vote_stickers WHERE id = ?1", sticker.id)
      .toArray().length;
    if (exists) continue;
    insertRow(ctx.sql, "note_vote_stickers", sticker);
  }
}

// コメントは書いた人が今いなくても戻す（誰が書いたかは出さないので、付箋の中身として残す）。
// 消している間に同じ id を別のコメントに使われていたら、新しい id で戻す
// （id は書く側が決めるので、先に使えばほかの人のコメントだけを落とせてしまう）。
function restoreComments(ctx: HandlerCtx, payload: Payload): void {
  for (const comment of payload.comments ?? []) {
    const exists = ctx.sql
      .exec("SELECT 1 FROM note_comments WHERE id = ?1", comment.id)
      .toArray().length;
    insertRow(
      ctx.sql,
      "note_comments",
      exists ? { ...comment, id: crypto.randomUUID() } : comment,
    );
  }
}

/** 戻した付箋を入れたグループ。入れなかったら null。 */
function restoreGroup(
  ctx: HandlerCtx,
  payload: Payload,
  notePhase: number,
): ProtocolGroup | null {
  const saved = payload.group;
  if (!saved) return null;
  const noteId = String(payload.note.id);
  const groups = listGroups(ctx.sql);
  const now = new Date().toISOString();
  const existing = groups.find((group) => group.id === saved.id);
  if (existing) {
    const noteIds = [...existing.noteIds, noteId];
    ctx.sql.exec(
      "UPDATE groups SET note_ids = ?2, updated_at = ?3 WHERE id = ?1",
      existing.id,
      JSON.stringify(noteIds),
      now,
    );
    return { ...existing, noteIds, updatedAt: now };
  }
  // 消したことで解けたグループ。残りの付箋がそろって板にあり、どのグループにも入っていないときだけ作り直す。
  const others = saved.noteIds.filter((id) => id !== noteId);
  const grouped = new Set(groups.flatMap((group) => group.noteIds));
  if (
    others.length === 0 ||
    others.some((id) => {
      const row = findNote(ctx.sql, id);
      return !row || row.phase !== notePhase || row.excluded || grouped.has(id);
    })
  )
    return null;
  const noteIds = [...others, noteId];
  ctx.sql.exec(
    `INSERT INTO groups (id, name, note_ids, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
    saved.id,
    saved.name,
    JSON.stringify(noteIds),
    saved.createdAt,
    now,
  );
  return {
    id: saved.id,
    name: saved.name,
    noteIds,
    createdAt: saved.createdAt,
    updatedAt: now,
  };
}

export const noteUndeleteHandlers: MessageHandlers<"note:undelete"> = {
  "note:undelete": (ctx, message) => {
    const phase = getPhase(ctx.sql);
    const notePhase = notePhaseOf(phase);
    if (
      ctx.authorizeMutation?.() === false ||
      phase.kind !== "free" ||
      notePhase === null ||
      !isMember(ctx.sql, ctx.userId)
    ) {
      replyForbidden(ctx);
      return;
    }
    pruneDeletedNotes(ctx.sql, Date.now());
    const saved = ctx.sql
      .exec<{ deleted_by: string; deleted_at: number; payload: string }>(
        "SELECT deleted_by, deleted_at, payload FROM deleted_notes WHERE note_id = ?1",
        message.noteId,
      )
      .toArray()[0];
    // 控えが無い・消した本人でない・時間が過ぎた・別のフェーズの付箋・すでに板にある、は戻さない。
    if (
      !saved ||
      String(saved.deleted_by) !== ctx.userId ||
      Number(saved.deleted_at) < Date.now() - NOTE_UNDELETE_WINDOW_MS ||
      findNote(ctx.sql, message.noteId) !== null
    ) {
      replyForbidden(ctx);
      return;
    }
    const payload = JSON.parse(String(saved.payload)) as Payload;
    if (
      String(payload.note.id) !== message.noteId ||
      Number(payload.note.phase) !== notePhase ||
      String(payload.note.author_id) !== ctx.userId
    ) {
      replyForbidden(ctx);
      return;
    }
    if (
      listFreeBoardFootprints(ctx.sql, notePhase).length >=
      FREE_BOARD_NOTE_LIMIT
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        kind: "failure",
        message: `フリーボードに出せる付箋は ${FREE_BOARD_NOTE_LIMIT} 枚までです。`,
      });
      return;
    }

    let branches: { parentId: string; childId: string; side?: "left" }[] = [];
    let group: ProtocolGroup | null = null;
    ctx.storage.transactionSync(() => {
      insertRow(ctx.sql, "notes", payload.note);
      if (payload.appearance)
        insertRow(ctx.sql, "note_appearances", payload.appearance);
      restoreStickers(ctx, payload, notePhase);
      restoreComments(ctx, payload);
      branches = restoreBranches(ctx, payload, notePhase);
      // グループを切っている間・確定している間は、付箋だけを戻し、グループは変えない。
      group = isFreeBoardGroupingFrozen(ctx.sql)
        ? null
        : restoreGroup(ctx, payload, notePhase);
      ctx.sql.exec(
        "DELETE FROM deleted_notes WHERE note_id = ?1",
        message.noteId,
      );
    });

    const row = findNote(ctx.sql, message.noteId);
    if (!row) return;
    broadcastNoteInserted(ctx.sql, ctx.broadcaster, row);
    const restoredGroup = group as ProtocolGroup | null;
    if (restoredGroup)
      ctx.broadcaster.broadcastGroup(
        {
          type: "group:updated",
          group: restoredGroup,
          groupRevision: getGroupRevision(ctx.sql),
        },
        (viewerId) =>
          canViewBoardGroup(ctx.sql, viewerId, restoredGroup, phase),
      );
    for (const { side, ...branch } of branches) {
      const parent = findNote(ctx.sql, branch.parentId);
      const child = findNote(ctx.sql, branch.childId);
      if (!parent || !child) continue;
      const viewers = (viewerId: string) =>
        isMember(ctx.sql, viewerId) &&
        isVisibleTo(parent, viewerId) &&
        isVisibleTo(child, viewerId);
      // 左へ伸ばしていた枝は、向きを枝より先に届ける（右に一度出さない）。
      if (side === "left")
        ctx.broadcaster.broadcastGroup(
          { type: "branch:sided", childId: branch.childId, side },
          viewers,
        );
      ctx.broadcaster.broadcastGroup({ type: "branch:added", branch }, viewers);
    }
  },
};
