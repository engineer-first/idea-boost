import { type Browser, chromium, type Page } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import { includeMobile, widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
beforeEach(async () => {
  page = await browser.newPage();
});
afterEach(async () => {
  await page.close();
});
afterAll(async () => {
  await browser.close();
});

for (const width of widths(390, 1440)) {
  for (const terminal of [
    { story: "auth-required", label: "再読み込み", href: null },
    { story: "unavailable", label: "ホームへ戻る", href: "/home" },
  ]) {
    test(`停止後も文章をコピーでき、${terminal.label}へ到達できる (${width}px)`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"]);
      const storyUrl = `${origin}/iframe.html?id=room-roomboardlayout--${terminal.story}-with-draft&viewMode=story`;
      // 戻り先未指定の story では、現在の URL へ再読み込みする。
      const expectedHref = terminal.href ?? storyUrl;
      await page.goto(storyUrl);
      const entry = page.getByRole("link", { name: terminal.label });
      await entry.waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (
        width >= 640 &&
        (await page
          .getByTestId("private-notes-toolbar")
          .getAttribute("data-presentation")) !== "workspace"
      ) {
        const notice = await page
          .getByTestId("board-connection-status")
          .boundingBox();
        const notes = await page
          .getByTestId("private-notes-toolbar")
          .boundingBox();

        expect(
          notes?.y,
          "停止案内がマイ付箋一覧を覆わない",
        ).toBeGreaterThanOrEqual(
          (notice?.y ?? Infinity) + (notice?.height ?? 0),
        );
      }
      await page.getByRole("button", { name: "確認・コピー" }).click();
      const draft = page.getByRole("textbox", { name: "未反映の文章 1" });
      const text = await draft.inputValue();
      await page.getByRole("button", { name: "コピー", exact: true }).click();
      await page.getByRole("status", { name: "コピー結果" }).waitFor();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        text,
      );
      await page.getByRole("button", { name: "閉じる", exact: true }).click();
      await page.getByRole("button", { name: "確認・コピー" }).click();
      expect(await draft.inputValue()).toBe(text);
      await entry.scrollIntoViewIfNeeded();
      await entry.focus();
      expect(
        await entry.evaluate((element) => document.activeElement === element),
      ).toBe(true);
      expect(
        await entry.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const target = document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          );
          return target !== null && element.contains(target);
        }),
      ).toBe(true);
      expect(await entry.getAttribute("href")).toBe(expectedHref);
      await Promise.all([page.waitForEvent("load"), entry.press("Enter")]);
      await page.waitForURL(new URL(expectedHref, origin).href);
    });
  }
}

for (const width of widths(390, 1440)) {
  test(`長文をコピーし、復旧UIを閉じて再表示できる (${width}px)`, async () => {
    await page.setViewportSize({ width, height: 844 });
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(
      `${origin}/iframe.html?id=notes-notedraftrecovery--multiple-long-drafts&viewMode=story`,
    );
    await page.getByRole("button", { name: "確認・コピー" }).click();
    const second = page.getByRole("textbox", {
      name: "未反映の文章 2",
      exact: true,
    });
    await second.scrollIntoViewIfNeeded();
    const text = await second.inputValue();
    const copy = page
      .getByRole("button", { name: "コピー", exact: true })
      .nth(1);
    await copy.click();
    await page.getByRole("status", { name: "コピー結果" }).waitFor();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      text,
    );
    const box = await copy.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    expect(await page.getByRole("textbox").count()).toBe(0);
    await page.getByRole("button", { name: "確認・コピー" }).press("Enter");
    expect(await second.inputValue()).toBe(text);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  });
}

test("クリップボード拒否時は全文を選択して手動回収できる", async () => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          throw new Error("denied");
        },
      },
    });
  });
  await page.goto(
    `${origin}/iframe.html?id=notes-notedraftrecovery--conflict&viewMode=story`,
  );
  await page.getByRole("button", { name: "確認・コピー" }).click();
  await page.getByRole("button", { name: "コピー", exact: true }).click();
  await page.getByRole("alert").waitFor();
  expect(await page.getByRole("status", { name: "コピー結果" }).count()).toBe(
    0,
  );
  const text = page.getByRole("textbox", { name: "未反映の文章 1" });
  await text.focus();
  expect(
    await text.evaluate(
      (element: HTMLTextAreaElement) =>
        element.selectionEnd - element.selectionStart,
    ),
  ).toBe((await text.inputValue()).length);
});

test.skipIf(!includeMobile)(
  "390pxで復旧通知を閉じると通常の付箋操作に戻れる",
  async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      `${origin}/iframe.html?id=notes-notedraftrecovery--board-toolbar-reachability&viewMode=story`,
    );
    const ordinaryAction = page.getByRole("button", { name: "マイ付箋を開く" });
    await ordinaryAction.click({ timeout: 3000 });
    await page.getByRole("button", { name: "確認・コピー" }).click();
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    await ordinaryAction.click({ timeout: 3000 });
    await page.getByRole("button", { name: "確認・コピー" }).click();
    expect(await page.getByRole("textbox").inputValue()).toBe(
      "消さずに残した文章です。",
    );
  },
);

