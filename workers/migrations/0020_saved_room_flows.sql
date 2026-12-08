-- 本人が名前をつけて残した、ルームの流れ（ホームの「自分でカスタム」）。
-- 表を足すだけで、既存の行は変えない。戻すときは DROP TABLE saved_room_flows; で消せる。
-- 本人だけが読み書きし、退会・ゲストの自動削除でいっしょに消す。
-- setup_json は contracts/room-setup.ts の形。読むたびに検証し、読めない行は返さない。
CREATE TABLE saved_room_flows (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  setup_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX saved_room_flows_user ON saved_room_flows (user_id, created_at);
