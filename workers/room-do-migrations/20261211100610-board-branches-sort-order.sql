-- 兄弟の枝の順。小さいほど上に並べる。今ある行は書き換えず、空（NULL）の間は created_at を順に使う。
ALTER TABLE board_branches ADD COLUMN sort_order REAL;
