import { chromium, type Page } from "playwright";
import { describe, expect, test } from "vitest";

const app = process.env.AUTH_APP_TEST_URL;

async function login(page: Page, email: string): Promise<void> {
  await page.goto(`${app}/login?next=%2Fdev%2Fverify`);
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill("password");
  await page.getByRole("button", { name: "開発用ユーザーでログイン" }).click();
  await page.waitForURL(`${app}/dev/verify`);
}

async function prepare(actor: Page, peer: Page): Promise<void> {
  await actor.goto(`${app}/dev/verify`);
  const [response] = await Promise.all([
    actor.waitForResponse(
      (r) =>
        r.url().endsWith("/api/verification/rooms") &&
        r.request().method() === "POST",
    ),
    actor.getByRole("button", { name: /^1-3 / }).click(),
  ]);
  const created = (await response.json()) as { roomId: string };
  for (const page of [actor, peer]) {
    await page.goto(`${app}/rooms/${created.roomId}`);
    await page.getByTestId("board-canvas").waitFor();
    // 初めて開いた工程では進め方の案内が開くので、閉じてから操作する。
    const guide = page.getByRole("dialog");
    await guide.waitFor();
    await page.keyboard.press("Escape");
    await guide.waitFor({ state: "hidden" });
  }
}

async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const active = document.activeElement;
    if (!active || active === document.body) return "body";
    return (active.getAttribute("aria-label") ?? active.textContent ?? "")
      .trim()
      .slice(0, 20);
  });
}

// AUTH_APP_TEST_URL の専用 dev:verify だけを操作。2人が接続していると予告が出る。
describe.skipIf(!app)("予告の間のフォーカス", () => {
  test("キーボードで「次のステップへ」を押すと「まって！」へ移り、止めると「次のステップへ」へ戻る。ほかの人のフォーカスは動かさない", async () => {
    const browser = await chromium.launch();
    try {
      const actor = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        reducedMotion: "reduce",
      });
      const peer = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        reducedMotion: "reduce",
      });
      await login(actor, "owner@example.test");
      await login(peer, "member@example.test");
      await prepare(actor, peer);
      const next = actor.getByRole("button", {
        name: "次のステップへ",
        exact: true,
      });
      await expect.poll(() => next.isEnabled(), { timeout: 10_000 }).toBe(true);
      await next.focus();
      await actor.keyboard.press("Enter");
      await actor.getByTestId("advance-notice-band").waitFor();
      await peer.getByTestId("advance-notice-band").waitFor();
      await expect.poll(() => focusedName(actor)).toBe("まって！");
      expect(await focusedName(peer)).not.toBe("まって！");
      await actor.keyboard.press("Enter");
      await actor
        .getByTestId("advance-notice-band")
        .waitFor({ state: "hidden" });
      await expect.poll(() => focusedName(actor)).toMatch(/^次のステップへ/);
      expect(await actor.getByTestId("board-location-step").textContent()).toBe(
        "整理",
      );
    } finally {
      await browser.close();
    }
  }, 60_000);
});
