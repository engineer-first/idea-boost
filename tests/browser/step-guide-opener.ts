import type { Locator, Page } from "playwright";

// 進め方の入口。中央のステップバーが出る 900px 以上と、上の帯に同じステップの並びを出す
// スマホ縦（640px 未満。案 B）は今のステップ、640〜900px は左上の「進め方」。
const usesStepTrail = (width: number) => width >= 900 || width < 640;

export function stepGuideOpener(page: Page, width: number): Locator {
  if (usesStepTrail(width)) return page.getByTestId("phase-step-trail-guide");
  return page.getByRole("button", { name: "進め方", exact: true });
}

// 進め方を開く。
export async function openStepGuide(page: Page, width: number): Promise<void> {
  await stepGuideOpener(page, width).click();
}

// 全体の流れの入口。ステップの並びを出す幅はフェーズ名、640〜900px は左上の現在地カード。
export function flowOpener(page: Page, width: number): Locator {
  return usesStepTrail(width)
    ? page.getByTestId("phase-step-trail-phase")
    : page.getByTestId("board-location-trigger");
}
