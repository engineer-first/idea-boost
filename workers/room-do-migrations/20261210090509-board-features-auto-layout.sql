-- 付箋を枝の形で自動に並べるかのオン・オフ。マインドマップで作ったルームだけが入れる。
-- 前からあるルームは自由に置くままにするため、既定は使わない（0）。今ある行は書き換えない。
ALTER TABLE board_features ADD COLUMN auto_layout INTEGER NOT NULL DEFAULT 0 CHECK (auto_layout IN (0, 1));
