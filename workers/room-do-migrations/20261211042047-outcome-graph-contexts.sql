-- 続きのキャンバスで選び、頼むカードに添えた物（付箋・貼った画面・PRD・まとめマップ・次に試すことなど）。表を足すだけ。
-- items_json は [{kind, text}] で、書いた人の名前は入れない。置いた本人の AI にだけ経路と一緒に渡す。
-- 行の無いカードは添えた物が無い（これまでのカードはそのまま）。成果と同じ期限で消し、D1 へは写さない。
CREATE TABLE outcome_graph_contexts (
  card_id TEXT PRIMARY KEY REFERENCES outcome_graph_cards(id),
  items_json TEXT NOT NULL
);
