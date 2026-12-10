// 続きのキャンバスの盤面から、PRD の「画面と流れ」へ写す材料（ADR 0052）。
// 画面は「画面 n」の番号で書き、貼った人・発表した人の名前は入れない。
import type { BoardImage } from "@/contracts/board-image";
import type { FreeInvestmentResult } from "@/contracts/free-investment";
import type {
  PrdBoardMaterials,
  PrdBoardScreen,
} from "@/contracts/prd-board-materials";

/** 写す要約の長さ。節の上限に収め、文書を要約で埋めない。 */
const SUMMARY_MAX = 120;

/** 板の画面と投資の結果から材料を作る。画面も結果も無ければ null。 */
export function boardMaterialsFromRoom(
  images: readonly BoardImage[],
  codeTexts: Readonly<Record<string, string | null | undefined>>,
  result: FreeInvestmentResult | null,
): PrdBoardMaterials | null {
  if (images.length === 0 && !result) return null;
  const numberOf = new Map(images.map((image) => [image.id, image.seq]));
  const screens = [...images]
    .sort((a, b) => a.seq - b.seq)
    .map((image): PrdBoardScreen => {
      const summary = image.kind === "code" ? codeTexts[image.id]?.trim() : "";
      return summary
        ? { number: image.seq, kind: image.kind, summary }
        : { number: image.seq, kind: image.kind };
    });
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

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

function oneLine(summary: string): string {
  const flat = summary.replace(/\s+/g, " ").trim();
  return flat.length > SUMMARY_MAX ? `${flat.slice(0, SUMMARY_MAX)}…` : flat;
}

/** 節の末尾に足す文字。押した時点の写しで、後で盤面が変わっても書き換えない。 */
export function prdBoardMaterialsText(
  materials: PrdBoardMaterials,
  t: Translate,
): string {
  const lines: string[] = [];
  if (materials.screens.length > 0) {
    lines.push(t("screensHeading"));
    for (const screen of materials.screens)
      lines.push(
        screen.summary
          ? `- ${t("code", { number: screen.number, summary: oneLine(screen.summary) })}`
          : `- ${t(screen.kind === "code" ? "codeOnly" : "image", { number: screen.number })}`,
      );
  }
  if (materials.investment) {
    lines.push(t("investmentHeading", { budget: materials.investment.budget }));
    for (const total of materials.investment.totals)
      lines.push(
        total.screens.length > 0
          ? `- ${t("total", { order: total.order, screens: total.screens.join("・"), amount: total.amount })}`
          : `- ${t("totalNoScreens", { order: total.order, amount: total.amount })}`,
      );
  }
  return lines.join("\n");
}
