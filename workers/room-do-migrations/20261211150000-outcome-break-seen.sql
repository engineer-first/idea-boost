-- 続きのルームで、一区切りの案内（成果を開いた最初の 1 回だけ出す）を見た人。表を足すだけ。
-- 行のある人には次から出さない。戻すときは表を使わなくするだけでよい（行が残っても何も起きない）。
CREATE TABLE outcome_break_seen (
  user_id TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
);
