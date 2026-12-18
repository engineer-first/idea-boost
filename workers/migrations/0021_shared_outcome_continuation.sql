-- 成果から「キャンバスで続ける」で作った続きのルーム（ADR 0044）に、元の成果のルーム ID を写す。
-- 管理の概要で、続きのルームを元のルームと別の利用として数えないため。正本は RoomDO の room_continuation。
-- 列の追加だけ。前からの行は NULL のままで、続きのルームは次に成果を写すときに埋まる。
-- ロールバックは列を使わないコードに戻せばよく、列は残してもほかに影響しない。
ALTER TABLE shared_outcomes ADD COLUMN continuation_of TEXT;
