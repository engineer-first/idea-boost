-- 続きのキャンバスの触れる画面案（ADR 0074）。表を足すだけで、既存の行は書き換えない。
-- 元の成果のグラフのカード（card_id）の返事を、みんなで直せる形で持つ。AI が書いた元の返事は成果の側に残る。
CREATE TABLE touch_screens (
  card_id TEXT PRIMARY KEY,
  pages_json TEXT NOT NULL,
  revision INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
