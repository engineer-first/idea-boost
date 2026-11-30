-- 管理者が即時削除した完了ルームを、閲覧できた本人が開いたときに「管理者が削除した」と
-- 伝えるための印。本文・消した人は持たず、閲覧できた人（user_id）と消した日時だけを、
-- 元の見返しの期限（expires_at）まで持つ。期限後は定時処理で消し、退会でも消す。
CREATE TABLE completed_room_deletion_notices (
  user_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  deleted_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, room_id)
);

CREATE INDEX completed_room_deletion_notices_expiry ON completed_room_deletion_notices (expires_at);
