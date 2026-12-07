// アイデアのフェーズの2軸マップの設定。開始待ちの間に参加者の誰でも変えられ
// （ADR 0025）、RoomDO が真実を持つ。何も変えていなければ、いまの
// 「価値 × 実現のしやすさ」と方眼の背景のまま。座標は軸の名前に関係なく 0〜100 で持つ。
import { z } from "zod";

export const IDEA_MAP_AXIS_LABEL_MAX_LENGTH = 12;

export const IdeaMapAxisLabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(IDEA_MAP_AXIS_LABEL_MAX_LENGTH);

// grid: 方眼と中央の十字（いまの見た目）、cross: 中央の十字だけ、plain: 線なし。
export const IdeaMapBackgroundSchema = z.enum(["grid", "cross", "plain"]);
export type IdeaMapBackground = z.infer<typeof IdeaMapBackgroundSchema>;

export const IdeaMapSettingsSchema = z.strictObject({
  // null は既定の軸（縦：価値、横：実現のしやすさ）。画面の言語に合わせて出す。
  axisLabels: z
    .strictObject({ y: IdeaMapAxisLabelSchema, x: IdeaMapAxisLabelSchema })
    .nullable(),
  background: IdeaMapBackgroundSchema,
});
export type IdeaMapSettings = z.infer<typeof IdeaMapSettingsSchema>;

export const DEFAULT_IDEA_MAP_SETTINGS: IdeaMapSettings = {
  axisLabels: null,
  background: "grid",
};
