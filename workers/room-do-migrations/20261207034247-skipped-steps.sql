-- 開始待ちで外したステップ。行が無ければ何も外さない（いまと同じ全ステップを行う）。
-- 開始待ちの間は中の参加者なら誰でも変えられる（ADR 0025）ため、誰が外したかは持たない。
-- 外せるのはグループ化・投票・2軸評価だけ（contracts/skipped-steps.ts と揃える）。
CREATE TABLE skipped_steps (
  step_key TEXT PRIMARY KEY CHECK (step_key IN ('1-3', '1-4', '2-3', '3-3', '3-4'))
);
