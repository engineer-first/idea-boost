-- AI が書いた付箋・吹き出しを人が直したときの、直す前の本文と時刻。画面には出さない。
-- 元の文を消さずに残すため（AI の結果は消さない）。付箋を消すと一緒に消える（notes.ts の deleteNote）。
CREATE TABLE note_content_history (
  note_id TEXT NOT NULL,
  content TEXT NOT NULL,
  replaced_at INTEGER NOT NULL
);
CREATE INDEX note_content_history_note ON note_content_history(note_id, replaced_at);
