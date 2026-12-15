// 付箋（notes）の真実。ストレージアクセス・可視性判定・プロトコル射影と、
// 受信者ごとの可視性を踏まえたノート配信ヘルパをここに集約する。

import { NOTE_LEGACY_FONT_SIZE } from "../../contracts/board";
import {
  isVotingStep,
  notePhaseOf,
  type RoomPhase,
} from "../../contracts/phase";
import type {
  DotVoteKind,
  NoteColor,
  ProtocolNote,
} from "../../contracts/room-protocol";
import {
  projectNoteForViewer,
  showsOnlyOwnVoteStickers,
  visibleTo,
} from "../visibility";
import { listAiSeatIds } from "./ai-seats";
import type { RoomBroadcaster } from "./broadcast";
import { type HandlerCtx, replyNotFound } from "./handler-context";
import {
  deleteNoteComments,
  listNoteCommentRows,
  type NoteCommentRow,
  toProtocolComments,
} from "./note-comment-store";
import {
  type ContentLockContext,
  isNoteContentLocked,
  loadContentLockContext,
} from "./note-content-lock";
import { getPhase } from "./phase";
import { listVoteStickerRows, type VoteStickerRow } from "./votes";

export type NoteRow = {
  id: string;
  author_id: string;
  content: string;
  content_revision?: number;
  position_revision?: number;
  visibility_revision?: number;
  visibility: "private" | "shared";
  color: NoteColor;
  font_size: number;
  x: number;
  y: number;
  stack_order: number;
  created_at: string;
  updated_at: string;
  phase: number;
  excluded: boolean;
};

// 「誰の視点でもない」射影に使う viewerId。listSharedNotes や自動再編成の
// broadcast subject のように、votedByMe 等の視点依存フィールドを読まない
// 文脈でだけ使う。
export const NULL_VIEWER_ID = "00000000-0000-0000-0000-000000000000";

function normalizeNoteRow(row: Record<string, unknown>): NoteRow {
  return {
    ...(row as Omit<NoteRow, "excluded" | "font_size">),
    font_size:
      typeof row.font_size === "number" ? row.font_size : NOTE_LEGACY_FONT_SIZE,
    excluded: row.excluded === true || row.excluded === 1,
  };
}

export function findNote(sql: SqlStorage, noteId: string): NoteRow | null {
  const rows = sql
    .exec(
      `SELECT n.*, COALESCE(a.font_size, ?2) AS font_size,
              COALESCE(v.content_revision, 0) AS content_revision,
              COALESCE(m.position_revision, 0) AS position_revision,
              COALESCE(m.visibility_revision, 0) AS visibility_revision
       FROM notes n
       LEFT JOIN note_appearances a ON a.note_id = n.id
       LEFT JOIN note_content_versions v ON v.note_id = n.id
       LEFT JOIN note_move_versions m ON m.note_id = n.id
       WHERE n.id = ?1`,
      noteId,
      NOTE_LEGACY_FONT_SIZE,
    )
    .toArray();
  return rows.length > 0
    ? normalizeNoteRow(rows[0] as Record<string, unknown>)
    : null;
}

export function requireNote(ctx: HandlerCtx, noteId: string): NoteRow | null {
  const row = findNote(ctx.sql, noteId);
  if (!row) {
    replyNotFound(ctx);
    return null;
  }
  return row;
}

export function requireNoteInCurrentPhase(
  ctx: HandlerCtx,
  noteId: string,
): NoteRow | null {
  const row = requireNote(ctx, noteId);
  if (!row) return null;
  const phase = getPhase(ctx.sql);
  const notePhase = notePhaseOf(phase);
  if (notePhase === null || row.phase !== notePhase) {
    ctx.reply({
      type: "error",
      code: "forbidden",
      message: "別のフェーズの付箋は操作できません。",
    });
    return null;
  }
  return row;
}

// shared の付箋は既存仕様どおり共同編集、private は作者だけが操作できる。
export function canEdit(row: NoteRow, userId: string): boolean {
  return canAccessNote(row, userId);
}

export function isVisibleTo(row: NoteRow, viewerId: string): boolean {
  return canAccessNote(row, viewerId);
}

// ルール本体は visibility.ts の visibleTo が持つ（一点集約）。
// ここは行形式（snake_case）を visibleTo の形へ写像するだけ。
function canAccessNote(
  row: Pick<NoteRow, "visibility" | "author_id">,
  viewerId: string,
): boolean {
  return visibleTo(
    { viewerId },
    { visibility: row.visibility, authorId: row.author_id },
  );
}

