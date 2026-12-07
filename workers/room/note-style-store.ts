import {
  DEFAULT_NOTE_STYLE,
  type NoteStyle,
  NoteStyleSchema,
} from "../../contracts/note-style";

// 行が無いルーム（作ったばかり・旧ルーム）は付箋型。
export function getNoteStyle(sql: SqlStorage): NoteStyle {
  const row = sql
    .exec<{ style: string }>("SELECT style FROM note_style WHERE id = 1")
    .toArray()[0];
  const parsed = NoteStyleSchema.safeParse(row?.style);
  return parsed.success ? parsed.data : DEFAULT_NOTE_STYLE;
}
