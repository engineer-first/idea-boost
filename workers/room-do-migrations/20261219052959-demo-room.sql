-- 展示のデモのルーム。1 行だけ持ち、行が無いルームはふつうのルーム。
-- 見本を入れられる人は、ルームを作った人（room_creation_marker.host_id）なので、ここには持たない。
CREATE TABLE demo_room (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  theme TEXT NOT NULL
);
