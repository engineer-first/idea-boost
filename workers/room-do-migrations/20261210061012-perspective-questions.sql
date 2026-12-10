-- 別の立場からの問い（ADR 0056）。1 人のルームの個人で書くステップごとに 1 回だけ作る。
-- user_id は付箋を書いて問いを受け取る本人。問いはこの人にだけ見せる。
-- 作り直さないので、行があれば作った後（失敗も 1 回に数え、ルームの上限に入れる）。status が ready の行だけ問いを持つ。
CREATE TABLE perspective_questions (
  phase INTEGER NOT NULL,
  step INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'failed', 'ready')),
  questions_json TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (phase, step)
);
