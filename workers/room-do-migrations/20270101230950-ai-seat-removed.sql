-- 参加者が AI の席をルームから外した時刻（ADR 0055）。列を足すだけで、既存の行は NULL（外していない）のまま。
-- 持ち主が自分で外した席（detached_at）は、つなぎ直すと戻れる。参加者が外した席は、このルームには戻さない。
-- 外すときは detached_at にも、どの許可の時刻より後の値を入れるので、この列を読まない前の版でも戻れない。
ALTER TABLE ai_seats ADD COLUMN removed_at INTEGER;
