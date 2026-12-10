-- フリーボードの発表ごとの投資（ADR 0049）。表を足すだけで、既存の行は書き換えない。

-- 途中の額。案（発表の番）ごとに 1 人 1 行。本人にだけ返し、締め切ったら案ごとの合計に畳んで消す。
CREATE TABLE free_investment_entries (
  turn_index INTEGER NOT NULL,
  investor_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  PRIMARY KEY (turn_index, investor_id)
);

-- 今開いている案に投資できる人。案が開いた時点の参加者で、発表した本人は入れない。
CREATE TABLE free_investment_eligible (
  user_id TEXT PRIMARY KEY
);

-- 投資の途中で抜けた人。入れた額は本人とつながらない形にして合計に残すので、
-- 入り直しても持ち金を使い直せないよう、この回の残りの案には入れない。額は持たない。
CREATE TABLE free_investment_departed (
  user_id TEXT PRIMARY KEY
);

-- 締め切った結果（案ごとの合計だけ）。次の発表を始めるまで見返せるよう残す。
CREATE TABLE free_investment_result (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  result_json TEXT NOT NULL
);
