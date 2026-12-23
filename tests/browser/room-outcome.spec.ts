import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, onTestFinished, test, vi } from "vitest";
import { NOTE_COLOR_STYLES } from "../../features/room-members/logic/note-color";
import { includeMobile, widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
const DESKTOP_VIEWPORT = { width: 1280, height: 720 };

function withoutExportDate(value: string): string {
  return value.replace(/^\uFEFF/, "").replace(/^出力日: .*$/m, "出力日");
}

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
  // 共有 page は PC 幅で開き、スマホ幅は includeMobile のときの検査内だけで切り替える。
  page = await browser.newPage({ viewport: DESKTOP_VIEWPORT });
});
afterAll(async () => {
  await page?.close();
  await browser?.close();
});

test.skipIf(!includeMobile)(
  "360px 幅で長文カードの末尾まで読め、横にはみ出さない",
  async () => {
    await page.setViewportSize({ width: 360, height: 640 });
    onTestFinished(() => page.setViewportSize(DESKTOP_VIEWPORT));
    await page.goto(
      `${origin}/iframe.html?id=room-roomoutcomeview--long-content&viewMode=story`,
    );
    const outcome = page.getByTestId("room-outcome-view");
    await outcome.waitFor();
    // スクロールの後にフォントが差し替わると、折り返しが変わって末尾の位置がずれる。
    await page.evaluate(() => document.fonts.ready);
    const idea = outcome.locator('[data-note-id="outcome-idea"]');
    const ideaParagraph = idea.locator("p");
    const ideaContent = await ideaParagraph.evaluate((element) => {
      const title = element.querySelector("span")?.textContent;
      const text = element.textContent ?? "";
      return title ? text.slice(title.length + 1) : text;
    });
    expect(ideaContent).toMatch(/末尾確認$/);
    expect(ideaContent.length).toBe(2000);
    expect(
      await outcome.evaluate((element) => element.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await idea.locator("p").evaluate((element) => {
      element.scrollIntoView({ block: "end" });
    });
    const tail = await ideaParagraph.evaluate((element) => {
      const text = Array.from(element.childNodes).find(
        (node) =>
          node.nodeType === Node.TEXT_NODE &&
          node.textContent?.endsWith("末尾確認"),
      );
      if (!text) return null;
      const end = text.textContent?.length ?? 0;
      const range = document.createRange();
      range.setStart(text, end - 4);
      range.setEnd(text, end);
      return range.getBoundingClientRect().toJSON();
    });
    expect(tail).not.toBeNull();
    expect(tail?.top).toBeGreaterThanOrEqual(0);
    expect(tail?.bottom).toBeLessThanOrEqual(640);
  },
);

for (const width of widths(1280, 390)) {
  test(`${width}px 幅で、AI の道具があってもアイデア → 課題 → 問いを開かずに順に見せる`, async () => {
    await page.setViewportSize({ width, height: 800 });
    onTestFinished(() => page.setViewportSize(DESKTOP_VIEWPORT));
    await page.goto(
      `${origin}/iframe.html?id=room-roomoutcomeview--sections&viewMode=story`,
    );
    const outcome = page.getByTestId("room-outcome-view");
    await outcome.waitFor();
    const boxes = [];
    for (const noteId of ["outcome-issue", "outcome-hmw", "outcome-idea"]) {
      const note = outcome.locator(`[data-note-id="${noteId}"]`);
      expect(await note.isVisible()).toBe(true);
      expect(
        await note.evaluate((element) => element.closest("details") === null),
      ).toBe(true);
      const box = await note.boundingBox();
      expect(box).not.toBeNull();
      if (box) boxes.push(box);
    }
    const [issue, hmw, idea] = boxes;
    // 主役の採用したアイデアがいちばん上。課題と問いは PC 幅は横に並べ、スマホ幅は縦に積む。
    expect(idea.y + idea.height).toBeLessThanOrEqual(issue.y);
    expect(idea.y + idea.height).toBeLessThanOrEqual(hmw.y);
    // 持って帰る操作は主役のすぐ下に置き、スクロールしなくても押せる。
    const copy = await outcome
      .getByRole("button", { name: "成果をコピー" })
      .boundingBox();
    expect(copy?.y ?? 0).toBeGreaterThanOrEqual(idea.y + idea.height);
    expect((copy?.y ?? 999) + (copy?.height ?? 999)).toBeLessThanOrEqual(800);
    if (width >= 768) expect(issue.x).toBeLessThan(hmw.x);
    else expect(issue.y + issue.height).toBeLessThanOrEqual(hmw.y);
    expect(
      await outcome.evaluate((element) => element.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}

for (const width of widths(1280, 390)) {
  test(`${width}px 幅で、課題・問い・採用したアイデアを色で分け、アイデアをいちばん大きく見せる`, async () => {
    await page.setViewportSize({ width, height: 800 });
    onTestFinished(() => page.setViewportSize(DESKTOP_VIEWPORT));
    await page.goto(
      `${origin}/iframe.html?id=room-roomoutcomeview--complete&viewMode=story`,
    );
    const outcome = page.getByTestId("room-outcome-view");
    await outcome.waitFor();
    const read = (noteId: string) =>
      outcome.locator(`[data-note-id="${noteId}"]`).evaluate((card) => {
        const paper = card.querySelector('[data-slot="sticky-note-paper"]');
        const text = card.querySelector("p");
        if (!paper || !text) throw new Error("成果カードがありません");
        const box = card.getBoundingClientRect();
        return {
          background: getComputedStyle(paper).backgroundColor,
          fontSize: Number.parseFloat(getComputedStyle(text).fontSize),
          area: box.width * box.height,
        };
      });
    const issue = await read("outcome-issue");
    const hmw = await read("outcome-hmw");
    const idea = await read("outcome-idea");
    const white = "rgb(255, 255, 255)";
    // 真っ白に見せず、3 つを色でも見分けられるようにする。
    expect([issue.background, hmw.background]).not.toContain(white);
    expect(
      new Set([issue.background, hmw.background, idea.background]).size,
    ).toBe(3);
    // 採用したアイデアは文字も面もいちばん大きい。
    expect(idea.fontSize).toBeGreaterThanOrEqual(issue.fontSize * 1.25);
    expect(idea.fontSize).toBeGreaterThanOrEqual(hmw.fontSize * 1.25);
    expect(idea.area).toBeGreaterThan(issue.area);
    expect(idea.area).toBeGreaterThan(hmw.area);
    expect(
      await outcome.evaluate((element) => element.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}

test("課題を飛ばした流れでは問いを横いっぱいに、フリーボードではアイデアだけを出す", async () => {
  await page.goto(
    `${origin}/iframe.html?id=room-roomoutcomeview--without-issue&viewMode=story`,
  );
  const outcome = page.getByTestId("room-outcome-view");
  await outcome.waitFor();
  expect(await outcome.locator('[data-note-id="outcome-issue"]').count()).toBe(
    0,
  );
  const hmw = await outcome
    .locator('[data-note-id="outcome-hmw"]')
    .boundingBox();
  const idea = await outcome
    .locator('[data-note-id="outcome-idea"]')
    .boundingBox();
  expect(hmw?.width).toBe(idea?.width);
  await page.goto(
    `${origin}/iframe.html?id=room-roomoutcomeview--idea-only&viewMode=story`,
  );
  await outcome.waitFor();
  expect(
    await outcome
      .locator('[data-note-id="outcome-issue"], [data-note-id="outcome-hmw"]')
      .count(),
  ).toBe(0);
  expect(
    await outcome.locator('[data-note-id="outcome-idea"]').isVisible(),
  ).toBe(true);
});

test("成果画面の背景とカードはアプリと付箋の配色に揃う", async () => {
  await page.goto(
    `${origin}/iframe.html?id=room-roomoutcomeview--complete&viewMode=story`,
  );
  const colors = await page
    .getByTestId("room-outcome-view")
    .evaluate((main) => {
      const card = main.querySelector('[data-note-id="outcome-idea"]');
      const paper = card?.querySelector('[data-slot="sticky-note-paper"]');
      if (!card || !paper) throw new Error("成果カードがありません");
      return {
        appBackground: getComputedStyle(document.body).backgroundColor,
        background: getComputedStyle(main).backgroundColor,
        cardBackground: getComputedStyle(paper).backgroundColor,
        cardForeground: getComputedStyle(card).color,
      };
    });
  const rgb = (hex: string) =>
    `rgb(${[1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16)).join(", ")})`;
  expect(colors.background).toBe(colors.appBackground);
  expect(colors.cardBackground).toBe(
    rgb(NOTE_COLOR_STYLES.yellow.backgroundColor),
  );
  expect(colors.cardForeground).toBe(
    rgb(NOTE_COLOR_STYLES.yellow.foregroundColor),
  );
});

test("テキスト保存と全文コピーには同じ3項目が入り、操作後も成果画面に留まる", async () => {
  await page.goto(
    `${origin}/iframe.html?id=room-roomoutcomeview--complete&viewMode=story`,
  );
  await page.getByTestId("room-outcome-view").waitFor();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "テキストを保存" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.txt$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const saved = Buffer.concat(chunks).toString("utf8");
  await page.getByRole("button", { name: "成果をコピー" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  for (const part of [
    "1. 決定した課題",
    "2. 決定した問い",
    "3. 採用したアイデア",
    "次に試すこと",
  ]) {
    expect(saved).toContain(part);
    expect(copied).toContain(part);
  }
  expect(withoutExportDate(saved)).toBe(withoutExportDate(copied));
  expect(
    await page.getByRole("heading", { name: "チームで決めた成果" }).isVisible(),
  ).toBe(true);
});

test("日本時間の深夜でも保存ファイル名と本文の日付が一致する", async () => {
  const context = await browser.newContext({ timezoneId: "Asia/Tokyo" });
  const localPage = await context.newPage();
  try {
    await localPage.clock.install({
      time: new Date("2026-09-25T15:30:00Z"),
    });
    await localPage.goto(
      `${origin}/iframe.html?id=room-roomoutcomeview--complete&viewMode=story`,
    );
    await localPage.getByTestId("room-outcome-view").waitFor();
    const downloadPromise = localPage.waitForEvent("download");
    await localPage.getByRole("button", { name: "テキストを保存" }).click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const saved = Buffer.concat(chunks).toString("utf8");
    expect(download.suggestedFilename()).toBe(
      "idea-boost-outcome-2026-09-26.txt",
    );
    expect(saved).toContain("出力日: 2026/09/26 00:30");
  } finally {
    await context.close();
  }
});

test("再コピー中は前の成功を消して二重操作を防ぎ、完了後に通知する", async () => {
  await page.goto(
    `${origin}/iframe.html?id=room-roomoutcomeview--complete&viewMode=story`,
  );
  await page.getByRole("button", { name: "成果をコピー" }).click();
  await page.getByRole("status").waitFor();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: () =>
          new Promise<void>((resolve) => {
            window.addEventListener("finish-copy", () => resolve(), {
              once: true,
            });
          }),
      },
    });
  });
  await page.getByRole("button", { name: "成果をコピー" }).click();
  expect(
    await page.getByRole("button", { name: "コピー中…" }).isDisabled(),
  ).toBe(true);
  expect(
    await page.getByRole("button", { name: "テキストを保存" }).isDisabled(),
  ).toBe(true);
  expect(await page.getByRole("status").count()).toBe(0);
  await page.evaluate(() => window.dispatchEvent(new Event("finish-copy")));
  await page.getByRole("status").waitFor();
  expect(
    await page.getByRole("button", { name: "成果をコピー" }).isEnabled(),
  ).toBe(true);
});

test("コピー拒否時の全文をキーボードで選択でき、再試行で回復する", async () => {
  const retryPage = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
    timezoneId: "Asia/Tokyo",
  });
  try {
    await retryPage.clock.setFixedTime(new Date("2026-10-15T02:34:59Z"));
    await retryPage.goto(
      `${origin}/iframe.html?id=room-roomoutcomeview--complete&viewMode=story`,
    );
    await retryPage.getByTestId("room-outcome-view").waitFor();
    await retryPage.evaluate(() => {
      const descriptor = Object.getOwnPropertyDescriptor(
        navigator,
        "clipboard",
      );
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async () => {
            if (descriptor) {
              Object.defineProperty(navigator, "clipboard", descriptor);
            } else {
              Reflect.deleteProperty(navigator, "clipboard");
            }
            throw new Error("Permission denied");
          },
        },
      });
    });
    await retryPage.getByRole("button", { name: "成果をコピー" }).click();
    const manual = retryPage.getByRole("textbox", {
      name: "手動でコピーする成果全文",
    });
    await manual.waitFor();
    const text = await manual.inputValue();
    expect(text).toContain("出力日: 2026/10/15 11:34");
    for (const noteId of ["outcome-issue", "outcome-hmw", "outcome-idea"]) {
      const note = retryPage.locator(`[data-note-id="${noteId}"]`);
      expect(text).toContain(await note.locator("p").textContent());
    }
    await retryPage.keyboard.press("Tab");
    expect(
      await manual.evaluate((element) => element === document.activeElement),
    ).toBe(true);
    expect(
      await manual.evaluate(
        (element: HTMLTextAreaElement) =>
          element.selectionEnd - element.selectionStart,
      ),
    ).toBe(text.length);
    await retryPage.clock.setFixedTime(new Date("2026-10-15T02:35:00Z"));
    await retryPage.getByRole("button", { name: "成果をコピー" }).click();
    await retryPage.getByRole("status").waitFor();
    expect(await manual.count()).toBe(0);
    const copied = await retryPage.evaluate(() =>
      navigator.clipboard.readText(),
    );
    expect(copied).toContain("出力日: 2026/10/15 11:35");
    expect(withoutExportDate(copied)).toBe(withoutExportDate(text));
  } finally {
    await retryPage.close();
  }
});

test("保存失敗からコピーに回復し、成功通知の500ms後に感想を案内する", async () => {
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const localPage = await context.newPage();
  try {
    // Nodeとブラウザの実時計を混ぜず、読込後も確実に未来となる時刻で停止する。
    await localPage.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await localPage.goto(
      `${origin}/iframe.html?id=room-roomoutcomeview--with-feedback&viewMode=story`,
    );
    await localPage.getByTestId("room-outcome-view").waitFor();
    await localPage.evaluate(() => {
      URL.createObjectURL = () => {
        throw new Error("Unavailable");
      };
    });
    await localPage.getByRole("button", { name: "テキストを保存" }).click();
    await localPage.getByRole("alert").waitFor();
    expect(
      await localPage
        .getByRole("complementary", { name: "フィードバックの案内" })
        .count(),
    ).toBe(0);
    await localPage.clock.pauseAt(new Date("2026-01-01T01:00:00Z"));
    await localPage.getByRole("button", { name: "成果をコピー" }).click();
    await localPage.getByText(/コピーしました/).waitFor();
    await localPage.clock.runFor(499);
    expect(
      await localPage
        .getByRole("complementary", { name: "フィードバックの案内" })
        .count(),
    ).toBe(0);
    await localPage.clock.runFor(1);
    await localPage
      .getByRole("complementary", { name: "フィードバックの案内" })
      .waitFor();
    expect(
      await localPage
        .getByRole("button", { name: "フィードバック", exact: true })
        .count(),
    ).toBe(2);
  } finally {
    await context.close();
  }
});

test("3枚横並びのPNGを保存でき、2000文字の長文でも生成できる", async () => {
  // 通常の成果：3枚が横並びになっていることを画像サイズで確認する。
  await page.goto(
    `${origin}/iframe.html?id=room-roomoutcomeview--complete&viewMode=story`,
  );

  await page.getByTestId("room-outcome-view").waitFor();

  const downloadPromise = page.waitForEvent("download");

  await page.getByRole("button", { name: "PNGで保存" }).click();

  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(/\.png$/);

  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];

  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }

  const png = Buffer.concat(chunks);

  // PNGファイルのシグネチャを確認。
  expect(png.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );

  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);

  // 成果カードが縦積みではなく横並びになっていること。
  expect(width).toBeGreaterThan(height);

  // 画像は画面幅に関係なく3枚横並びの固定レイアウト。
  expect(width).toBeGreaterThan(1000);

  // 長文の成果でもPNGを生成できること。
  await page.goto(
    `${origin}/iframe.html?id=room-roomoutcomeview--long-content&viewMode=story`,
  );

  await page.getByTestId("room-outcome-view").waitFor();

  const longDownloadPromise = page.waitForEvent("download");

  await page.getByRole("button", { name: "PNGで保存" }).click();

  const longDownload = await longDownloadPromise;

  expect(longDownload.suggestedFilename()).toMatch(/\.png$/);

  const longStream = await longDownload.createReadStream();
  const longChunks: Buffer[] = [];

  for await (const chunk of longStream) {
    longChunks.push(Buffer.from(chunk));
  }

  const longPng = Buffer.concat(longChunks);

  expect(longPng.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );

  expect(longPng.readUInt32BE(16)).toBeGreaterThan(1000);
  expect(longPng.readUInt32BE(20)).toBeGreaterThan(1000);
});
