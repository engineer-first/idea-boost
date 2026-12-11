-- 続きのキャンバスに出す、元の成果のもの（AI と PRD のカード）の盤面の位置（ADR 0059）。表を足すだけで、既存の行は書き換えない。
-- 中身は元の成果の RoomDO にあり、ここは位置だけを持つ。行の無いものは画面が決まった式で置く（前もって写さない）。
-- ref は 'graph:<カードの id>'。後の段で、まとめマップなどほかのものの位置も同じ表に持つ。
CREATE TABLE continuation_board_positions (
  ref TEXT PRIMARY KEY,
  x REAL NOT NULL,
  y REAL NOT NULL,
  updated_at INTEGER NOT NULL
);
