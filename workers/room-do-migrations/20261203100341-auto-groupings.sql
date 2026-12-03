-- 整理のステップの「AI でグループ分け」の計算結果と、AI を呼んだ回数。
-- 同じ付箋の集合では計算し直さず、ルームの削除で消す（completed-rooms の消去対象）。
CREATE TABLE auto_groupings (
 cache_key TEXT PRIMARY KEY,
 value_json TEXT NOT NULL
);
