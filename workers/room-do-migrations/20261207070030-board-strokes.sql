-- フリーボードのペンで描いた線。座標は [x0, y0, x1, y1, ...] の JSON。
CREATE TABLE board_strokes (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  color TEXT NOT NULL CHECK (color IN ('black', 'red', 'blue', 'green')),
  width INTEGER NOT NULL CHECK (width IN (2, 4, 8)),
  points_json TEXT NOT NULL,
  point_count INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
