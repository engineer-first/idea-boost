-- 言葉で当たらない検索で、意味の近い付箋を AI に選ばせた回数（1 ルーム・1 日ごと）。
-- 使いすぎを止めるためだけに数え、探した言葉・付箋・人は残さない。前の日の行は次に数えるときに消す。
CREATE TABLE near_note_searches (
  day TEXT PRIMARY KEY,
  count INTEGER NOT NULL
);
