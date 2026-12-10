import type { PrdBoardMaterials } from "./prd-board-materials";

/** 盤面に画像の画面とコードの画面があり、投資を 1 回締め切った材料。名前は持たない。 */
export function prdBoardMaterialsFixture(): PrdBoardMaterials {
  return {
    screens: [
      { number: 1, kind: "image" },
      { number: 2, kind: "code", summary: "見出し: 返却する" },
    ],
    investment: {
      budget: 20,
      totals: [{ order: 1, screens: [2], amount: 12 }],
    },
  };
}
