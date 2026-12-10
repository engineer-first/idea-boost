import { z } from "zod";
import {
  BOARD_CODE_SUMMARY_MAX,
  BOARD_IMAGE_LIMIT,
  BoardImageKindSchema,
} from "./board-image";
import { CASE_MAX, FreeInvestmentBudgetSchema } from "./free-investment";

/**
 * 続きのキャンバスの盤面から PRD の「画面と流れ」へ持ち込む材料（ADR 0052）。
 * 画面は板の番号（「画面 1」…）で書き、貼った人・発表した人の名前と ID は持たない。
 * 投資の結果は次の発表を始めると消えるので、読んだ時点の写しとして扱う。
 */
export const PrdBoardScreenSchema = z.object({
  number: z.int().min(1),
  kind: BoardImageKindSchema,
  /** コードの画面の要約。画像の画面には無い。 */
  summary: z.string().min(1).max(BOARD_CODE_SUMMARY_MAX).optional(),
});
export type PrdBoardScreen = z.infer<typeof PrdBoardScreenSchema>;

export const PrdBoardInvestmentTotalSchema = z.object({
  /** 発表の順番（1 から）。 */
  order: z.int().min(1),
  /** その発表の画面の番号。消した画面は入れない。 */
  screens: z.array(z.int().min(1)).max(CASE_MAX),
  amount: z.int().nonnegative(),
});
export type PrdBoardInvestmentTotal = z.infer<
  typeof PrdBoardInvestmentTotalSchema
>;

export const PrdBoardMaterialsSchema = z.object({
  screens: z.array(PrdBoardScreenSchema).max(BOARD_IMAGE_LIMIT),
  /** 締め切った投資の合計。締め切っていない・次の発表で消えたときは null。 */
  investment: z
    .object({
      budget: FreeInvestmentBudgetSchema,
      totals: z.array(PrdBoardInvestmentTotalSchema).max(CASE_MAX),
    })
    .nullable(),
});
export type PrdBoardMaterials = z.infer<typeof PrdBoardMaterialsSchema>;
