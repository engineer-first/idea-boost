// 盤面の付箋の形。開始待ちで、中の参加者なら誰でも選べる。既定は付箋型。
// ふきだし型は文字の長さで幅が変わるが、盤面の配置・重なりの判定は付箋の大きさのまま使う。
import { z } from "zod";

export const NOTE_STYLES = ["sticky", "bubble"] as const;
export const NoteStyleSchema = z.enum(NOTE_STYLES);
export type NoteStyle = z.infer<typeof NoteStyleSchema>;

export const DEFAULT_NOTE_STYLE: NoteStyle = "sticky";
