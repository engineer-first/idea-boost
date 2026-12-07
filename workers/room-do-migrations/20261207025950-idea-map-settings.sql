-- 開始待ちで変えた、2軸マップの軸の名前と背景の型。行が無ければ既定（いまの価値×実現のしやすさ・方眼）。
-- ルームに 1 行だけ持つ。開始待ちの間は中の参加者なら誰でも変えられる（ADR 0025）ため、誰が変えたかは持たない。
-- 軸の名前は両方あるか両方ないか（ないときは既定の軸を画面の言語で出す）。
CREATE TABLE idea_map_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  y_label TEXT CHECK (y_label IS NULL OR length(y_label) BETWEEN 1 AND 12),
  x_label TEXT CHECK (x_label IS NULL OR length(x_label) BETWEEN 1 AND 12),
  background TEXT NOT NULL CHECK (background IN ('grid', 'cross', 'plain')),
  CHECK ((y_label IS NULL) = (x_label IS NULL))
);
