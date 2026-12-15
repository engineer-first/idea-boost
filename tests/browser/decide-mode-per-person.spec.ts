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

// 負荷の高い時の接続・読み込み直しを待てる長さ。
const WAIT = { timeout: 15_000 };
// 決定のステップの下の、はんこを手に取る台（通常・決定・除外）。
const modeTray = (page: Page) => page.getByRole("group", { name: "モード" });
const modeBar = (page: Page) => page.locator("[data-adopt-mode]");
const enterDecide = (page: Page) =>
  modeTray(page).getByRole("button", { name: "決定", exact: true });
const cancelDecide = (page: Page) =>
  modeTray(page).getByRole("button", { name: "通常", exact: true });
const clearDecision = (page: Page) =>
  page.getByRole("button", { name: "確定を取り消す", exact: true }).first();

// 盤面で決まった付箋（上部の「決定した課題」などの控えは数えない）。
const decided = (page: Page) =>
  page.locator(
    '[data-slot="sticky-note"][data-decided][data-decision-presentation="board"]',
  );

async function expectDecideMode(page: Page): Promise<void> {
  await expect.poll(() => modeBar(page).count(), WAIT).toBe(1);
  expect(await page.locator("[data-adopt-target]").count()).toBeGreaterThan(0);
}
async function expectNormalMode(page: Page): Promise<void> {
  await expect.poll(() => modeBar(page).count(), WAIT).toBe(0);
  expect(await page.locator("[data-adopt-target]").count()).toBe(0);
}

// 「決定する」モードは人ごと（2026-12-15 のオーナーの指摘）。実 RoomDO と別々の認証の接続で、
// 1 人がモードを切り替えても・候補を見ても、もう 1 人の画面は変わらず、決定だけが両方に出ることを確かめる。
// Storybook の 2 クライアントの story は通信を通らないので、この保証の代わりにしない。
describe.skipIf(!app)("決定するモードは人ごと（2 人のルーム）", () => {
  test.each(["1-5", "2-4", "3-5"])(
    "%s：1 人がモードを切り替えても、もう 1 人のモードは変わらず、決定は両方に出る",
    async (checkpoint) => {
      const browser = await chromium.launch();
      try {
        const owner = await browser.newPage({
          viewport: { width: 1280, height: 720 },
        });
        const member = await browser.newPage({
          viewport: { width: 1280, height: 720 },
        });
        owner.setDefaultTimeout(10_000);
        member.setDefaultTimeout(10_000);
        await login(owner, "owner@example.test");
        await login(member, "member@example.test");
        const [response] = await Promise.all([
          owner.waitForResponse(
            (response) =>
              response.url().endsWith("/api/verification/rooms") &&
              response.request().method() === "POST",
          ),
          owner
            .getByRole("button", { name: new RegExp(`^${checkpoint} `) })
            .click(),
        ]);
        const room = (await response.json()) as { roomId: string };
        for (const page of [owner, member]) {
          await page.goto(`${app}/rooms/${room.roomId}`);
          await page.getByTestId("board-canvas").waitFor();
          // 初めて開いたステップでは進め方の案内が開く（一度見た人には開かない）。開いたら閉じてから操作する。
          const guide = page.getByRole("dialog");
          const guideOpened = await guide
            .waitFor({ timeout: 3_000 })
            .then(() => true)
            .catch(() => false);
          if (guideOpened) {
            await page.keyboard.press("Escape");
            await guide.waitFor({ state: "detached" });
          }
        }

        // ステップに入った時点では、2 人とも決定するモード。
        await expectDecideMode(owner);
        await expectDecideMode(member);
        // 押し方のヒントは、下の段にも、はんこの横にも出さない。
        expect(await owner.getByText("押してください").count()).toBe(0);

        // member が普通のモードへ切り替えても、owner は決定するモードのまま。
        await cancelDecide(member).click();
        await expectNormalMode(member);
        await expectDecideMode(owner);

        // owner が決定するモードで候補に乗せても、member の画面には何も出ない。
        const candidate = owner.locator("[data-adopt-target]").first();
        const box = await candidate.boundingBox();
        if (!box) throw new Error("候補が見つかりません。");
        await owner.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        const stamp = owner.getByTestId("decide-stamp-cursor");
        await stamp.locator(".decide-stamp-cursor-mark").waitFor();
        expect(await stamp.textContent()).toBe("決定");
        await expect
          .poll(() => owner.locator("[data-adoption-focused]").count(), WAIT)
          .toBe(1);
        // 見ている候補が届くなら届くだけの時間を置いてから、何も出ていないことを確かめる。
        await member.waitForTimeout(500);
        expect(await member.locator("[data-adoption-focused]").count()).toBe(0);
        expect(await member.getByTestId("decide-stamp-cursor").count()).toBe(0);
        await expectNormalMode(member);

        // member が決定するモードへ戻しても、owner のモードは変わらない。
        await enterDecide(member).click();
        await expectDecideMode(member);
        await expectDecideMode(owner);
        await cancelDecide(member).click();
        await expectNormalMode(member);

        // owner が決めると、決定は両方の画面に出る。
        await owner.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        for (const page of [owner, member])
          await expect
            .poll(() => decided(page).count(), WAIT)
            .toBeGreaterThan(0);

        // owner が取り消すと、owner は決定するモードで選び直せる。普通のモードを選んでいた member はそのまま。
        await clearDecision(owner).click();
        for (const page of [owner, member])
          await expect.poll(() => decided(page).count(), WAIT).toBe(0);
        await expectDecideMode(owner);
        await expectNormalMode(member);

        // 読み込み直すと、ステップに入った時と同じ決定するモードから始まる。
        await member.reload();
        await member.getByTestId("board-canvas").waitFor();
        await expectDecideMode(member);
        await expectDecideMode(owner);
      } finally {
        await browser.close();
      }
    },
    60_000,
  );
});
