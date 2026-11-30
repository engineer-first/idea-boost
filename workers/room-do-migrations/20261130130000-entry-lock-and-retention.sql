-- 入室の締め切り。行があるあいだは、まだ在籍していない人を新しく入れない。
-- 中の参加者なら誰でも締め切り・解除できる（ADR 0025）ため、誰が締め切ったかは持たない。
CREATE TABLE room_entry_lock (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  locked_at INTEGER NOT NULL
);

-- 共有成果・進行記録・完了ルームを残す期間。環境の設定（OUTCOME_RETENTION_DAYS）を
-- RoomDO の起動時に写し、期限の計算はここから読む。行が無い間は従来の 180 日。
-- deletion_requested_at・deletion_requested_by は運営の即時削除を受けた時刻と実行者。
-- 削除記録の「きっかけ」と「実行者」に使う。
CREATE TABLE data_retention (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  retention_ms INTEGER NOT NULL,
  deletion_requested_at INTEGER,
  deletion_requested_by TEXT
);
