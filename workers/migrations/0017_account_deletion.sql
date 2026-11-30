-- 本人による退会と、使われなくなったゲストの削除。
-- users の行は rooms.host_id・room_creation_* の外部キーが参照するため消さず、
-- メール・名前・Google の識別子・表示名を NULL にした「ID だけの墓標」として残す。
-- deleted_at があるユーザーのセッションは api-worker が拒否する（Cookie は署名だけで
-- 失効表を持たないため、退会後も残る他端末の Cookie をここで止める）。
ALTER TABLE users ADD COLUMN deleted_at INTEGER;
-- ゲストのセッションを最後に発行した時刻。ゲストの自動削除に使う。
ALTER TABLE users ADD COLUMN session_issued_at INTEGER;
-- 既存のゲストは最後の発行時刻が分からないため、適用した時点を起点にする
-- （使い続けているゲストを初回の cron で消さない）。
UPDATE users SET session_issued_at = unixepoch() * 1000
  WHERE email IS NULL AND google_sub IS NULL;
CREATE INDEX users_guest_session_issued ON users(session_issued_at)
  WHERE email IS NULL AND google_sub IS NULL AND deleted_at IS NULL;
