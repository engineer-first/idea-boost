import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { byViewport, includeMobile } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  // 折りたたみを開いたことはブラウザに残る。毎回閉じた状態から始める。
  await page.addInitScript(() =>
    window.localStorage.removeItem("ib:outcome-tools-open"),
  );
});
afterAll(async () => {
  await page?.close();
  await browser?.close();
});

/** 成果の画面を開き、文書の下に折りたたんだ「次の一歩と検証の道具」を開く。 */
async function openOutcomeTools(): Promise<void> {
  await page.goto(
    `${origin}/iframe.html?id=room-outcomereflectioncontainer--outcome-page&viewMode=story`,
  );
  await page.getByText("次の一歩と検証の道具", { exact: true }).click();
}

async function createStudy(): Promise<void> {
  await page
    .getByRole("button", { name: "調査の手順を作る", exact: true })
    .click();
  await page
    .getByRole("textbox", {
      name: "誰の困りごとを調べたいですか？",
      exact: true,
    })
    .fill("空きコマに勉強仲間を探す学生");
  await page
    .getByRole("button", { name: "補足して手順を作る", exact: true })
    .click();
  await page
    .getByRole("button", { name: "共通の手順を更新する", exact: true })
    .click();
  await page.getByRole("article", { name: "調査の手順" }).waitFor();
}

test.each(byViewport({ width: 1280, height: 800 }))(
  "$width pxで最初の画面から調査へ進め、手順送りと戻る操作で現在地へフォーカスする",
  async (viewport) => {
    await page.setViewportSize(viewport);
    await openOutcomeTools();
    const entry = page.getByRole("button", {
      name: "AI で調査の手順を作る",
      exact: true,
    });
    await entry.waitFor();
    // 折りたたみを開いて操作へ移ると、実アプリの上部ヘッダー69pxを除いても操作が収まる。
    await entry.evaluate((element) =>
      element.scrollIntoView({ block: "center" }),
    );
    const bounds = await entry.boundingBox();
    expect(bounds).not.toBeNull();
    expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBeLessThanOrEqual(
      viewport.height - 69,
    );
    const outcome = page.getByTestId("room-outcome-view");
    expect(
      await outcome.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    await entry.click();

    expect(
      await page
        .getByRole("heading", { name: "ニーズ調査の準備" })
        .evaluate((element) => element === document.activeElement),
    ).toBe(true);
    await createStudy();
    await page.getByRole("button", { name: "次へ", exact: true }).click();
    const heading = page
      .getByRole("article", { name: "調査の手順" })
      .getByRole("heading");
    expect(
      await heading.evaluate((element) => element === document.activeElement),
    ).toBe(true);
    const stepBounds = await heading.boundingBox();
    expect(stepBounds?.y).toBeGreaterThanOrEqual(0);
    expect(
      (stepBounds?.y ?? 0) + (stepBounds?.height ?? 0),
    ).toBeLessThanOrEqual(viewport.height - 69);
    await page.getByRole("button", { name: "次のアクションに戻る" }).click();
    expect(
      await entry.evaluate((element) => element === document.activeElement),
    ).toBe(true);
    await page.getByRole("button", { name: "ほかの AI で形にする" }).click();
    await page.getByRole("link", { name: /^Perplexity で開く/ }).waitFor();
    const promptText = page.getByRole("textbox", { name: "AI に渡す文" });
    const showPrompt = page.getByText("渡す文を確認", { exact: true });
    expect(await showPrompt.count()).toBe(1);
    expect(await promptText.isVisible()).toBe(false);
    await showPrompt.click();
    expect(await promptText.isVisible()).toBe(true);
    expect(await promptText.inputValue()).toContain("出典URL");
    expect(
      await outcome.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
  },
);

test.skipIf(!includeMobile)(
  "動きを減らす設定でも手順を切り替えられ、内容を動かさない",
  async () => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 375, height: 812 });
    await openOutcomeTools();
    await page.getByRole("button", { name: "AI で調査の手順を作る" }).click();
    await createStudy();
    const article = page.getByRole("article", { name: "調査の手順" });
    await page.getByRole("button", { name: "次へ", exact: true }).click();
    expect(
      await article.evaluate(
        (element) => getComputedStyle(element).animationName,
      ),
    ).toBe("none");
    expect(
      await article
        .getByRole("progressbar")
        .locator("span")
        .evaluate((element) => getComputedStyle(element).transitionDuration),
    ).toBe("0s");
    expect(
      await article
        .getByRole("heading")
        .evaluate((element) => element === document.activeElement),
    ).toBe(true);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  },
);

test("キーボード操作で遷移した見出しにfocus-visibleの枠を表示する", async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openOutcomeTools();
  const entry = page.getByRole("button", {
    name: "AI で調査の手順を作る",
    exact: true,
  });
  await entry.waitFor();
  await entry.focus();
  await page.keyboard.press("Enter");
  const title = page.getByRole("heading", { name: "ニーズ調査の準備" });
  expect(
    await title.evaluate((element) => ({
      focused: element === document.activeElement,
      visible: element.matches(":focus-visible"),
      outlineStyle: getComputedStyle(element).outlineStyle,
      outlineWidth: getComputedStyle(element).outlineWidth,
    })),
  ).toMatchObject({
    focused: true,
    visible: true,
    outlineStyle: "solid",
  });
  await createStudy();
  const next = page.getByRole("button", { name: "次へ", exact: true });
  await next.focus();
  await page.keyboard.press("Enter");
  const stepTitle = page
    .getByRole("article", { name: "調査の手順" })
    .getByRole("heading");
  expect(
    await stepTitle.evaluate((element) => ({
      focused: element === document.activeElement,
      visible: element.matches(":focus-visible"),
      outlineStyle: getComputedStyle(element).outlineStyle,
    })),
  ).toMatchObject({
    focused: true,
    visible: true,
    outlineStyle: "solid",
  });
});

test("成果の画面は、読み上げ用の隠れた要素も含めて画面全体をはみ出させない", async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  // 次の一歩の欄には読み上げ用の隠れた要素（sr-only）が多い。成果の画面の外へはみ出すと、
  // 実アプリでは overflow: hidden の html が scrollIntoView・フォーカスで動き、
  // 「AI で調査の手順を作る」「ほかの AI で形にする」を押したときに上部ヘッダーが画面の外へ出る。
  await page.goto(
    `${origin}/iframe.html?id=room-outcomefollowthroughcontainer--outcome-page&viewMode=story`,
  );
  await page.getByText("次の一歩と検証の道具", { exact: true }).click();
  // 読み込み後はカード（「次の一歩カード」）も region になるので、欄は完全一致で指す。
  // 測るのはカードまで出そろってから。読み込み中に測ると、はみ出しを見逃す。
  await page
    .getByRole("region", { name: "次の一歩", exact: true })
    .and(page.locator('[aria-busy="false"]'))
    .waitFor();
  expect(
    await page.evaluate(() => {
      const root = document.scrollingElement ?? document.documentElement;
      return root.scrollHeight - root.clientHeight;
    }),
  ).toBeLessThanOrEqual(0);
});
