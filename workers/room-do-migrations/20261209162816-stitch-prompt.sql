-- 続きのルームの「依頼文の雛形」。雛形そのものは決めた内容から画面で組み立て、ここには持たない（ADR 0047）。
-- 本人が書き換えた下書き。1 人 1 つで、本人のスナップショットにだけ入れ、ほかの人へは送らない。
CREATE TABLE stitch_prompt_drafts (
  user_id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- 埋める所（使う人・いちばん大事な場面・見た目）の例。人が押したときだけ部屋で 1 回作り、失敗も 1 回に数える。
-- 作り直さないので、行があれば頼んだ後。status が ready の行だけ例の文を持つ。
CREATE TABLE stitch_prompt_examples (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  status TEXT NOT NULL CHECK (status IN ('pending', 'failed', 'ready')),
  users TEXT,
  scene TEXT,
  look TEXT,
  created_at INTEGER NOT NULL
);
