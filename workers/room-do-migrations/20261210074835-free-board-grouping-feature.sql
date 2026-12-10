-- フリーボードのグループ分けのオン・オフ。既定で使う（1）。切っても groups の行は消さず、入れ直すと同じ形で出す。
ALTER TABLE board_features ADD COLUMN grouping INTEGER NOT NULL DEFAULT 1 CHECK (grouping IN (0, 1));
