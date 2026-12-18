-- 決選投票（phase:runoff）。予告の帯が出ている間だけ、選んだ付箋をここに持つ。
-- 予告が消えたら一緒に消す（advance-notice.ts の clearAdvanceNotice）。
CREATE TABLE runoff_candidates (
  note_id TEXT PRIMARY KEY
);

-- 決選投票の前の回の票の数。決選投票をしても前の結果を消さずに見せるために残す。
-- 付箋ごとに、票が入った最後の回の数を持つ（誰が入れたかは持たない）。
CREATE TABLE note_previous_votes (
  note_id TEXT PRIMARY KEY,
  subjective INTEGER NOT NULL CHECK (subjective >= 0),
  objective INTEGER NOT NULL CHECK (objective >= 0)
);
