import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

// PRD の入力欄（CodeMirror と Yjs）は、実ブラウザの入力でしか文字の届き方とカーソルの描き方が分からない。
// サーバーの代わりに手元で 2 人の文書をつないだ story で確かめる。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const story = (id: string) =>
  `${origin}/iframe.html?id=room-outcomeprdview--${id}&viewMode=story`;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  await vi.waitFor(
    async () => {
      const response = await fetch(`${origin}/index.json`);
      expect(response.ok).toBe(true);
      await response.arrayBuffer();
    },
    { timeout: 90_000, interval: 1000 },
  );
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
});
afterAll(async () => {
  await page?.close();
  await browser?.close();
});

function editor(side: "me" | "other", section: string) {
  return page
    .getByTestId(side)
    .getByRole("group", { name: section })
    .getByRole("textbox");
}

test("片方が打った文字がもう片方の同じ節に出て、打った人のカーソルが名前つきで見える", async () => {
  await page.goto(story("two-people"));
  const mine = editor("me", "課題");
  await mine.waitFor();
  await mine.click();
  await page.keyboard.press("End");
  await page.keyboard.type("（田中が追記）");
  await vi.waitFor(
    async () =>
      expect(await editor("other", "課題").textContent()).toContain(
        "（田中が追記）",
      ),
    { timeout: 5000 },
  );
  const caret = page.getByTestId("other").locator(".cm-ySelectionInfo");
  await vi.waitFor(async () => expect(await caret.textContent()).toBe("田中"), {
    timeout: 5000,
  });
  // 名前の札は触れなくても常に出す（既定では触れたときだけ出る）。
  await expect(
    caret.evaluate((element) => getComputedStyle(element).opacity),
  ).resolves.toBe("1");
});

test("空の節は「書く」で開いてすぐ打て、AI が書いた節は人が書き足すと AI の印が外れる", async () => {
  await page.goto(story("default"));
  const users = page.getByRole("group", { name: "使う人" });
  await users.getByRole("button", { name: "使う人を書く" }).click();
  await page.keyboard.type("通勤する人");
  await expect(users.getByRole("textbox").textContent()).resolves.toBe(
    "通勤する人",
  );
  const solution = page.getByRole("group", { name: "解決策" });
  await expect(solution.getByText("AI が書きました").isVisible()).resolves.toBe(
    true,
  );
  await solution.getByRole("textbox").click();
  await page.keyboard.type("！");
  await vi.waitFor(async () =>
    expect(await solution.getByText("AI が書きました").count()).toBe(0),
  );
});

test("スマホ縦（390px）でも横にはみ出さず、触って開いた節に打てる", async () => {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await phone.goto(story("with-peer"));
    const users = phone.getByRole("group", { name: "使う人" });
    await users.getByRole("button", { name: "使う人を書く" }).tap();
    await phone.keyboard.type("通勤する人");
    await expect(users.getByRole("textbox").textContent()).resolves.toBe(
      "通勤する人",
    );
    await expect(
      phone.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).resolves.toBe(true);
  } finally {
    await phone.close();
  }
});
