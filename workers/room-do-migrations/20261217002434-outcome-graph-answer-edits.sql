-- 続きのキャンバスで、AI の回答を人が直した文。表を足すだけで、AI の回答（outcome_graph_answers）は書き換えない。
-- 閲覧者の誰でも直せ、もう一度直すと差し替える。画面と AI に渡す経路では、行があればこちらを使う。
-- 直した人は持たない（「良かったところ」と同じ）。成果と同じ期限で消し、D1 へは写さない。
CREATE TABLE outcome_graph_answer_edits (
  card_id TEXT PRIMARY KEY REFERENCES outcome_graph_answers(card_id),
  body TEXT NOT NULL,
  edited_at INTEGER NOT NULL
);
