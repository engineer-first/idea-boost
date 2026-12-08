import {
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
} from "../../contracts/board-features";

// 機能の行が無いルーム（作ったばかり・旧ルーム）は既定のとおりに使える。
// 手元に置く動き（hold）は、ペンしか知らない古い画面が止まらないよう、切ったときだけ送る。
export function getBoardFeatures(sql: SqlStorage): BoardFeatures {
  const row = sql
    .exec<{
      pen: number;
      hold: number;
    }>("SELECT pen, hold FROM board_features WHERE id = 1")
    .toArray()[0];
  if (!row) return DEFAULT_BOARD_FEATURES;
  return row.hold === 1
    ? { pen: row.pen === 1 }
    : { pen: row.pen === 1, hold: false };
}
