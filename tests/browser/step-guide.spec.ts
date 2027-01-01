import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  flowOpener,
  openStepGuide,
  stepGuideOpener,
} from "./step-guide-opener";
import { checksWidth, widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});

test.each(
  (
    [
      [1280, 720, 1, 1],
      [1280, 720, 1, 2],
      [1280, 720, 1, 3],
      [1280, 720, 1, 4],
      [1280, 720, 1, 5],
      [1280, 720, 2, 1],
      [1280, 720, 3, 1],
      [1280, 720, 3, 3],
      [390, 844, 1, 1],
      [390, 844, 1, 2],
      [390, 844, 1, 3],
      [390, 844, 1, 4],
      [390, 844, 1, 5],
      [390, 844, 2, 1],
      [390, 844, 3, 1],
      [390, 844, 3, 3],
    ] as const
  ).filter(([width]) => checksWidth(width)),
)(
  "%i×%iの工程%i-%iで全スライド・図解・閉じる操作に到達し、閉じた後もボードを操作できる",
  async (width, height, phase, step) => {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardlayout--phase-${phase}-step-${step}&viewMode=story`,
      );
      const guide = stepGuideOpener(page, width);
      await guide.waitFor();
      expect(await page.getByRole("dialog").count()).toBe(0);
      const canvas = page.getByTestId("board-canvas");
      const camera = await canvas.getAttribute("style");
      await openStepGuide(page, width);
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const slideCount = phase === 1 && step === 1 ? 3 : 2;
      for (let index = 0; index < slideCount; index++) {
        const heading = dialog.getByRole("heading");
        await heading.scrollIntoViewIfNeeded();
        expect((await heading.boundingBox())?.x).toBeGreaterThanOrEqual(0);
        expect(
          await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
        const figure = dialog.locator("figure");
        await figure.scrollIntoViewIfNeeded();
        expect((await figure.boundingBox())?.width).toBeLessThan(width);
        const action = dialog.getByRole("button", {
          name: index === slideCount - 1 ? "はじめる" : "次へ",
        });
        await action.click();
        if (await dialog.count()) {
          await expect
            .poll(() =>
              page
                .getByTestId("step-one-onboarding-slide-content")
                .getAttribute("data-slide-transition"),
            )
            .toBe("idle");
        }
      }
      await dialog.waitFor({ state: "hidden" });
      expect(await canvas.getAttribute("style")).toBe(camera);
      await openStepGuide(page, width);
      await dialog.getByRole("button", { name: "閉じる" }).click();
      await dialog.waitFor({ state: "hidden" });
      await openStepGuide(page, width);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await flowOpener(page, width).click();
      expect(await page.getByRole("tab", { name: /問い/ }).isVisible()).toBe(
        true,
      );
    } finally {
      await page.close();
    }
  },
);

// 初めての整理では、「AI の学習に使われません」の吹き出しが登場の動き（1.8 秒）の後に出る。
// 窓より後に出ると窓の上に重なり、1 回目の Escape を吹き出しが受けて窓が閉じなかった。
test.each(
  widths(390, 1280).flatMap((width) =>
    (["案内", "招待", "退出の確認"] as const).map((name) => ({ width, name })),
  ),
)(
  "幅$widthの初めての整理で$nameを開いている間は吹き出しを出さず、Escape 1 回で閉じ、窓がなくなってから 1 回だけ出す",
  async ({ width, name }) => {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(15_000);
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardlayout--phase-1-step-3&viewMode=story`,
      );
      await stepGuideOpener(page, width).waitFor();
      const intro = page
        .getByRole("tooltip")
        .filter({ hasText: "AI の学習に使われません" });
      let surface = page.getByRole("dialog");
      if (name === "案内") {
        await openStepGuide(page, width);
      } else {
        await page
          .getByRole("button", { name: "ルームメニューを開く" })
          .click();
        await page
          .getByRole("button", {
            name: name === "招待" ? "招待" : "退出する",
            exact: true,
          })
          .click();
        surface =
          name === "招待"
            ? page.getByRole("dialog", { name: "ルームに招待" })
            : page.getByRole("alertdialog");
      }
      await surface.waitFor();
      // 登場の動きが終わり、吹き出しが出るはずの時刻を過ぎるまで待つ。
      await page.waitForTimeout(2500);
      expect(await intro.count()).toBe(0);
      await page.keyboard.press("Escape");
      await surface.waitFor({ state: "hidden" });
      // 招待はメニューの上に開くので、残ったメニューも閉じる。
      const menu = page.getByRole("dialog");
      if (await menu.count()) {
        expect(await intro.count()).toBe(0);
        await page.keyboard.press("Escape");
        await menu.waitFor({ state: "hidden" });
      }
      await intro.waitFor();
      await intro.waitFor({ state: "hidden" });
    } finally {
      await page.close();
    }
  },
);

