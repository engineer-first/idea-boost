-- 運営の閲覧記録（監査ログ）。権限を使った閲覧・権限の付与と剥奪を残す。
-- 本文・検索語は持たない。メールは操作した時点の写しで、users を参照しない
-- （運営者や対象者が退会しても、保持期間のあいだ記録を残すため）。
-- ロールバックはこの表を削除でき、ほかの表に影響しない。
CREATE TABLE operator_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL CHECK (action IN ('shared_outcomes:list','shared_outcomes:read','progress_history:read','access:grant','access:revoke','feedback:list')),
  actor_user_id TEXT NOT NULL,
  actor_email TEXT,
  room_id TEXT,
  permission TEXT CHECK (permission IS NULL OR permission IN ('shared_outcomes:read','shared_outcomes:manage_access','feedback:read')),
  target_user_id TEXT,
  target_email TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX operator_audit_log_expiry ON operator_audit_log(expires_at);
