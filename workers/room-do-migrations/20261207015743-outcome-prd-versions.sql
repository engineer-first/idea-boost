-- 成果から書き起こす PRD の下書き。完了ルームの閲覧者と、その人がつないだ AI が節ごとに書く。
-- 書くたびに版を 1 行足し、前の版は消さない（節の今の本文は版が最大の行）。
-- 成果と同じ期限で消し、D1 へは写さない（運営は読まない）。
CREATE TABLE outcome_prd_versions (
  section TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  body TEXT NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('person', 'ai')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (section, revision)
);