// 吹き出しは消える動きの間も Escape を受けるので、動きのある実際の画面で確かめる。
test("幅1280の整理で「AI の学習に使われません」が自動で出ている間も、Escape 1 回で手のひらから選択に戻る", async () => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 844 },
  });
  page.setDefaultTimeout(15_000);
  try {
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardlayout--phase-1-step-3&viewMode=story`,
    );
    const intro = page
      .getByRole("tooltip")
      .filter({ hasText: "AI の学習に使われません" });
    const hand = page.getByRole("button", { name: "手のひらツール" });
    await hand.click();
    await intro.waitFor();
    expect(await hand.getAttribute("aria-pressed")).toBe("true");
    await page.keyboard.press("Escape");
    await intro.waitFor({ state: "hidden" });
    expect(await hand.getAttribute("aria-pressed")).toBe("false");
  } finally {
    await page.close();
  }
});

test.each(widths(390, 1280))(
  "幅%iで進め方が参加者と進行の操作を遮らない",
  async (width) => {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-activeroomflow--success&viewMode=story`,
      );
      const members = page.getByRole("button", {
        name: /^参加者 2人/,
      });
      // スマホ縦は参加者の顔を出さず、一覧は「…」のメニューから開く（案 B）。
      if (width >= 640) await members.waitFor();
      else await page.getByTestId("board-phone-step-bar").waitFor();
      await page.evaluate(() => document.fonts.ready);
      for (const target of [
        ...(width < 640 ? [] : [members]),
        // スマホ縦は上の帯の右端の「→」で進む（案 B）。
        width < 640
          ? page
              .getByTestId("board-phone-step-bar")
              .getByRole("button", { name: "次のステップへ" })
          : page.getByRole("button", { name: "次のステップへ", exact: true }),
        stepGuideOpener(page, width),
      ]) {
        await target.scrollIntoViewIfNeeded();
        expect(
          await target.evaluate((element) => {
            const box = element.getBoundingClientRect();
            return element.contains(
              document.elementFromPoint(
                box.x + box.width / 2,
                box.y + box.height / 2,
              ),
            );
          }),
        ).toBe(true);
      }
      if (width >= 640) await members.click();
      else {
        await page
          .getByRole("button", { name: "ルームメニューを開く" })
          .click();
        await page.getByRole("button", { name: /^参加者 2人/ }).click();
      }
      await page
        .getByRole("button", { name: "Hana Sato：ルームから外す", exact: true })
        .waitFor();
    } finally {
      await page.close();
    }
  },
);

async function waitForSlide(page: Page, index: number) {
  const content = page.getByTestId("step-one-onboarding-slide-content");
  await content.waitFor();
  await expect
    .poll(() =>
      content.evaluate(
        (element, index) =>
          element.getAttribute("data-slide-transition") === "idle" &&
          element
            .querySelectorAll("ol > li")
            [index]?.getAttribute("aria-current") === "step",
        index,
      ),
    )
    .toBe(true);
}

async function readableText(page: Page) {
  const dialog = page.getByRole("dialog");
  const footer = await dialog
    .getByRole("button", { name: /はじめる|次へ/ })
    .last()
    .boundingBox();
  const viewport = await dialog
    .getByTestId("step-one-onboarding-slide-content")
    .locator(":scope > div:nth-child(2)")
    .boundingBox();
  const title = await dialog.locator("h2").first().boundingBox();
  const description = await dialog.locator("h2 + p").first().boundingBox();
  if (!footer || !viewport || !title || !description)
    throw new Error("見出し・説明・はじめるボタンがありません");
  return {
    titleTop: title.y - viewport.y,
    belowFooter: description.y + description.height - footer.y,
  };
}

// iPhone の Safari はツールバーの分だけ縦が短い。図解の下に置いた見出しが「はじめる」の下に
// 隠れていた（2026-12-07 の実機の指摘）。スマホ縦では、各スライドの見出しと説明を開いたまま読める。
test.each(
  (
    [
      [390, 700, "room-steponeonboardingslide--question-example"],
      [402, 700, "room-steponeonboardingslide--sharing-operation"],
      [402, 700, "room-steponeonboardingslide--decision-operation"],
      [402, 700, "room-steponeonboardingslide--solution-example"],
    ] as const
  ).filter(([width]) => checksWidth(width)),
)(
  "%i×%iの %s で、見出しと説明がスクロールせずに見える",
  async (width, height, story) => {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(15_000);
    try {
      await page.goto(`${origin}/iframe.html?id=${story}&viewMode=story`);
      await waitForSlide(page, 1);
      await page.evaluate(() => document.fonts.ready);
      const text = await readableText(page);
      expect(text.titleTop).toBeGreaterThanOrEqual(0);
      expect(text.belowFooter).toBeLessThanOrEqual(0);
    } finally {
      await page.close();
    }
  },
);

