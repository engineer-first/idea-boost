-- 開始待ちで AI に流れを相談した記録。1 行が 1 回の相談で、部屋で 2 回まで。
-- cards_json が NULL の行は、返事を待っているか失敗した相談（回数には数える）。
CREATE TABLE recipe_consultations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scene TEXT NOT NULL CHECK (length(scene) BETWEEN 1 AND 80),
  cards_json TEXT,
  created_at INTEGER NOT NULL
);
