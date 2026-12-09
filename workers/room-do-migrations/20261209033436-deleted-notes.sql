-- フリーボードで消した付箋を、消した本人が元に戻すための控え（note-undelete.ts）。
-- 付箋の行・表示設定・枝・票・グループの所属を JSON で 1 行に持つ。
-- 戻したときに消す。30 分を過ぎた控えは戻せず、次に付箋を消すときに片づける。
CREATE TABLE deleted_notes (
  note_id TEXT PRIMARY KEY,
  deleted_by TEXT NOT NULL,
  deleted_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX deleted_notes_deleted_at ON deleted_notes(deleted_at);
