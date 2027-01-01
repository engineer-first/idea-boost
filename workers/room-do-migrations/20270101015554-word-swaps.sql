-- 「言葉をつまむ」で AI が出した、決めた課題の文の入れ替える言葉。課題の文ごとに 1 つ持つ。
-- 一度できた結果は消さず、作り直さない（ADR 0063）。attempts は使いすぎを止めるための回数で、失敗も数える。
-- 頼んだ人は残さない。
CREATE TABLE word_swaps (
  problem TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  parts_json TEXT
);
