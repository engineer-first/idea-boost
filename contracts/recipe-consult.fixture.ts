import type { RecipeConsultation } from "./recipe-consult";

// 開始待ちの「AI に相談」の返事の見本。spec と stories で共有する。
export const recipeConsultationFixture: RecipeConsultation = {
  scene: "高校の授業",
  cards: [
    {
      recipeId: "quick",
      reason: "1コマで決めきれる",
      axisLabels: { y: "面白さ", x: "準備の軽さ" },
    },
    { recipeId: "express", reason: "残り15分で", axisLabels: null },
  ],
};
