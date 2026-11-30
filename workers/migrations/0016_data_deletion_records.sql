-- 共有成果・進行記録・完了ルームを消したことの記録。何を（target）・いつ（deleted_at）・
-- なぜ（cause：expired=保存期間の期限 / requested=運営の即時削除）と、即時削除を実行した運営の
-- ユーザー ID（requested_by）だけを持ち、本文や参加者は持たない。
CREATE TABLE data_deletion_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL,
  target TEXT NOT NULL CHECK (
    target IN ('shared_outcome', 'progress_history', 'completed_room')
  ),
  cause TEXT NOT NULL CHECK (cause IN ('expired', 'requested')),
  requested_by TEXT,
  deleted_at INTEGER NOT NULL
);

CREATE INDEX data_deletion_records_room_idx ON data_deletion_records (room_id);
CREATE INDEX data_deletion_records_deleted_at_idx ON data_deletion_records (deleted_at);
