-- 成果の PRD を文字単位で同時に書く文書（Yjs）の更新。完了ルームの閲覧者が打った分を順に足す。
-- 積もったら文書全体の 1 行にまとめる。節の版（outcome_prd_versions）へは別に写す。
-- 成果と同じ期限で消し、D1 へは写さない（運営は読まない）。
CREATE TABLE outcome_prd_doc_updates (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  data BLOB NOT NULL,
  created_at INTEGER NOT NULL
);
