-- 声で書く（音声入力）で文字にした長さ（秒）を、日（UTC）ごとに数える。
-- Workers AI の無料枠を超えて請求が出ないよう、サーバーが送る前に確かめる。声も文字も入れない。
-- scope は全員の合計が 'all'、1 人の分が利用者の id。前日までの行は毎時の処理で消す。
-- 表を足すだけで、既存の行は変えない。戻すときは DROP TABLE voice_input_usage; で消せる。
CREATE TABLE voice_input_usage (
  day TEXT NOT NULL,
  scope TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  PRIMARY KEY (day, scope)
);
