-- フリーボードで、書いた付箋をいったん手元に置く動きのオン・オフ。既定で使う（1）。
ALTER TABLE board_features ADD COLUMN hold INTEGER NOT NULL DEFAULT 1 CHECK (hold IN (0, 1));
