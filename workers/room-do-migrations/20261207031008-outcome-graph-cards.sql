-- 成果から PRD を組み立てるグラフのカード。完了ルームの閲覧者が置き、置いた人がつないだ AI が回答を入れる。
-- カードの指示と親は書き換えない（位置だけ動かせる）。カードは消さない。
-- seq は置いた順で、親は必ず子より前になる（経路をこの順で並べる）。
-- 成果と同じ期限で消し、D1 へは写さない（運営は読まない）。
CREATE TABLE outcome_graph_cards (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('prompt', 'note')),
  parents_json TEXT NOT NULL,
  instruction TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  created_at INTEGER NOT NULL
);
-- 指示のカードへの回答。カードごとに 1 行だけで、入れた後は書き換えない。
CREATE TABLE outcome_graph_answers (
  card_id TEXT PRIMARY KEY REFERENCES outcome_graph_cards(id),
  body TEXT NOT NULL,
  model TEXT,
  answered_by TEXT NOT NULL,
  answered_at INTEGER NOT NULL
);
