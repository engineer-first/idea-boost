-- ルームの進め方（flow: 3 フェーズの流れに沿う／free: フリーボード）。1 行だけ持ち、
-- 行が無いルームは流れに沿って進める。開始待ちの間だけ変えられる。
CREATE TABLE board_mode (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL CHECK (mode IN ('flow', 'free'))
);
