-- フリーボードのペンに蛍光ペン（種類）と色を足す。SQLite は CHECK 制約を変えられないため、
-- 広げた CHECK と種類の列を持つテーブルへ作り直し、描いてある線はペンの線として保つ。
CREATE TABLE board_strokes_next (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'pen' CHECK (kind IN ('pen', 'highlighter')),
  color TEXT NOT NULL CHECK (color IN ('black', 'gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple')),
  width INTEGER NOT NULL CHECK (width IN (2, 4, 8)),
  points_json TEXT NOT NULL,
  point_count INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
INSERT INTO board_strokes_next(id, author_id, kind, color, width, points_json, point_count, created_at)
SELECT id, author_id, 'pen', color, width, points_json, point_count, created_at FROM board_strokes;
DROP TABLE board_strokes;
ALTER TABLE board_strokes_next RENAME TO board_strokes;
