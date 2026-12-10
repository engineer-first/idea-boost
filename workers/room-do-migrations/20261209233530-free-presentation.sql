-- フリーボードの発表（ADR 0048）。1 ルームに 1 つで、やめたら行を消す。
-- 中身は contracts/free-presentation.ts の FreePresentationStateSchema の JSON（順番・今の番・終わった番の結果）。
CREATE TABLE free_presentation (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state_json TEXT NOT NULL
);
