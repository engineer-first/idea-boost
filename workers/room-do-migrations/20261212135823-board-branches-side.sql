-- 根のすぐ下の枝を、根の左右のどちらへ伸ばすか（マインドマップ）。'left' のときだけ入れ、
-- 空（NULL）は右。今ある行は書き換えず、前からのマップは右のまま。
ALTER TABLE board_branches ADD COLUMN side TEXT CHECK (side IS NULL OR side = 'left');