for (const width of widths(390, 640, 768, 900, 1024, 1280, 1440)) {
  for (const variant of ["layout", "view"] as const) {
    test(`接続待ちの案内は進行操作を覆わず、メニューへ到達できる (${width}px / ${variant})`, async () => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(
        `${origin}/iframe.html?id=${variant === "layout" ? "room-roomboardlayout--reconnecting" : "room-roomboardview--reconnecting"}&viewMode=story`,
      );
      const notice = page.getByTestId("board-connection-status");
      await notice.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const textVisibility = await notice.evaluate((element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const lines: { text: string; visible: boolean }[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            if (rect.width <= 0 || rect.height <= 0) continue;
            const top = document.elementFromPoint(
              rect.x + rect.width / 2,
              rect.y + rect.height / 2,
            );
            lines.push({
              text: node.textContent,
              visible: top !== null && element.contains(top),
            });
          }
        }
        return lines;
      });
      expect(textVisibility.length, "案内は1行に収まる").toBe(1);
      expect(textVisibility, "案内の各行が表示される").toEqual(
        textVisibility.map((line) => ({ ...line, visible: true })),
      );
      expect(await notice.textContent()).toContain("再接続中");
      const noticeBox = await notice.boundingBox();
      // スマホ縦は上の帯（ステップの並びと「→」）の下に案内を出し、「…」とは重ねない（案 B）。
      const controlsBox = await page
        .getByTestId(width < 640 ? "board-phone-step-bar" : "board-control-hud")
        .boundingBox();
      expect(noticeBox?.y).toBeGreaterThanOrEqual(
        (controlsBox?.y ?? Infinity) + (controlsBox?.height ?? 0),
      );
      if (width < 640) {
        const menuBox = await page
          .getByTestId("board-control-hud")
          .boundingBox();
        // 書くステップでは段を増やさず（下の欄を動かさない）、「…」の左に重ねずに出す。
        const menuIsBelow =
          (menuBox?.y ?? 0) >=
          (noticeBox?.y ?? Infinity) + (noticeBox?.height ?? 0);
        const menuIsRight =
          (menuBox?.x ?? 0) >=
          (noticeBox?.x ?? Infinity) + (noticeBox?.width ?? 0);
        expect(menuIsBelow || menuIsRight).toBe(true);
      }
      expect(noticeBox?.x).toBeGreaterThanOrEqual(0);
      expect(
        (noticeBox?.x ?? Infinity) + (noticeBox?.width ?? 0),
      ).toBeLessThanOrEqual(width);
      if (
        width >= 640 &&
        (await page
          .getByTestId("private-notes-toolbar")
          .getAttribute("data-presentation")) !== "workspace"
      ) {
        const privateNotesBox = await page
          .getByTestId("private-notes-toolbar")
          .boundingBox();
        expect(
          privateNotesBox?.y,
          "接続案内がマイ付箋一覧を覆わない",
        ).toBeGreaterThanOrEqual(
          (noticeBox?.y ?? Infinity) + (noticeBox?.height ?? 0),
        );
      }
      const contextBox = await page
        .getByTestId("board-context-column")
        .boundingBox();
      // スマホ縦の書くステップは、つながるまでの間だけヒントと札の 1 段の上に案内を重ねる。
      // 段を増やすと、つながるたびに書く欄が上下に動くため。書く欄には重ねない。
      if (width === 390) {
        expect(contextBox?.y).toBeGreaterThanOrEqual(
          (controlsBox?.y ?? Infinity) + (controlsBox?.height ?? 0),
        );
        const writingBox = await page
          .getByTestId("private-notes-toolbar")
          .boundingBox();
        expect(writingBox?.y).toBeGreaterThanOrEqual(
          (noticeBox?.y ?? Infinity) + (noticeBox?.height ?? 0),
        );
      }
      expect(await page.getByTestId("step-guide").count()).toBe(0);
      await page.getByRole("button", { name: "ルームメニューを開く" }).click();
      await page
        .getByRole("button", { name: "退出する", exact: true })
        .waitFor();
      expect(
        await page.getByRole("button", { name: "再接続を試す" }).count(),
      ).toBe(0);
    });
  }
}

for (const width of widths(390, 768, 1440)) {
  test(`フリーボードの未反映の文章の案内は、左の道具の列とズームの列に重ならない (${width}px)`, async () => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--free-board-with-draft&viewMode=story`,
    );
    const recovery = page.getByRole("complementary", { name: "未反映の文章" });
    await recovery.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const box = await recovery.boundingBox();
    const tools = await page
      .locator("[data-testid=canvas-zoom-controls] > *")
      .evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          };
        }),
      );
    expect(box).not.toBeNull();
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      const overlaps =
        box !== null &&
        box.x < tool.x + tool.width &&
        tool.x < box.x + box.width &&
        box.y < tool.y + tool.height &&
        tool.y < box.y + box.height;
      expect(overlaps, JSON.stringify({ box, tool })).toBe(false);
    }
  });
}
