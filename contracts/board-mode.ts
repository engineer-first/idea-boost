import { z } from "zod";

// ルームの進め方。flow は 3 フェーズの流れに沿って進め、free はフリーボード
// （書いた付箋がすぐ全員の板に出る白板）で進める。開始待ちの間だけ、中の参加者なら誰でも選べる。
export const BoardModeSchema = z.enum(["flow", "free"]);
export type BoardMode = z.infer<typeof BoardModeSchema>;
export const DEFAULT_BOARD_MODE: BoardMode = "flow";
