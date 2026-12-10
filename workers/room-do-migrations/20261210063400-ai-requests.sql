-- 続きのキャンバスから、本人がつないだ自分の AI に頼む依頼（ADR 0057）。頼んだ本人の AI だけが受け取って答える。
-- 答えた依頼は消さない（ルームの片付けで消える）。before / after は依頼文の雛形の、頼んだときの下書きと AI が整えた文。
CREATE TABLE ai_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('stitch-prompt', 'prd-section')),
  message TEXT NOT NULL,
  section TEXT,
  before TEXT,
  after TEXT,
  reply TEXT,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'working', 'answered', 'canceled')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX ai_requests_user ON ai_requests(user_id, created_at);

-- 自分の AI の待ち受けの道具が最後に呼ばれた時刻。画面の「待ち受け中」に使う。
CREATE TABLE ai_listeners (
  user_id TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
);
