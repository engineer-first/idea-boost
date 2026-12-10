-- 持ち主が AI を外した時刻（ADR 0055）。列を足すだけで、既存の行は NULL（外していない）のまま。
-- 外した席は行を残し（付箋と票の AI の印のため）、参加者の一覧と道具からだけ外す。持ち主はそのままなので、
-- つなぎ直して join_room すれば同じ席に戻る（票・枚数・回数は続きから）。
ALTER TABLE ai_seats ADD COLUMN detached_at INTEGER;
