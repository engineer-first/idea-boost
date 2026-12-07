import {
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
} from "../../contracts/board-features";

// 機能の行が無いルーム（作ったばかり・旧ルーム）は既定のとおりに使える。
export function getBoardFeatures(sql: SqlStorage): BoardFeatures {
  const row = sql
    .exec<{ pen: number }>("SELECT pen FROM board_features WHERE id = 1")
    .toArray()[0];
  return row ? { pen: row.pen === 1 } : DEFAULT_BOARD_FEATURES;
}
