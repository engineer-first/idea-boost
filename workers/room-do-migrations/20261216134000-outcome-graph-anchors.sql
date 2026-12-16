-- 続きのキャンバスで盤面の物（画面・付箋・PRD・決定カードなど）を選んで頼んだカードの、選んだ物の鍵。表を足すだけ。
-- keys_json は ["image:<id>", "decision:3", …]。中身は持たない（中身は outcome_graph_contexts）。全員に返し、線をこの物から出す。
-- 行の無いカードは選んだ物が無い（これまでのカードはそのまま）。成果と同じ期限で消し、D1 へは写さない。
CREATE TABLE outcome_graph_anchors (
  card_id TEXT PRIMARY KEY REFERENCES outcome_graph_cards(id),
  keys_json TEXT NOT NULL
);