export function listNotes(
  sql: SqlStorage,
  viewerId: string,
  phase?: number,
): ProtocolNote[] {
  const rows =
    phase === undefined
      ? sql
          .exec(
            `SELECT n.*, COALESCE(a.font_size, ?1) AS font_size,
                    COALESCE(v.content_revision, 0) AS content_revision,
              COALESCE(m.position_revision, 0) AS position_revision,
              COALESCE(m.visibility_revision, 0) AS visibility_revision
             FROM notes n
             LEFT JOIN note_appearances a ON a.note_id = n.id
             LEFT JOIN note_content_versions v ON v.note_id = n.id
       LEFT JOIN note_move_versions m ON m.note_id = n.id
             ORDER BY n.stack_order, n.created_at, n.id`,
            NOTE_LEGACY_FONT_SIZE,
          )
          .toArray()
      : sql
          .exec(
            `SELECT n.*, COALESCE(a.font_size, ?2) AS font_size,
                    COALESCE(v.content_revision, 0) AS content_revision,
              COALESCE(m.position_revision, 0) AS position_revision,
              COALESCE(m.visibility_revision, 0) AS visibility_revision
             FROM notes n
             LEFT JOIN note_appearances a ON a.note_id = n.id
             LEFT JOIN note_content_versions v ON v.note_id = n.id
       LEFT JOIN note_move_versions m ON m.note_id = n.id
             WHERE n.phase = ?1
             ORDER BY n.stack_order, n.created_at, n.id`,
            phase,
            NOTE_LEGACY_FONT_SIZE,
          )
          .toArray();
  return toProtocolNotes(
    sql,
    rows.map((row) => normalizeNoteRow(row as Record<string, unknown>)),
    viewerId,
  );
}

export function listSharedNotes(sql: SqlStorage, phase = 1): ProtocolNote[] {
  return listNotes(sql, NULL_VIEWER_ID, phase).filter(
    (note) => note.visibility === "shared",
  );
}

export function hasCandidateNotes(sql: SqlStorage, phase: number): boolean {
  const rows = sql
    .exec(
      "SELECT content FROM notes WHERE phase = ?1 AND visibility = 'shared' AND excluded = 0",
      phase,
    )
    .toArray() as Array<{ content: string }>;
  return rows.some(({ content }) => content.trim() !== "");
}

export function hasOnlySharedNotes(
  sql: SqlStorage,
  noteIds: readonly string[],
): boolean {
  return noteIds.every((noteId) => {
    const note = findNote(sql, noteId);
    return note?.visibility === "shared" && !note.excluded;
  });
}

export function insertNote(sql: SqlStorage, note: NoteRow): void {
  sql.exec(
    `INSERT INTO notes
       (id, author_id, content, visibility, color, x, y, stack_order, created_at, updated_at, phase, excluded)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`,
    note.id,
    note.author_id,
    note.content,
    note.visibility,
    note.color,
    note.x,
    note.y,
    note.stack_order,
    note.created_at,
    note.updated_at,
    note.phase,
    note.excluded ? 1 : 0,
  );
  sql.exec(
    `INSERT INTO note_appearances (note_id, font_size)
     VALUES (?1, ?2)`,
    note.id,
    note.font_size,
  );
}

export function nextStackOrder(sql: SqlStorage): number {
  const row = sql
    .exec(
      `UPDATE room_state
       SET next_note_stack_order = next_note_stack_order + 1
       WHERE id = 1
       RETURNING next_note_stack_order - 1 AS value`,
    )
    .one() as { value: number };
  return row.value;
}

export function publishNote(
  sql: SqlStorage,
  noteId: string,
  x: number,
  y: number,
  updatedAt: string,
): number {
  const stackOrder = nextStackOrder(sql);
  sql.exec(
    `UPDATE notes
     SET visibility = 'shared', x = ?2, y = ?3, updated_at = ?4, stack_order = ?5
     WHERE id = ?1`,
    noteId,
    x,
    y,
    updatedAt,
    stackOrder,
  );
  return stackOrder;
}