// 英語は日本語より長く、見出しも 2〜3 行になる。絵の中の付箋も、箱の外へはみ出さない。
test.each(
  (
    [
      [1280, 720],
      [768, 1024],
      [402, 700],
    ] as const
  ).filter(([width]) => checksWidth(width)),
)(
  "%i×%iの英語の一番長い案内で、文がボタンに重ならず、絵が箱からはみ出さない",
  async (width, height) => {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(15_000);
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-steponeonboardingslide--english-sharing&viewMode=story`,
      );
      await waitForSlide(page, 0);
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Next", exact: true }).click();
      await waitForSlide(page, 1);
      await page.evaluate(() => document.fonts.ready);
      const start = await dialog
        .getByRole("button", { name: "Get started" })
        .boundingBox();
      const description = await dialog.locator("h2 + p").first().boundingBox();
      if (!start || !description) throw new Error("説明かボタンがない");
      expect(description.y + description.height).toBeLessThanOrEqual(start.y);
      expect(
        await dialog.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return [...element.querySelectorAll("figure *")].filter((child) => {
            const { left, right, width } = child.getBoundingClientRect();
            return width > 0 && (left < box.left - 1 || right > box.right + 1);
          }).length;
        }),
      ).toBe(0);
    } finally {
      await page.close();
    }
  },
);

test.skipIf(!checksWidth(402))(
  "402×420で 1 枚目を下までスクロールしてから次へ進んでも、2 枚目の見出しが上に隠れない",
  async () => {
    const page = await browser.newPage({
      viewport: { width: 402, height: 420 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(15_000);
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-steponeonboardingslide--question-purpose&viewMode=story`,
      );
      await waitForSlide(page, 0);
      const scrolled = await page
        .getByTestId("step-one-onboarding-slide-content")
        .locator(":scope > div:nth-child(2) > div")
        .first()
        .evaluate((element) => {
          element.scrollTop = element.scrollHeight;
          return element.scrollTop;
        });
      expect(scrolled, "1 枚目がスクロールする").toBeGreaterThan(0);
      await page.getByRole("button", { name: "次へ" }).click();
      await waitForSlide(page, 1);
      expect((await readableText(page)).titleTop).toBeGreaterThanOrEqual(0);
    } finally {
      await page.close();
    }
  },
);

// スマホ縦は動画の場面だけ箱を低くする。説明がいちばん長い投票でも、動画の下を切らない。
test.each(widths(360, 402))(
  "幅%dの投票の案内で、動画が縦に送らずに下まで見える",
  async (width) => {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      reducedMotion: "reduce",
    });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-steponeonboardingslide--voting-operation&viewMode=story`,
      );
      const video = page.getByRole("dialog").locator("video");
      await video.waitFor();
      await page.evaluate(() => document.fonts.ready);
      // 箱の外へ切れた分も数えた、見えている割合。
      const visible = () =>
        video.evaluate(
          (element) =>
            new Promise<number>((resolve) => {
              const observer = new IntersectionObserver(([entry]) => {
                observer.disconnect();
                resolve(entry.intersectionRatio);
              });
              observer.observe(element);
            }),
        );
      await expect.poll(visible).toBeGreaterThan(0.99);
    } finally {
      await page.close();
    }
  },
);

// 盤面のグループは線を引かず、薄い地と、外の左上の名前で見せる（note-group-card.tsx）。絵も同じにする。
test("整理の案内の絵のグループは、枠なしの薄い地で、名前を地の外の左上に置く", async () => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  try {
    await page.goto(
      `${origin}/iframe.html?id=room-stepguideillustration--all-diagrams&viewMode=story`,
    );
    const names = page.getByText("持ち物の困りごと", { exact: true });
    await names.first().waitFor();
    for (const name of await names.all()) {
      const { group, area, gap, indent } = await name.evaluate((label) => {
        const pair = label.nextElementSibling as HTMLElement;
        const wrapper = label.parentElement as HTMLElement;
        const text = label.getBoundingClientRect();
        const box = pair.getBoundingClientRect();
        return {
          group: getComputedStyle(wrapper).borderTopWidth,
          area: {
            border: getComputedStyle(pair).borderTopWidth,
            background: getComputedStyle(pair).backgroundColor,
          },
          gap: box.top - text.bottom,
          indent: text.left - box.left,
        };
      });
      expect(group).toBe("0px");
      expect(area.border).toBe("0px");
      expect(area.background).not.toBe("rgba(0, 0, 0, 0)");
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(Math.abs(indent)).toBeLessThanOrEqual(1);
    }
  } finally {
    await page.close();
  }
});
