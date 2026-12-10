-- インタビュー（ADR 0056）。フェーズ 2 の「問い」と呼び分けるため、perspective_questions を名前を変えて作り直す。
-- 一度出た物は消さないので、元の行をそのまま写す。元の表は残し、読み書きはこの表に移す（追加だけ）。
-- user_id は付箋を書いて受け取る本人。この人にだけ見せる。status が ready の行だけ prompts_json を持つ。
CREATE TABLE writing_interviews (
  phase INTEGER NOT NULL,
  step INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'failed', 'ready')),
  prompts_json TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (phase, step)
);
INSERT INTO writing_interviews(phase, step, user_id, status, prompts_json, created_at)
  SELECT phase, step, user_id, status, questions_json, created_at FROM perspective_questions;
