-- ルームを始めるフェーズ（1: 課題から／3: アイデアから。「アイデアだけ出す」）。1 行だけ持ち、
-- 行が無いルーム（作ったばかり・旧ルーム）は課題から始める。開始待ちの間だけ変えられる。
-- 問いから始める形（2）を後で足しても表を作り直さずに済むよう、2 も受ける。受ける値は contracts/start-phase.ts が決める。
CREATE TABLE start_phase (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  phase INTEGER NOT NULL CHECK (phase IN (1, 2, 3))
);
