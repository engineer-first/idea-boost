-- 付箋のコメント（ADR 0068）。全員の板に出ている付箋へ、補足・説明・足したい内容を書き添える。
-- author_id は自分のコメントを消すためにだけ持ち、ほかの参加者へは配らない（配るのは本文と時刻と、本人への「自分の」印）。
-- 付箋を消すと一緒に消え（notes.ts の deleteNote）、フリーボードで戻すときは控え（deleted_notes）から戻す。
CREATE TABLE note_comments (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX note_comments_note ON note_comments(note_id, created_at);
