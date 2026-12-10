-- 参加者が自分の AI（MCP でつないだもの）を同じルームに入れる席（ADR 0055）。表を足すだけで、既存の行は書き換えない。
-- seat_id は付箋の author_id と票の user_id に入る、AI の席の ID。members には入れないので、発表順・接続中の人数・
-- 投票の完了には数えない。付箋と票の「AI が書いた」印は、この表に author_id / user_id があるかで引く。
-- owner_user_id はつないだ本人のアカウント。1 人 1 ルームに 1 席。画面へは配らない。
-- via は席の作り方（member：本人が参加者、invite：招待コード）。呼ぶたびに、今もその形で入れるかを確かめる。
-- calls は道具を呼んだ回数（上限の判定に使う）。
CREATE TABLE ai_seats (
  seat_id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL UNIQUE,
  via TEXT NOT NULL CHECK (via IN ('member', 'invite')),
  created_at INTEGER NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0
);
