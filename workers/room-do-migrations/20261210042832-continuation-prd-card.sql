-- 続きのキャンバスの PRD の札（ADR 0052）。中身は元の成果の PRD で、ここには位置だけを持つ。1 つの盤面に 1 枚。
CREATE TABLE continuation_prd_card (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  x REAL NOT NULL,
  y REAL NOT NULL,
  updated_at INTEGER NOT NULL
);
