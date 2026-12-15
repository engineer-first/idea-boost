-- 予告のきっかけに sharing（共有のステップで全員の発表が終わった）を足す。SQLite は CHECK 制約を
-- 変えられないため、広げた CHECK のテーブルへ作り直し、出ている予告はそのまま保つ。
CREATE TABLE advance_notice_next (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  notice_id TEXT NOT NULL,
  phase_revision INTEGER NOT NULL,
  cause TEXT NOT NULL CHECK (cause IN ('member', 'votes', 'timer', 'sharing')),
  initiator_user_id TEXT,
  ends_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL
);
INSERT INTO advance_notice_next(id, notice_id, phase_revision, cause, initiator_user_id, ends_at, duration_ms)
SELECT id, notice_id, phase_revision, cause, initiator_user_id, ends_at, duration_ms FROM advance_notice;
DROP TABLE advance_notice;
ALTER TABLE advance_notice_next RENAME TO advance_notice;

-- 共有のステップで最後の番が終わって一巡した時の、まだ出していない予告の印。sharing_revision は
-- 一巡した時の共有状態の版。予告を出したら消し、止めた後・入り直し・巻き戻しでは出し直さない。
CREATE TABLE advance_notice_sharing_done (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  sharing_revision TEXT NOT NULL
);
