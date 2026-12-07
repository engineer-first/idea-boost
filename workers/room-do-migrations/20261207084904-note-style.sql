-- 盤面の付箋の形。行がなければ付箋型。
CREATE TABLE note_style (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  style TEXT NOT NULL CHECK (style IN ('sticky', 'bubble'))
);
