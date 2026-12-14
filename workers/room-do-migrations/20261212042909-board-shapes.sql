-- フリーボードの図形（四角・丸・三角）・線・矢印・文字（ADR 0060）。1 つの物を 1 行にし、
-- 種類ごとの形（位置・大きさ・端・中身・色・塗り・透明度）は shape_json に持つ。
-- 重なり順（z）は大きいほど前。消した物は控え（deleted_at）として残し、取り消しで戻す。
CREATE TABLE board_shapes (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('rect', 'ellipse', 'triangle', 'line', 'arrow', 'text')),
  shape_json TEXT NOT NULL,
  z INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
