import {
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
} from "../../contracts/board-features";

// 機能の行が無いルーム（作ったばかり・旧ルーム）は既定のとおりに使える。
// ペン・置き場所を選ぶ・枝はいつも使う。前に切って保存した列（pen・hold・branch）は読まない。
export function getBoardFeatures(sql: SqlStorage): BoardFeatures {
  const row = sql
    .exec<{
      grouping: number;
      auto_layout: number;
      grouping_editable: number;
    }>(
      "SELECT grouping, auto_layout, grouping_editable FROM board_features WHERE id = 1",
    )
    .toArray()[0];
  if (!row) return DEFAULT_BOARD_FEATURES;
  // 既定で使う機能は、切ったときだけ false を入れる。
  return {
    ...DEFAULT_BOARD_FEATURES,
    ...(row.grouping === 1 ? {} : { grouping: false }),
    // 自動で並べるのは逆に、入れたときだけ true を入れる（前からあるルームの行は 0 のまま）。
    ...(row.auto_layout === 1 ? { autoLayout: true } : {}),
    ...(row.grouping_editable === 1 ? {} : { groupingEditable: false }),
  };
}
