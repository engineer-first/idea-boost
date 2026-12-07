-- 成果から PRD を組み立てるグラフのカード。完了ルームの閲覧者が置き、各自がつないだ AI が回答を入れる。
-- 回答が入ったら指示・回答・親を書き換えない（位置だけ動かせる）。カードは消さない。
-- seq は置いた順で、親は必ず子より前になる（経路をこの順で並べる）。
-- 成果と同じ期限で消し、D1 へは写さない（運営は読まない）。
CREATE TABLE outcome_graph_cards (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('prompt', 'note')),
  parents_json TEXT NOT NULL,
  instruction TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  answer TEXT,
  answer_model TEXT,
  answered_by TEXT,
  answered_at INTEGER,
  x REAL NOT NULL,
  y REAL NOT NULL,
  created_at INTEGER NOT NULL
);
