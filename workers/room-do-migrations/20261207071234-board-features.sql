-- フリーボードで使う機能のオン・オフ。行がなければ既定のとおり使える。
CREATE TABLE board_features (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pen INTEGER NOT NULL CHECK (pen IN (0, 1))
);
