-- 消しゴムで消した線を、取り消しで戻せるよう控えとして残す（消した時刻）。生きている線は NULL。
ALTER TABLE board_strokes ADD COLUMN deleted_at INTEGER;
