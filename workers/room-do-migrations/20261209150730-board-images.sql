-- フリーボードに置く画面のカード（画像・コードの画面）。中身は BLOB で持ち、在籍者だけが HTTP で読む（ADR 0046）。
-- seq は置いた順の番号（「画面 1」…）で、消しても詰めない。名前は持たない。
-- 消すと deleted_at を入れて控え、取り消しで戻せるようにする。控えの期限（30 分）を過ぎた行は次に置く・消すときに片づける。
CREATE TABLE board_images (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'code')),
  x REAL NOT NULL,
  y REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  content_type TEXT NOT NULL,
  body BLOB NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
-- 最後に振った番号。控えを片づけても、番号を使い回さないために覚えておく。
CREATE TABLE board_image_counter (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_seq INTEGER NOT NULL
);
