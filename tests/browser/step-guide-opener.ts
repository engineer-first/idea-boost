import type { Locator, Page } from "playwright";

// 進め方の入口。中央のステップバーが出る 900px 以上は今のステップ、640〜900px は左上の「進め方」。
// スマホ縦（640px 未満）は、現在地の右の「ヒントと進め方」（押すとシートから進め方を開く）。
export function stepGuideOpener(page: Page, width: number): Locator {
  if (width >= 900) return page.getByTestId("phase-step-trail-guide");
  if (width < 640)
    return page.getByRole("button", { name: "ヒントと進め方", exact: true });
  return page.getByRole("button", { name: "進め方", exact: true });
}

// 進め方を開く。スマホ縦はヒントのシートを開いてから「進め方を見る」を押す。
export async function openStepGuide(page: Page, width: number): Promise<void> {
  await stepGuideOpener(page, width).click();
  if (width < 640)
    await page
      .getByRole("dialog", { name: "ヒント" })
      .getByRole("button", { name: "進め方を見る" })
      .click();
}

// 全体の流れの入口。900px 以上は中央のステップバーのフェーズ名、狭い幅は左上の現在地カード。
export function flowOpener(page: Page, width: number): Locator {
  return width >= 900
    ? page.getByTestId("phase-step-trail-phase")
    : page.getByTestId("board-location-trigger");
}
