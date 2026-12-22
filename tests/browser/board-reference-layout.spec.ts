import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { sizes } from "./viewports";

// 左上の「決定した課題」「決定した問い」のカードは、マイ付箋の枠にも票の段にも重ならない。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

async function open(page: Page, id: string, testId: string) {
  await page.goto(`${origin}/iframe.html?id=${id}&viewMode=story`);
  await page.getByTestId(testId).first().waitFor();
  // 行数や位置は Web フォントの読み込み前後で変わるため、読み込み後に測る。
  await page.evaluate(() => document.fonts.ready);
}
async function box(page: Page, testId: string) {
  const r = await page.getByTestId(testId).boundingBox();
  if (!r) throw new Error(`${testId}が表示されません`);
  return r;
}

test.each(
  sizes([1280, 800], [1180, 820], [768, 1024]).flatMap(([width, height]) =>
    ["guide-phase-2-step-1", "guide-phase-3-step-1"].map(
      (story) => [width, height, story] as const,
    ),
  ),
)(
  "幅%d×%dの%sで、左上のカードがマイ付箋の枠の線にかからない",
  async (width, height, story) => {
    const page = await browser.newPage({ viewport: { width, height } });
    try {
      await open(
        page,
        `room-roomboardview--${story}`,
        "board-context-references",
      );
      const frame = page.getByTestId("private-notes-toolbar");
      await frame.waitFor();
      await expect
        .poll(async () => {
          const references = await box(page, "board-context-references");
          const panel = await box(page, "private-notes-toolbar");
          // 横に離れているか、縦に離れていれば重ならない。
          return (
            panel.x >= references.x + references.width ||
            panel.y >= references.y + references.height
          );
        })
        .toBe(true);
    } finally {
      await page.close();
    }
  },
);

test("折り返す長い課題でも、最後の行が票の段に隠れない", async () => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  try {
    await open(
      page,
      "room-boardcontext--long-issue-with-votes",
      "board-reference-issue-content",
    );
    const content = page.getByTestId("board-reference-issue-content");
    const lines = await content
      .locator("p")
      .evaluate((p) =>
        Math.round(
          p.getBoundingClientRect().height /
            parseFloat(getComputedStyle(p).lineHeight),
        ),
      );
    expect(lines).toBeGreaterThanOrEqual(2);
    // 本文の欄の中に全行が収まり、スクロールしないと読めない行がない。
    const overflow = await content.evaluate(
      (node) => node.scrollHeight - node.clientHeight,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    // 最後の行が票の段より上で終わる。
    const overlapsVotes = await page
      .getByTestId("board-reference-issue-summary")
      .evaluate((card) => {
        const text = card.querySelector("section p")?.getBoundingClientRect();
        if (!text) throw new Error("参照カードの本文がありません");
        return [...card.querySelectorAll('[role="img"]')].some((vote) => {
          const r = vote.getBoundingClientRect();
          return (
            Math.min(r.right, text.right) > Math.max(r.left, text.left) &&
            Math.min(r.bottom, text.bottom) > Math.max(r.top, text.top)
          );
        });
      });
    expect(overlapsVotes).toBe(false);
  } finally {
    await page.close();
  }
});

test("幅1920の2-1では、入力欄を左の参照の列にかけず、枠の中央に置く", async () => {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  try {
    await open(
      page,
      "room-roomboardview--guide-phase-2-step-1",
      "private-notes-toolbar",
    );
    await expect
      .poll(async () => {
        const [composer, column] = await Promise.all([
          page.locator("[data-private-note-composer]").boundingBox(),
          page.getByTestId("board-context-column").boundingBox(),
        ]);
        // スクロールバーを除いた付箋の欄の中央。
        const center = await page
          .getByTestId("private-notes-scroll")
          .evaluate(
            (scroll) =>
              scroll.getBoundingClientRect().left +
              scroll.clientLeft +
              scroll.clientWidth / 2,
          );
        if (!composer || !column) return null;
        return {
          clearsColumn: composer.x >= column.x + column.width,
          centered: Math.abs(composer.x + composer.width / 2 - center) <= 1,
        };
      })
      .toEqual({ clearsColumn: true, centered: true });
  } finally {
    await page.close();
  }
});

test("英語表示の2軸マップの工程で、左上の見出しを枠の端で切らず「…」で省く", async () => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  try {
    await open(
      page,
      "room-boardcontext--idea-voting-english",
      "board-context-references",
    );
    for (const name of ["Selected question", "Selected challenge"]) {
      // 広い幅では読み上げ名が「見出し 本文」になるので、見出しで始まるボタンを探す（#2109）。
      const trigger = page.getByRole("button", {
        name: new RegExp(`^${name}(\\s|$)`),
      });
      const label = trigger.getByText(name, { exact: true });
      const fit = await label.evaluate((node) => {
        // 見出しの外側の枠は1行の高さではみ出しを隠すため、枠の右端を越えた文字は切れて見える。
        const frame = node.parentElement;
        if (!frame) throw new Error("見出しの枠が見つかりません");
        return {
          clipped: node.scrollWidth > node.clientWidth,
          ellipsis: getComputedStyle(node).textOverflow === "ellipsis",
          right: node.getBoundingClientRect().right,
          frameRight: frame.getBoundingClientRect().right,
        };
      });
      expect(fit.right, name).toBeLessThanOrEqual(fit.frameRight + 0.5);
      if (fit.clipped) expect(fit.ellipsis, name).toBe(true);
      // 幅360の列（story の枠）の帯では「Selected challenge」は収まらない。前提が変わったら気づけるようにする。
      if (name === "Selected challenge") expect(fit.clipped, name).toBe(true);
    }
  } finally {
    await page.close();
  }
});
