-- 決めた後の「次の一歩」（担当・期限、仮説の一文、テストカード、学びカード、チェックイン）。
-- 完了ルームの閲覧者が書き足す。1ルームに1行だけ持ち、版で同時更新の上書きを防ぐ。
-- 成果と同じ期限で消し、D1 へは写さない（運営は読まない）。
CREATE TABLE outcome_follow_through (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  plan_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
