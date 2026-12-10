import {
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
} from "../../contracts/board-features";

// 機能の行が無いルーム（作ったばかり・旧ルーム）は既定のとおりに使える。
// 手元に置く動き（hold）と枝（branch）は、ペンしか知らない古い画面が止まらないよう、切ったときだけ送る。
export function getBoardFeatures(sql: SqlStorage): BoardFeatures {
  const row = sql
    .exec<{
      pen: number;
      hold: number;
      branch: number;
      grouping: number;
      auto_layout: number;
      grouping_editable: number;
    }>(
      "SELECT pen, hold, branch, grouping, auto_layout, grouping_editable FROM board_features WHERE id = 1",
    )
    .toArray()[0];
  if (!row) return DEFAULT_BOARD_FEATURES;
  // 既定で使う機能（hold・branch）は、切ったときだけ false を入れる。
  return {
    pen: row.pen === 1,
    ...(row.hold === 1 ? {} : { hold: false }),
    ...(row.branch === 1 ? {} : { branch: false }),
    ...(row.grouping === 1 ? {} : { grouping: false }),
    // 自動で並べるのは逆に、入れたときだけ true を入れる（前からあるルームの行は 0 のまま）。
    ...(row.auto_layout === 1 ? { autoLayout: true } : {}),
    ...(row.grouping_editable === 1 ? {} : { groupingEditable: false }),
  };
}