export function unpublishNoteAtIndex(
  sql: SqlStorage,
  noteId: string,
  authorId: string,
  phase: number,
  requestedIndex: number,
  updatedAt: string,
): NoteRow[] {
  const returned = findNote(sql, noteId);
  if (!returned) return [];
  const privateNotes = sql
    .exec(
      `SELECT n.*, COALESCE(a.font_size, ?4) AS font_size,
              COALESCE(v.content_revision, 0) AS content_revision,
              COALESCE(m.position_revision, 0) AS position_revision,
              COALESCE(m.visibility_revision, 0) AS visibility_revision
       FROM notes n
       LEFT JOIN note_appearances a ON a.note_id = n.id
       LEFT JOIN note_content_versions v ON v.note_id = n.id
       LEFT JOIN note_move_versions m ON m.note_id = n.id
       WHERE n.author_id = ?1 AND n.phase = ?2 AND n.visibility = 'private'
         AND n.id <> ?3
       ORDER BY n.stack_order, n.created_at, n.id`,
      authorId,
      phase,
      noteId,
      NOTE_LEGACY_FONT_SIZE,
    )
    .toArray()
    .map((row) => normalizeNoteRow(row as Record<string, unknown>));
  const index = Math.min(Math.max(requestedIndex, 0), privateNotes.length);
  const ordered = [...privateNotes];
  ordered.splice(index, 0, { ...returned, visibility: "private" });

  return ordered.map((note) => {
    const stackOrder = nextStackOrder(sql);
    sql.exec(
      `UPDATE notes
       SET visibility = 'private', updated_at = ?2, stack_order = ?3
       WHERE id = ?1`,
      note.id,
      note.id === noteId ? updatedAt : note.updated_at,
      stackOrder,
    );
    return {
      ...note,
      visibility: "private",
      updated_at: note.id === noteId ? updatedAt : note.updated_at,
      stack_order: stackOrder,
    };
  });
}

export function updateNoteContent(
  sql: SqlStorage,
  noteId: string,
  content: string,
  updatedAt: string,
): void {
  sql.exec(
    "UPDATE notes SET content = ?2, updated_at = ?3 WHERE id = ?1",
    noteId,
    content,
    updatedAt,
  );
}

export function updateNoteFontSize(
  sql: SqlStorage,
  noteId: string,
  fontSize: number,
  updatedAt: string,
): void {
  sql.exec(
    `INSERT INTO note_appearances (note_id, font_size)
     VALUES (?1, ?2)
     ON CONFLICT(note_id) DO UPDATE SET font_size = excluded.font_size`,
    noteId,
    fontSize,
  );
  sql.exec("UPDATE notes SET updated_at = ?2 WHERE id = ?1", noteId, updatedAt);
}

export function moveNote(
  sql: SqlStorage,
  noteId: string,
  x: number,
  y: number,
  updatedAt: string,
): number {
  const row = findNote(sql, noteId);
  if (!row) return 0;
  if (row.x === x && row.y === y) {
    sql.exec(
      "UPDATE notes SET updated_at = ?2 WHERE id = ?1",
      noteId,
      updatedAt,
    );
    return row.stack_order;
  }
  const stackOrder = nextStackOrder(sql);
  sql.exec(
    `UPDATE notes
     SET x = ?2, y = ?3, updated_at = ?4, stack_order = ?5
     WHERE id = ?1`,
    noteId,
    x,
    y,
    updatedAt,
    stackOrder,
  );
  return stackOrder;
}

export function bringNoteToFront(
  sql: SqlStorage,
  noteId: string,
  updatedAt: string,
): number {
  const stackOrder = nextStackOrder(sql);
  sql.exec(
    `UPDATE notes
     SET stack_order = ?2, updated_at = ?3
     WHERE id = ?1`,
    noteId,
    stackOrder,
    updatedAt,
  );
  return stackOrder;
}

export function setNoteExcluded(
  sql: SqlStorage,
  noteId: string,
  excluded: boolean,
  updatedAt: string,
  operationId = crypto.randomUUID(),
): void {
  sql.exec(
    "UPDATE notes SET excluded = ?2, updated_at = ?3 WHERE id = ?1",
    noteId,
    excluded ? 1 : 0,
    updatedAt,
  );
  if (excluded) {
    sql.exec(
      "INSERT INTO note_bulk_exclusions (note_id, operation_id) VALUES (?1, ?2) ON CONFLICT(note_id) DO UPDATE SET operation_id = excluded.operation_id",
      noteId,
      operationId,
    );
  } else {
    sql.exec("DELETE FROM note_bulk_exclusions WHERE note_id = ?1", noteId);
  }
}

