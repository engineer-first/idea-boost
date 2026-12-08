-- フリーボードの枝。子の付箋は親を 1 つだけ持つので、子の id を主キーにする。
-- 付箋を消すときは、その付箋につながる枝も消す（notes.ts の deleteNote）。
CREATE TABLE board_branches (
  child_note_id TEXT PRIMARY KEY,
  parent_note_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK (child_note_id <> parent_note_id)
);
CREATE INDEX board_branches_parent ON board_branches(parent_note_id);
-- 枝の道具のオン・オフ。既定で使う（1）。
ALTER TABLE board_features ADD COLUMN branch INTEGER NOT NULL DEFAULT 1 CHECK (branch IN (0, 1));
