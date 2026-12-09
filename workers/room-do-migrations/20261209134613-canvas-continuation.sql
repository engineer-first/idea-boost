-- 成果から「キャンバスで続ける」で作る続きのルーム（ADR 0044）。表を足すだけで、既存の行は書き換えない。
-- 元の成果（完了ルーム）の側：続きのルームは 1 つだけ。最初に押した人の作成要求をここで受け付け、
-- 作れたらルームを結ぶ。同時に押されても、この 1 行を DO の中で先に取った人だけが作る。
CREATE TABLE outcome_continuation (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  request_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  room_id TEXT,
  invite_code TEXT
);
-- 続きのルームの側：元の成果、閉じる期限（元の成果の見返し期限）、引き継いだ札（課題・問い・アイデア）。
CREATE TABLE room_continuation (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  origin_room_id TEXT NOT NULL,
  origin_expires_at INTEGER NOT NULL,
  cards_json TEXT NOT NULL
);
-- 続きのルームに入れる人（作った時点の、元の成果を見返せる人）。
CREATE TABLE room_continuation_viewers (
  user_id TEXT PRIMARY KEY
);
