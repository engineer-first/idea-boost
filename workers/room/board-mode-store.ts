import {
  type BoardMode,
  BoardModeSchema,
  DEFAULT_BOARD_MODE,
} from "../../contracts/board-mode";

// 進め方の行が無いルーム（作ったばかり・旧ルーム）は流れに沿って進める。
export function getBoardMode(sql: SqlStorage): BoardMode {
  const row = sql.exec("SELECT mode FROM board_mode WHERE id = 1").toArray()[0];
  const parsed = BoardModeSchema.safeParse(row?.mode);
  return parsed.success ? parsed.data : DEFAULT_BOARD_MODE;
}
