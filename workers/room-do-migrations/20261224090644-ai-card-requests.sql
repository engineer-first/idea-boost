-- 続きのキャンバスのカードについて、本人がつないだ自分の AI に頼む依頼（ADR 0075）。
-- ai_requests の種類は CHECK で決まっているので、別の表に持つ。前の版へ戻しても、どちらの表の行も詰まらない。
-- base_json は AI が受け取った時点の部品、undo_json は AI の直しを取り消す操作。
CREATE TABLE ai_card_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  card_id TEXT NOT NULL,
  part_id TEXT,
  message TEXT NOT NULL,
  base_json TEXT,
  undo_json TEXT,
  reply TEXT,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'working', 'answered', 'canceled')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX ai_card_requests_user ON ai_card_requests(user_id, created_at);

-- 画面案を企画書に入れたときの文。人が直していなければ次に入れるときに差し替え、直していれば触らない。
ALTER TABLE touch_screens ADD COLUMN prd_text TEXT;
