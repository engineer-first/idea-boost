-- 待機室で変えた、ステップごとの目安の時間（分）。行の無いステップは既定の時間を使う。
-- 開始待ちの間は中の参加者なら誰でも変えられる（ADR 0025）ため、誰が変えたかは持たない。
CREATE TABLE step_minutes (
  step TEXT PRIMARY KEY,
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 30)
);
