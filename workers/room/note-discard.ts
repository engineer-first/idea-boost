// 工程を進めるとき・完了するときに、残さない付箋（本人だけの下書き・空の付箋）を消す。
import { deleteNote } from "./notes";
import { deleteNoteVotes } from "./votes";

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

export function discardEmptySharedNotes(
  sql: SqlStorage,
  phase: number,
): boolean {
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

export function discardEmptyPrivateNotes(sql: SqlStorage, phase: number): void {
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