export function listBulkExclusionCandidates(
  sql: SqlStorage,
  phase: number,
): NoteRow[] {
  return sql
    .exec(
      `SELECT n.*, COALESCE(a.font_size, ?2) AS font_size
       FROM notes n
       LEFT JOIN note_appearances a ON a.note_id = n.id
       WHERE n.phase = ?1
         AND n.visibility = 'shared'
         AND n.excluded = 0
         AND NOT EXISTS (
           SELECT 1 FROM decisions d
           WHERE d.phase = n.phase AND d.note_id = n.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM note_vote_stickers v WHERE v.note_id = n.id
         )
       ORDER BY n.created_at, n.id`,
      phase,
      NOTE_LEGACY_FONT_SIZE,
    )
    .toArray()
    .map((row) => normalizeNoteRow(row as Record<string, unknown>));
}

// 投票完了時の自動整理では、少なくとも1件に票がある場合だけ0票候補を返す。
// 全候補が0票なら未評価の可能性を優先し、既存の手動整理へ委ねる。
export function listAutomaticExclusionCandidates(
  sql: SqlStorage,
  phase: number,
): NoteRow[] {
  const hasVotedCandidate =
    sql
      .exec(
        `SELECT 1 AS found
         FROM notes n
         WHERE n.phase = ?1
           AND n.visibility = 'shared'
           AND n.excluded = 0
           AND NOT EXISTS (
             SELECT 1 FROM decisions d
             WHERE d.phase = n.phase AND d.note_id = n.id
           )
           AND EXISTS (
             SELECT 1 FROM note_vote_stickers v WHERE v.note_id = n.id
           )
         LIMIT 1`,
        phase,
      )
      .toArray().length > 0;
  return hasVotedCandidate ? listBulkExclusionCandidates(sql, phase) : [];
}

export function excludeNotesForBulkOperation(
  sql: SqlStorage,
  noteIds: readonly string[],
  operationId: string,
  updatedAt: string,
): void {
  for (const noteId of noteIds) {
    sql.exec(
      "UPDATE notes SET excluded = 1, updated_at = ?2 WHERE id = ?1",
      noteId,
      updatedAt,
    );
    sql.exec(
      `INSERT INTO note_bulk_exclusions (note_id, operation_id)
       VALUES (?1, ?2)
       ON CONFLICT(note_id) DO UPDATE SET operation_id = excluded.operation_id`,
      noteId,
      operationId,
    );
  }
}

export function listBulkRestoreTargets(
  sql: SqlStorage,
  phase: number,
  operationId: string,
): NoteRow[] {
  return sql
    .exec(
      `SELECT n.*, COALESCE(a.font_size, ?3) AS font_size
       FROM notes n
       LEFT JOIN note_appearances a ON a.note_id = n.id
       INNER JOIN note_bulk_exclusions b ON b.note_id = n.id
       WHERE n.phase = ?1 AND n.visibility = 'shared' AND n.excluded = 1
         AND b.operation_id = ?2
       ORDER BY n.created_at, n.id`,
      phase,
      operationId,
      NOTE_LEGACY_FONT_SIZE,
    )
    .toArray()
    .map((row) => normalizeNoteRow(row as Record<string, unknown>));
}

export function restoreNotesForBulkOperation(
  sql: SqlStorage,
  noteIds: readonly string[],
  updatedAt: string,
): void {
  for (const noteId of noteIds) {
    sql.exec(
      "UPDATE notes SET excluded = 0, updated_at = ?2 WHERE id = ?1",
      noteId,
      updatedAt,
    );
    sql.exec("DELETE FROM note_bulk_exclusions WHERE note_id = ?1", noteId);
  }
}

export function deleteNote(sql: SqlStorage, noteId: string): void {
  sql.exec("DELETE FROM note_bulk_exclusions WHERE note_id = ?1", noteId);
  sql.exec("DELETE FROM note_appearances WHERE note_id = ?1", noteId);
  sql.exec("DELETE FROM note_content_history WHERE note_id = ?1", noteId);
  deleteNoteComments(sql, noteId);
  sql.exec("DELETE FROM notes WHERE id = ?1", noteId);
  // 付箋が無くなった枝は残さない（画面も、消えた付箋の枝は描かない）。
  sql.exec(
    "DELETE FROM board_branches WHERE child_note_id = ?1 OR parent_note_id = ?1",
    noteId,
  );
}

