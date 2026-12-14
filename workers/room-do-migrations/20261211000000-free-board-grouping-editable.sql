-- フリーボードの「このグループで確定」。1 はグループを変えられる（既定）、0 は確定してグループを変えない。
ALTER TABLE board_features ADD COLUMN grouping_editable INTEGER NOT NULL DEFAULT 1 CHECK (grouping_editable IN (0, 1));
