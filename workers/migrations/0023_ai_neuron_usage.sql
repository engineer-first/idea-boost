-- 声のほかの AI 機能が使った Workers AI の量（neurons）を、日（UTC）ごとに多めに数える。
-- 声と合わせて無料枠に近づいたら、声を送らないため（ADR 0076）。だれが何に使ったかは入れない。
-- 前日までの行は毎時の処理で消す。
-- 表を足すだけで、既存の行は変えない。戻すときは DROP TABLE ai_neuron_usage; で消せる。
CREATE TABLE ai_neuron_usage (
  day TEXT PRIMARY KEY,
  neurons INTEGER NOT NULL
);
