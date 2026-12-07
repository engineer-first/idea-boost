-- 成果のグラフに取り込んだモックアップの 1 画面。カード（outcome_graph_cards）は kind を note として置き、
-- この表に行があるカードを画面のカード（mockup）として返す（kind の CHECK を作り直さないため）。
-- 要約と縮小画像はブラウザで作って送られたもの。HTML そのものは受け取らない。
-- 「どこが良かったか」（liked）は閲覧者の誰でも書き換えられ、書いた人は残さない。
-- 成果と同じ期限で消し、D1 へは写さない（運営は読まない）。
CREATE TABLE outcome_graph_mockups (
  card_id TEXT PRIMARY KEY REFERENCES outcome_graph_cards(id),
  summary TEXT NOT NULL,
  image_type TEXT,
  image BLOB,
  liked TEXT NOT NULL DEFAULT ''
);
