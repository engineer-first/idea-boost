// 続きのキャンバスの盤面から、PRD の「画面と流れ」へ持ち込む材料を読む（ADR 0052）。
// 画面は番号で書き、貼った人・発表した人の名前と ID は返さない。
import type {
  PrdBoardMaterials,
  PrdBoardScreen,
} from "../../contracts/prd-board-materials";
import { getInvestmentResult } from "./free-investment";

type ScreenRow = {
  id: string;
  seq: number;
  kind: string;
  body: ArrayBuffer;
};

export function readPrdBoardMaterials(sql: SqlStorage): PrdBoardMaterials {
  const rows = sql
    .exec<ScreenRow>(
      "SELECT id, seq, kind, body FROM board_images WHERE deleted_at IS NULL ORDER BY seq",
    )
    .toArray();
  const numberOf = new Map(rows.map((row) => [row.id, row.seq]));
  const screens = rows.map((row): PrdBoardScreen => {
    if (row.kind !== "code") return { number: row.seq, kind: "image" };
    const summary = new TextDecoder().decode(row.body).trim();
    return summary
      ? { number: row.seq, kind: "code", summary }
      : { number: row.seq, kind: "code" };
  });
  const result = getInvestmentResult(sql);
  return {
    screens,
    investment: result
      ? {
          budget: result.budget,
          totals: result.totals.map((total) => ({
            order: total.turnIndex + 1,
            screens: total.imageIds.flatMap((id) => {
              const number = numberOf.get(id);
              return number === undefined ? [] : [number];
            }),
            amount: total.amount,
          })),
        }
      : null,
  };
}
