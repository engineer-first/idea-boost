// フリーボードで使う機能のオン・オフ。開始待ちでもその場でも、中の参加者なら誰でも切り替えられる。
// 切った機能は道具の列から外す。機能を足すときは、既定で使う（true）かを決めてここに足す。
import { z } from "zod";

export const BoardFeaturesSchema = z.strictObject({
  pen: z.boolean(),
});
export type BoardFeatures = z.infer<typeof BoardFeaturesSchema>;
export type BoardFeature = keyof BoardFeatures;

export const BOARD_FEATURE_NAMES = [
  "pen",
] as const satisfies readonly BoardFeature[];

export const DEFAULT_BOARD_FEATURES: BoardFeatures = { pen: true };

// 欠落（旧サーバー）は既定のとおりに使える。
export function isBoardFeatureOn(
  features: BoardFeatures | undefined,
  feature: BoardFeature,
): boolean {
  return (features ?? DEFAULT_BOARD_FEATURES)[feature];
}
