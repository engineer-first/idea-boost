-- ルームごとのステップの並び（ADR 0045）。行が無いルームは、外したステップ（skipped_steps）と
-- 始めるフェーズ（start_phase）から今と同じ並びとして読む。足すだけの表で、古い表は消さない。
-- 開始待ちの間は中の参加者なら誰でも変えられる（ADR 0025）ため、誰が並べたかは持たない。
-- 並びの形（識別子の形・重複・フェーズの順・上限）は contracts/flow-steps.ts が確かめる。
CREATE TABLE flow_steps (
  position INTEGER PRIMARY KEY CHECK (position >= 0),
  step_id TEXT NOT NULL UNIQUE,
  phase INTEGER NOT NULL CHECK (phase IN (1, 2, 3)),
  kind TEXT NOT NULL CHECK (kind IN ('write', 'share', 'group', 'vote', 'map', 'decide'))
);
