-- 完了したときに部屋にいた人の数（AI の席は数えない）。見返す成果で、1 人の部屋は「チーム」と言わない（ADR 0037）。
-- 追加より前に完了した部屋は NULL で、今までどおりの見出しのままにする。
ALTER TABLE completed_room ADD COLUMN participant_count INTEGER;
