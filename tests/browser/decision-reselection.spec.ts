import { mkdir } from "node:fs/promises";
import { type Browser, chromium, type Page } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import { boxOf } from "./geometry";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/decision-reselection";
const cases = [
  { phase: "1-5", story: "decision-reselection", label: "付箋" },
  { phase: "2-4", story: "hmw-decision-reselection", label: "問い" },
  { phase: "3-5", story: "idea-decision-reselection", label: "アイデア" },
];
let browser: Browser;
let page: Page;

beforeAll(async () => {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch();
});
beforeEach(async () => {
  page = await browser.newPage({ reducedMotion: "reduce" });
});
afterEach(async () => {
  await page?.close();
});
afterAll(async () => {
  await browser?.close();
});

for (const width of widths(1280, 375)) {
  for (const { phase, story, label } of cases) {
    test(`${width}px ${phase}: 確定を取り消して別候補を選び直せる`, async () => {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
      );
      await page.getByTestId("phase-loop-hud").waitFor();
      await page.evaluate(() => document.fonts.ready);
      const cancel = page.getByRole("button", {
        name: "確定を取り消す",
        exact: true,
      });
      expect(
        await cancel.evaluate((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.x >= 0 &&
            r.y >= 0 &&
            r.right <= innerWidth &&
            r.bottom <= innerHeight &&
            e.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          );
        }),
      ).toBe(true);
      await page.screenshot({
        path: `${output}/${phase}-${width}-decided.png`,
      });
      await cancel.click();
      // 取り消した後は決定するモードに入り直し、入口を押さずに選び直せる。
      await page.locator("[data-adopt-mode]").waitFor();
      expect(await cancel.count()).toBe(0);
      const complete = page.getByRole("button", {
        name: "完了して成果を表示",
        exact: true,
      });
      // 最終ステップは採用取消後も位置を保ち、未決定のまま完了させない。
      // 待ちの理由の文は出さず、同じ名前のまま押せない形にする。
      if (phase === "3-5") expect(await complete.isDisabled()).toBe(true);
      else expect(await complete.count()).toBe(0);
      await page.screenshot({
        path: `${output}/${phase}-${width}-cleared.png`,
      });
      const candidate = page
        .getByRole("button", { name: new RegExp(`採用する${label}:`) })
        .nth(1);
      const content = (await candidate.getAttribute("aria-label"))?.split(
        ": ",
      )[1];
      if (!content) throw new Error("再採用する候補がありません");
      await candidate.press("Enter");
      // スマホ縦は候補を押すと下のシートが開き、シートの中で決める（G1）。
      if (width < 640)
        await page
          .getByRole("dialog", { name: `採用する${label}` })
          .getByRole("button", { name: "これに決める" })
          .click();
      await cancel.waitFor();
      const decision = page.getByRole("region", {
        name: `採用する${label}の確定状態`,
      });
      expect(await decision.textContent()).toContain(content);
      expect(await page.locator("[data-adopt-target]").count()).toBe(0);
      if (phase === "3-5") {
        expect(await complete.isEnabled()).toBe(true);
        await complete.click();
        await page.getByRole("alertdialog").waitFor();
        await page
          .getByRole("button", { name: "キャンセル", exact: true })
          .click();
        expect(await decision.textContent()).toContain(content);
      }
      await page.screenshot({
        path: `${output}/${phase}-${width}-reselected.png`,
      });
    });
  }
}

for (const width of widths(1280, 820, 390)) {
  test(`${width}px: 決めた内容が長くても、確定済みの帯が画面に収まる`, async () => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--decided-long-content&viewMode=story`,
    );
    await page.getByTestId("phase-loop-hud").waitFor();
    await page.evaluate(() => document.fonts.ready);
    const bar = page.getByRole("region", { name: "採用する付箋の確定状態" });
    const content = bar.getByTitle("授業のグループワークで", { exact: false });
    const undo = bar.getByRole("button", { name: "確定を取り消す" });
    await page.screenshot({ path: `${output}/long-${width}.png` });
    const barBox = await boxOf(bar);
    expect(barBox.x).toBeGreaterThanOrEqual(0);
    expect(barBox.x + barBox.width).toBeLessThanOrEqual(width);
    // 本文は潰れず、書き出しが読める幅を残す。
    expect((await boxOf(content)).width).toBeGreaterThanOrEqual(100);
    const undoBox = await boxOf(undo);
    expect(undoBox.x + undoBox.width).toBeLessThanOrEqual(
      barBox.x + barBox.width,
    );
    // ほかの部品に隠れず、実際に押せる。
    await undo.click({ trial: true });
  });
}
