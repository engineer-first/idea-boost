import { deflateRawSync } from "node:zlib";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

// zip の展開（DecompressionStream）・HTML の要約（DOMParser）・画像の縮小（canvas）は、
// 実ブラウザでしか確かめられない。手元のモック（app/mocks/outcome-mockup.ts）につないだ story で確かめる。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const story = `${origin}/iframe.html?id=room-outcomemockupcontainer--default&viewMode=story`;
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
  await page.setContent(
    '<div style="width:60px;height:90px;background:#0b63ce"></div>',
  );
  png = await page.screenshot({ clip: { x: 0, y: 0, width: 60, height: 90 } });
});
afterAll(async () => {
  await page?.close();
  await browser?.close();
});

// 画面の画像の代わり。実ブラウザで撮った小さな PNG を使う。
let png: Buffer;

/** Stitch の Export と同じ形（フォルダごとに code.html と screen.png）の zip を作る。 */
function stitchZip(entries: Record<string, Buffer | string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [path, data] of Object.entries(entries)) {
    const raw = typeof data === "string" ? Buffer.from(data) : data;
    const body = deflateRawSync(raw);
    const name = Buffer.from(path);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += 30 + name.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

test("Stitch の zip を入れると、画面ごとに縮小画像と要約のカードになり、HTML のスクリプトは動かない", async () => {
  await page.goto(story);
  const input = page.getByLabel("できた画面を入れる");
  await input.waitFor({ state: "attached" });
  await input.setInputFiles({
    name: "stitch.zip",
    mimeType: "application/zip",
    buffer: stitchZip({
      "home/code.html": `<html><head><title>ホーム</title><script>window.__ran = true</script></head><body><h1>今日の募集</h1><button onclick="window.__ran = true">参加する</button><img src="x" onerror="window.__ran = true"></body></html>`,
      "home/screen.png": png,
      "detail/screen.png": png,
    }),
  });
  await page
    .getByRole("status")
    .filter({ hasText: "2 画面を入れました" })
    .waitFor();
  const home = page.getByRole("article", { name: "ホーム" });
  await home.getByText("画面の要約").click();
  await expect(
    home.getByText(/ボタン: 参加する/).textContent(),
  ).resolves.toContain("見出し: 今日の募集");
  // 縮小画像が届き、表示できる。
  await vi.waitFor(
    async () =>
      expect(
        await home
          .getByRole("img")
          .evaluate((image) => (image as HTMLImageElement).naturalWidth),
      ).toBeGreaterThan(0),
    { timeout: 5000 },
  );
  await page.getByRole("article", { name: "detail" }).waitFor();
  expect(await page.evaluate(() => "__ran" in window)).toBe(false);
});

test("良かったところを書いて欄を離れると、その画面のカードへ送る", async () => {
  await page.goto(story);
  await page.getByLabel("できた画面を入れる").setInputFiles({
    name: "home.png",
    mimeType: "image/png",
    buffer: png,
  });
  const liked = page.getByRole("textbox", { name: "homeの良かったところ" });
  await liked.fill("募集が一目で分かる");
  const sent = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      (request.postData() ?? "").includes('"action":"liked"'),
  );
  await liked.blur();
  expect(JSON.parse((await sent).postData() ?? "{}")).toMatchObject({
    action: "liked",
    liked: "募集が一目で分かる",
  });
  await expect(liked.inputValue()).resolves.toBe("募集が一目で分かる");
});

test("スマホ縦（390px）でも横にはみ出さず、入れる入口とカードが並ぶ", async () => {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await phone.goto(story);
    await phone.getByLabel("できた画面を入れる").setInputFiles({
      name: "home.png",
      mimeType: "image/png",
      buffer: png,
    });
    await phone.getByRole("article", { name: "home" }).waitFor();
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
