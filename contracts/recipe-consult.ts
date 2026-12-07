// 開始待ちで「どんな場面？」を AI に相談し、流れの見本のカードを 2〜3 枚返してもらう。
// 返事は文章ではなく、見本の ID・短い理由・2軸の名前だけの形にする。費用を抑えるため
// 1 つの部屋で相談できるのは 2 回までで、結果は RoomDO に残して全員に見せる（ADR 0037）。
import { z } from "zod";
import { IdeaMapAxisLabelSchema } from "./idea-map-settings";
import { RoomRecipeIdSchema } from "./room-recipes";

export const RECIPE_CONSULT_LIMIT = 2;
export const RECIPE_CONSULT_SCENE_MAX_LENGTH = 80;
export const RECIPE_CONSULT_REASON_MAX_LENGTH = 60;

export const RecipeConsultSceneSchema = z
  .string()
  .trim()
  .min(1)
  .max(RECIPE_CONSULT_SCENE_MAX_LENGTH);

export const RecipeConsultCardSchema = z.strictObject({
  recipeId: RoomRecipeIdSchema,
  reason: z.string().trim().min(1).max(RECIPE_CONSULT_REASON_MAX_LENGTH),
  // 場面に合う 2軸マップの軸の名前。合うものがなければ null（いまの軸のまま）。
  axisLabels: z
    .strictObject({ y: IdeaMapAxisLabelSchema, x: IdeaMapAxisLabelSchema })
    .nullable(),
});
export type RecipeConsultCard = z.infer<typeof RecipeConsultCardSchema>;

export const RecipeConsultationSchema = z.strictObject({
  scene: RecipeConsultSceneSchema,
  cards: z.array(RecipeConsultCardSchema).min(1).max(3),
});
export type RecipeConsultation = z.infer<typeof RecipeConsultationSchema>;

// 部屋の相談の状態。remaining は残りの回数（失敗した相談も 1 回に数える）。
export const RecipeConsultStateSchema = z.strictObject({
  remaining: z.int().min(0).max(RECIPE_CONSULT_LIMIT),
  consultations: z.array(RecipeConsultationSchema).max(RECIPE_CONSULT_LIMIT),
});
export type RecipeConsultState = z.infer<typeof RecipeConsultStateSchema>;