// updated_at だけを進める（投票の変化を note:updated として配信するため）。
export function touchNote(
  sql: SqlStorage,
  noteId: string,
  updatedAt: string,
): void {
  sql.exec("UPDATE notes SET updated_at = ?2 WHERE id = ?1", noteId, updatedAt);
}

export function toProtocolNote(
  sql: SqlStorage,
  row: NoteRow,
  viewerId: string,
): ProtocolNote {
  return projectNote(row, viewerId, loadNoteExtras(sql, row.id));
}

// 複数の付箋をまとめて形にする。付箋ごとに問い合わせず、移動の版・一括除外・
// 投票シールを表ごとに 1 回で読む（部屋を開くときに付箋の枚数だけ SQL が増えないように）。
export function toProtocolNotes(
  sql: SqlStorage,
  rows: readonly NoteRow[],
  viewerId: string,
): ProtocolNote[] {
  if (rows.length === 0) return [];
  const extras = loadNoteExtras(
    sql,
    rows.length === 1 ? rows[0]?.id : undefined,
  );
  return rows.map((row) => projectNote(row, viewerId, extras));
}

type NoteExtras = {
  phase: RoomPhase;
  moveVersions: Map<string, { position: number; visibility: number }>;
  exclusions: Map<string, string>;
  stickers: Map<string, VoteStickerRow[]>;
  // 決選投票の前の回の票の数（note_previous_votes）。
  previousVotes: Map<string, { subjective: number; objective: number }>;
    // 付箋のコメント（ADR 0070）。書いた順。
  comments: Map<string, NoteCommentRow[]>;
  // 参加者がつないだ AI の席（ADR 0055）。付箋と票の「AI が書いた」印に使う。
  aiSeatIds: Set<string>;
  // 中身をもう直せないかの判定に使う、評価の始まりと決めた付箋。
  contentLock: ContentLockContext;
};

// noteId を渡すとその 1 枚だけ、省くと部屋の全付箋の分を読む。
function loadNoteExtras(sql: SqlStorage, noteId?: string): NoteExtras {
  const where = noteId === undefined ? "" : " WHERE note_id = ?1";
  const bindings = noteId === undefined ? [] : [noteId];
  const moveVersions = new Map<
    string,
    { position: number; visibility: number }
  >();
  for (const row of sql
    .exec(
      `SELECT note_id, position_revision, visibility_revision FROM note_move_versions${where}`,
      ...bindings,
    )
    .toArray())
    moveVersions.set(String(row.note_id), {
      position: Number(row.position_revision ?? 0),
      visibility: Number(row.visibility_revision ?? 0),
    });
  const exclusions = new Map<string, string>();
  for (const row of sql
    .exec(
      `SELECT note_id, operation_id FROM note_bulk_exclusions${where}`,
      ...bindings,
    )
    .toArray())
    exclusions.set(String(row.note_id), String(row.operation_id));
  const stickers = new Map<string, VoteStickerRow[]>();
  for (const sticker of listVoteStickerRows(sql, noteId)) {
    const list = stickers.get(sticker.note_id);
    if (list) list.push(sticker);
    else stickers.set(sticker.note_id, [sticker]);
  }
  const previousVotes = new Map<
    string,
    { subjective: number; objective: number }
  >();
  for (const row of sql
    .exec(
      `SELECT note_id, subjective, objective FROM note_previous_votes${where}`,
      ...bindings,
    )
    .toArray())
    previousVotes.set(String(row.note_id), {
      subjective: Number(row.subjective),
      objective: Number(row.objective),
    });
  const comments = new Map<string, NoteCommentRow[]>();
  for (const comment of listNoteCommentRows(sql, noteId)) {
    const list = comments.get(comment.note_id);
    if (list) list.push(comment);
    else comments.set(comment.note_id, [comment]);
  }
  return {
    phase: getPhase(sql),
    moveVersions,
    exclusions,
    stickers,
    previousVotes,
    comments,
    aiSeatIds: listAiSeatIds(sql),
    contentLock: loadContentLockContext(sql),
  };
}

