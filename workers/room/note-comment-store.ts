// 付箋のコメント（ADR 0070）の保存。書き手（author_id）は自分のコメントを消すためにだけ持ち、
// プロトコルへは写さない。受け取る本人が書いたコメントにだけ mine を付ける。
import type { NoteComment } from "../../contracts/note-comment";

export type NoteCommentRow = {
  id: string;
  note_id: string;
  author_id: string;
  body: string;
  created_at: number;
};

const COLUMNS = "id, note_id, author_id, body, created_at";

function toRow(row: Record<string, SqlStorageValue>): NoteCommentRow {
  return {
    id: String(row.id),
    note_id: String(row.note_id),
    author_id: String(row.author_id),
    body: String(row.body),
    created_at: Number(row.created_at),
  };
}

// 付箋の形を作るためのコメント。noteId を省くと部屋の全コメントを 1 回で読む。書いた順に並べる。
export function listNoteCommentRows(
  sql: SqlStorage,
  noteId?: string,
): NoteCommentRow[] {
  const rows =
    noteId === undefined
      ? sql
          .exec(
            `SELECT ${COLUMNS} FROM note_comments ORDER BY created_at, rowid`,
          )
          .toArray()
      : sql
          .exec(
            `SELECT ${COLUMNS} FROM note_comments WHERE note_id = ?1 ORDER BY created_at, rowid`,
            noteId,
          )
          .toArray();
  return rows.map(toRow);
}

export function findNoteComment(
  sql: SqlStorage,
  commentId: string,
): NoteCommentRow | null {
  const row = sql
    .exec(`SELECT ${COLUMNS} FROM note_comments WHERE id = ?1`, commentId)
    .toArray()[0];
  return row ? toRow(row) : null;
}

export function countNoteComments(sql: SqlStorage, noteId: string): number {
  return Number(
    sql
      .exec(
        "SELECT COUNT(*) AS n FROM note_comments WHERE note_id = ?1",
        noteId,
      )
      .one().n,
  );
}

export function insertNoteComment(sql: SqlStorage, row: NoteCommentRow): void {
  sql.exec(
    `INSERT INTO note_comments (${COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5)`,
    row.id,
    row.note_id,
    row.author_id,
    row.body,
    row.created_at,
  );
}

export function deleteNoteComment(sql: SqlStorage, commentId: string): void {
  sql.exec("DELETE FROM note_comments WHERE id = ?1", commentId);
}

// 付箋を消すときに呼ぶ（notes.ts の deleteNote）。
export function deleteNoteComments(sql: SqlStorage, noteId: string): void {
  sql.exec("DELETE FROM note_comments WHERE note_id = ?1", noteId);
}

// 付箋ごと消えた（個人の付箋の片づけなど）コメントを片づける。書くときに呼ぶ。
export function pruneOrphanNoteComments(sql: SqlStorage): void {
  sql.exec(
    "DELETE FROM note_comments WHERE note_id NOT IN (SELECT id FROM notes)",
  );
}

// 受け取る人に合わせた形。書き手の ID は写さない。
export function toProtocolComments(
  rows: readonly NoteCommentRow[],
  viewerId: string,
): NoteComment[] {
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: new Date(row.created_at).toISOString(),
    ...(row.author_id === viewerId ? { mine: true as const } : {}),
  }));
}
