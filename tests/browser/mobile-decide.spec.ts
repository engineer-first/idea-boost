import { mkdir } from "node:fs/promises";
import { type Browser, chromium, type Page } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";
import { includeMobile } from "./viewports";

// スマホ縦の決定ステップ（案 B）。PC と同じく、候補を 1 回タップすると決まり、
// 決めた付箋のはんこをもう 1 回タップすると取り消せる。シートも確定済みの帯も出さない。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/mobile-decide";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  await mkdir(output, { recursive: true });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});
afterEach(async () => {
  await page?.context().close();
});

// 全サイズがスマホ幅なので、スマホ幅を回さない実行では空の suite にせず skip として残す。
describe.skipIf(!includeMobile).each([
  [390, 844],
  [402, 874],
])("%i×%i", (width, height) => {
  beforeEach(async () => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
  });

  test("候補を 1 回タップすると決まり、はんこをタップすると取り消して選び直せる", async () => {
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--decide-on-phone&viewMode=story`,
    );
    await page.getByTestId("phase-loop-hud").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.locator("[data-adopt-mode]").waitFor();
    // 画面の中で、ほかの部品に隠れていない候補を、除く 1 枚以外から探す。
    const visibleTarget = (skip: string) =>
      page.evaluate((skip) => {
        for (const target of document.querySelectorAll<HTMLElement>(
          "[data-adopt-target]",
        )) {
          const label = target.getAttribute("aria-label") ?? "";
          if (label === skip) continue;
          const r = target.getBoundingClientRect();
          // 決めると付箋が広がり、はんこが付箋の角の外に出るので、画面の内側に余白を残した付箋を選ぶ。
          if (r.left < 40 || r.right > innerWidth - 40) continue;
          for (const [fx, fy] of [
            [0.5, 0.3],
            [0.5, 0.6],
            [0.2, 0.85],
          ]) {
            const x = r.x + r.width * fx;
            const y = r.y + r.height * fy;
            if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
            if (document.elementFromPoint(x, y) === target)
              return { x, y, label };
          }
        }
        return null;
      }, skip);
    const first = await visibleTarget("");
    expect(first, "押せる候補").not.toBeNull();
    if (!first) return;
    await page.touchscreen.tap(first.x, first.y);

    // 1 回で決まる。シート・確定済みの帯は出さない。
    const stamp = page.getByRole("button", {
      name: "決定のはんこ（確定を取り消す）",
    });
    await stamp.waitFor();
    expect(await page.getByRole("dialog").count()).toBe(0);
    expect(
      await page
        .getByRole("region", { name: "採用する付箋の確定状態" })
        .count(),
    ).toBe(0);
    await page.screenshot({ path: `${output}/${width}-decided.png` });

    // はんこをもう 1 回タップすると取り消し、決定するモードへ戻る。
    // はんこは盤面の層の中にあり、盤面が収まり直す間は動くので、見えている位置を指で押す。
    let stampBox = await stamp.boundingBox();
    await expect
      .poll(async () => {
        const previous = stampBox;
        stampBox = await stamp.boundingBox();
        return JSON.stringify(previous) === JSON.stringify(stampBox);
      })
      .toBe(true);
    if (!stampBox) throw new Error("はんこが見えません");
    await page.touchscreen.tap(
      stampBox.x + stampBox.width / 2,
      stampBox.y + stampBox.height / 2,
    );
    await page.locator("[data-adopt-mode]").waitFor();
    expect(await stamp.count()).toBe(0);

    // 別の候補も 1 回のタップで決まる。
    const second = await visibleTarget(first.label);
    expect(second, "選び直せる候補").not.toBeNull();
    if (!second) return;
    await page.touchscreen.tap(second.x, second.y);
    await stamp.waitFor();
    expect(await page.getByRole("dialog").count()).toBe(0);
  });
});