function projectNote(
  row: NoteRow,
  viewerId: string,
  extras: NoteExtras,
): ProtocolNote {
  const moveVersion = extras.moveVersions.get(row.id);
  const stickers = extras.stickers.get(row.id) ?? [];
  const tally = (kind: DotVoteKind) => {
    let count = 0;
    let ownCount = 0;
    for (const sticker of stickers) {
      if (sticker.kind !== kind) continue;
      count += 1;
      if (sticker.user_id === viewerId) ownCount += 1;
    }
    return { count, votedByMe: ownCount > 0, ownCount };
  };
  const voting = showsOnlyOwnVoteStickers(extras.phase);
  const comments = extras.comments.get(row.id);
  return {
    id: row.id,
    authorId: row.author_id,
    content: row.content,
    contentRevision: row.content_revision ?? 0,
    positionRevision: moveVersion?.position ?? 0,
    visibilityRevision: moveVersion?.visibility ?? 0,
    visibility: row.visibility,
    color: row.color,
    fontSize: row.font_size,
    x: row.x,
    y: row.y,
    excluded: row.excluded,
    exclusionOperationId: extras.exclusions.get(row.id) ?? null,
    stackOrder: row.stack_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    dotVotes: {
      subjective: tally("subjective"),
      objective: tally("objective"),
    },
    // 投票中（フリーボードを含む）は受信者本人のシールだけ、結果では全シールを返す。
    // user_id はプロトコルへ写さないため、投票者の特定情報はブラウザへ流れない。
    dotVoteStickers: stickers
      .filter((sticker) => !voting || sticker.user_id === viewerId)
      .map(({ id, kind, x, y, user_id }) => ({
        id,
        kind,
        x,
        y,
        ...(extras.aiSeatIds.has(user_id) ? { ai: true as const } : {}),
      })),
    ...previousVotesOf(extras.previousVotes.get(row.id)),
    ...(extras.aiSeatIds.has(row.author_id)
      ? { aiAuthored: true as const }
      : {}),
    ...(isNoteContentLocked(row, stickers.length, extras.contentLock)
      ? { contentLocked: true as const }
      : {}),
    // author_id はプロトコルへ写さない。受け取る本人が書いた分にだけ mine を付ける。
    ...(comments ? { comments: toProtocolComments(comments, viewerId) } : {}),
  };
}

// 前の回に票が入った付箋だけに、その数を付ける。
function previousVotesOf(
  counts: { subjective: number; objective: number } | undefined,
): Pick<ProtocolNote, "previousVotes"> {
  if (!counts || counts.subjective + counts.objective === 0) return {};
  return { previousVotes: counts };
}

export function broadcastNoteInserted(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  row: NoteRow,
  operationId?: string,
): void {
  const phase = getPhase(sql);
  broadcaster.broadcastNote((viewerId) => ({
    type: "note:inserted",
    note: projectNoteForViewer(
      { viewerId, phase },
      toProtocolNote(sql, row, viewerId),
    ),
    ...(operationId === undefined ? {} : { operationId }),
  }));
}

export function broadcastNoteUpdated(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  row: NoteRow,
  operationId?: string,
): void {
  const phase = getPhase(sql);
  broadcaster.broadcastNote((viewerId) => ({
    type: "note:updated",
    note: projectNoteForViewer(
      { viewerId, phase },
      toProtocolNote(sql, row, viewerId),
    ),
    ...(operationId === undefined ? {} : { operationId }),
  }));
}

// 投票ステップでは、投票者本人（同一アカウントの全接続）に限定する。
// 他メンバーへイベント自体を配信しないことで、票数だけでなく投票タイミングも
// WebSocket から推測できないようにする。投票工程外は既存どおり全員へ同期する。
// フリーボードは FigJam のように票の数を見ながら投票する板なので、全員へ同期する
// （シールの位置は showsOnlyOwnVoteStickers で本人にだけ返す）。
export function broadcastVoteUpdated(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  row: NoteRow,
  userId: string,
  operationId?: string,
): void {
  const phase = getPhase(sql);
  if (!isVotingStep(phase)) {
    broadcastNoteUpdated(sql, broadcaster, row, operationId);
    return;
  }

  broadcaster.broadcastNoteToUser(userId, (viewerId) => ({
    type: "note:updated",
    note: projectNoteForViewer(
      { viewerId, phase },
      toProtocolNote(sql, row, viewerId),
    ),
    ...(operationId === undefined ? {} : { operationId }),
  }));
}
