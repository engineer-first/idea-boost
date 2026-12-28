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
import { type Box, boxOf, overlaps } from "./geometry";
import { sizes } from "./viewports";

// 広い画面で先生の吹き出しが右上の操作（「次のステップへ」など）を隠さないこと（#1310）。
// 真下へ出すときも、上部中央のステップの道筋（現在地）を隠さないこと。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5000);
});
afterEach(async () => {
  await page?.close();
});
afterAll(async () => {
  await browser?.close();
});

function box(testId: string): Promise<Box> {
  return boxOf(page.getByTestId(testId).first());
}

// 共有一巡後（1-2）と、上部の操作が増える 2-2・3-2・3-3。
const STORIES = [
  "floating-timer-sharing-complete",
  "guide-phase-2-step-2",
  "guide-phase-3-step-2",
  "guide-phase-3-step-3",
  // 英語の一言は幅の上限より長い。
  "guide-phase-3-step-5-english",
] as const;

describe.each(sizes([1280, 800], [1024, 768], [768, 1024]))(
  "%i×%i",
  (width, height) => {
    test.each(STORIES)(
      "%s で先生の吹き出しが右上の操作とステップの道筋を隠さず、文言がはみ出さない",
      async (story) => {
        await page.setViewportSize({ width, height });
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
        );
        await page.getByTestId("board-control-hud").waitFor();
        await page.keyboard.press("Escape");
        await page.evaluate(() => document.fonts.ready);
        const bubble = page.getByTestId("board-character-bubble");
        await bubble.waitFor();
        // ひらめが飛び出して着地し、登場の拡大が終わってから測る（1秒ほどかかる）。
        await expect
          .poll(
            () =>
              bubble.evaluate((element) => getComputedStyle(element).transform),
            { timeout: 3000 },
          )
          .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
        await page.waitForTimeout(300);
        const bubbleBox = await box("board-character-bubble");
        const controls = await box("board-control-hud");
        expect(overlaps(bubbleBox, controls)).toBe(false);
        // iPad 縦ではステップの道筋を出さない。
        if (width >= 1024) {
          const trail = await box("phase-step-trail");
          expect(overlaps(bubbleBox, trail)).toBe(false);
        }
        expect(
          await bubble.evaluate(
            (element) => element.scrollWidth <= element.clientWidth,
          ),
        ).toBe(true);
      },
    );
  },
);

// 個人で書く工程は吹き出しを書き込み欄へ重ねない。欄の位置は吹き出しの出入りで動かさない。
describe.each(sizes([1280, 800], [1024, 768], [768, 1024]))(
  "%i×%i",
  (width, height) => {
    test.each([1, 3])(
      "%i-1 で先生の吹き出しが書き込み欄に重ならない",
      async (phase) => {
        await page.setViewportSize({ width, height });
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardview--guide-phase-${phase}-step-1&viewMode=story`,
        );
        await page.getByTestId("board-control-hud").waitFor();
        await page.keyboard.press("Escape");
        await page.evaluate(() => document.fonts.ready);
        const bubble = page.getByTestId("board-character-bubble");
        await bubble.waitFor();
        await expect
          .poll(
            () =>
              bubble.evaluate((element) => getComputedStyle(element).transform),
            { timeout: 3000 },
          )
          .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
        await page.waitForTimeout(300);
        const bubbleBox = await box("board-character-bubble");
        const workspace = await box("private-notes-toolbar");
        expect(overlaps(bubbleBox, workspace)).toBe(false);
        // 上部中央のステップの道筋（「①課題」など）にもかけない。iPad 縦では道筋を出さない。
        if (width >= 1024) {
          const trail = await box("phase-step-trail");
          expect(overlaps(bubbleBox, trail)).toBe(false);
        }
      },
    );
  },
);

// 左上に決定事項があるとひらめが右へ寄り、吹き出しがステップの帯の下へ回っていた。帯の下だと、
// マイ付箋の見出しやマップの上端に重なるので、帯の左の空きに収める。
describe.each(sizes([1440, 800], [1280, 800]))("%i×%i", (width, height) => {
  test.each(["guide-phase-3-step-1", "guide-phase-3-step-3"])(
    "%s でひらめの吹き出しが、決定事項とステップの帯の間に収まる",
    async (story) => {
      await page.setViewportSize({ width, height });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
      );
      await page.getByTestId("board-control-hud").waitFor();
      await page.keyboard.press("Escape");
      await page.evaluate(() => document.fonts.ready);
      const bubble = page.getByTestId("board-character-bubble");
      await bubble.waitFor();
      await expect
        .poll(
          () =>
            bubble.evaluate((element) => getComputedStyle(element).transform),
          { timeout: 3000 },
        )
        .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
      await page.waitForTimeout(300);
      const bubbleBox = await box("board-character-bubble");
      const bar = await box("board-step-bar");
      expect(bubbleBox.x + bubbleBox.width).toBeLessThanOrEqual(bar.x);
      expect(bubbleBox.y).toBeLessThan(bar.y + bar.height);
      expect(overlaps(bubbleBox, await box("board-context-references"))).toBe(
        false,
      );
      expect(overlaps(bubbleBox, await box("board-character-actor"))).toBe(
        false,
      );
    },
  );
});

// 話している間に画面の幅が変わると、ステップの帯だけが動く。吹き出しも帯に合わせて置き直す。
test.each([
  ["guide-phase-3-step-1", 1440],
  ["guide-phase-3-step-1", 1280],
  ["guide-phase-3-step-3", 1280],
  ["guide-phase-3-step-5-english", 1440],
  ["guide-phase-3-step-5-english", 1280],
])(
  "%s を幅 1440 で開いて %i にしたとき、ひらめの吹き出しがステップの帯に重ならない",
  async (story, width) => {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
    );
    await page.getByTestId("board-control-hud").waitFor();
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.fonts.ready);
    const bubble = page.getByTestId("board-character-bubble");
    await bubble.waitFor();
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(
        () => bubble.evaluate((element) => getComputedStyle(element).transform),
        { timeout: 3000 },
      )
      .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await page.waitForTimeout(300);
    const bubbleBox = await box("board-character-bubble");
    const bar = await box("board-step-bar");
    expect(bubbleBox.x + bubbleBox.width).toBeLessThanOrEqual(bar.x);
  },
);

// 共有の間、ひらめは画面の左上の角に居続け、そこの吹き出しで話す。吹き出しは発表者の帯（誰の順番か）・
// 道筋・決定事項・右上の操作を隠さない（#1705）。一言が終わっても、ひらめも帯も道筋も動かない。
describe.each(sizes([1440, 800], [1280, 800], [1100, 800], [1024, 768]))(
  "%i×%i",
  (width, height) => {
    test.each(["guide-phase-2-step-2-sharing", "guide-phase-3-step-2-sharing"])(
      "%s でひらめが左上で話し、発表者の帯や道筋を隠さず、一言が終わってもどれも動かない",
      async (story) => {
        await page.clock.install();
        await page.setViewportSize({ width, height });
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
        );
        await page.getByTestId("board-control-hud").waitFor();
        await page.keyboard.press("Escape");
        await page.evaluate(() => document.fonts.ready);
        const bubble = page.getByTestId("board-character-bubble");
        await bubble.waitFor();
        await expect
          .poll(
            () =>
              bubble.evaluate((element) => getComputedStyle(element).transform),
            { timeout: 3000 },
          )
          .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
        await page.waitForTimeout(300);
        const bubbleBox = await box("board-character-bubble");
        const still = [
          "board-character",
          "sharing-current-presenter",
          "phase-step-trail",
          "board-context-references",
        ];
        const speaking = await Promise.all(still.map(box));
        const [character, ...others] = speaking;
        expect(character?.x).toBeLessThan(24);
        expect(character?.y).toBeLessThan(24);
        for (const other of [...others, await box("board-control-hud")]) {
          expect(overlaps(bubbleBox, other)).toBe(false);
          if (character) expect(overlaps(character, other)).toBe(false);
        }
        // 一言は 15 秒で終わる。実時間では待たず、時計を進める。fastForward は期限の来たタイマーを
        // 1 回しか動かさず、出し直し続ける不具合を見逃すので使わない。
        await page.clock.runFor(15_000);
        await expect.poll(() => bubble.count(), { timeout: 2000 }).toBe(0);
        expect(await Promise.all(still.map(box))).toEqual(speaking);
      },
    );
  },
);

// 番が来た知らせ（board-alert）と発表者の帯が同時に動くと、どちらを読むか迷う。
test("盤面の知らせが出ている間、発表者の帯の中は動かず、消えた後も出し直さない", async () => {
  await page.goto(
    `${origin}/iframe.html?id=room-roomboardview--guide-phase-2-step-2-sharing&viewMode=story`,
  );
  await page.getByTestId("board-control-hud").waitFor();
  await page.keyboard.press("Escape");
  const presenter = page.getByTestId("sharing-current-presenter");
  await presenter.locator('[role="status"] > span').first().waitFor();
  const durations = () =>
    presenter.evaluate((element) =>
      [...element.querySelectorAll('[role="status"] > span')]
        .map((line) => getComputedStyle(line))
        .filter((style) => style.animationName !== "none")
        .map((style) => style.animationDuration),
    );
  expect(await durations()).toContain("0.16s");
  // 印は、知らせが出ている間だけ board-alert.tsx が盤面の根元に付ける。
  const toggle = (on: boolean) =>
    page.getByTestId("board-header-row").evaluate((header, visible) => {
      header.parentElement?.toggleAttribute(
        "data-board-alert-visible",
        visible,
      );
    }, on);
  await toggle(true);
  expect(new Set(await durations())).toEqual(new Set(["0.001s"]));
  // 知らせは 2.5 秒出る。帯の動き（0.16 秒）より長く待ってから消す。
  await page.waitForTimeout(400);
  await toggle(false);
  expect(
    await presenter.evaluate(
      (element) =>
        element
          .getAnimations({ subtree: true })
          .filter((animation) => animation.playState === "running").length,
    ),
  ).toBe(0);
});

// 押し間違えた「次の人へ」を戻せるのは短い間だけ。次の人の接続が切れていても、戻す操作を隠さない。
describe.each(sizes([1280, 800], [1024, 768], [900, 768]))(
  "%i×%i",
  (width, height) => {
    test("次の人の接続が切れているとき、「パスする」と「自分の番に戻す」が同じ帯に収まり、帯の幅はふだんと同じ", async () => {
      await page.setViewportSize({ width, height });
      const open = async (story: string) => {
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardheader--${story}&viewMode=story`,
        );
        await page.getByRole("button", { name: "自分の番に戻す" }).waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        return box("sharing-current-presenter");
      };
      const usual = await open("sharing-just-handed-off");
      const both = await open("sharing-just-handed-off-disconnected");
      expect(both.width).toBeCloseTo(usual.width, 0);
      const card = page.getByTestId("sharing-current-presenter");
      const reclaim = card.getByRole("button", { name: "自分の番に戻す" });
      const passBox = await card
        .getByRole("button", { name: /をパスする$/ })
        .boundingBox();
      const reclaimBox = await reclaim.boundingBox();
      if (!passBox || !reclaimBox) throw new Error("操作が見えない");
      expect(passBox.x).toBeGreaterThan(both.x);
      expect(passBox.x + passBox.width).toBeLessThan(reclaimBox.x);
      expect(reclaimBox.x + reclaimBox.width).toBeLessThan(both.x + both.width);
      await reclaim.click({ trial: true });
      expect(overlaps(both, await box("board-control-hud"))).toBe(false);
    });
  },
);

// iPad 縦は帯が右寄せで下の段に出るので、左上のひらめの吹き出しはその上に収まる。
describe.each(sizes([768, 1024]))("%i×%i", (width, height) => {
  test.each(["guide-phase-2-step-2-sharing", "guide-phase-3-step-2-sharing"])(
    "%s で先生の吹き出しが発表者の帯に重ならない",
    async (story) => {
      await page.setViewportSize({ width, height });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--${story}&viewMode=story`,
      );
      await page.getByTestId("board-control-hud").waitFor();
      await page.keyboard.press("Escape");
      await page.evaluate(() => document.fonts.ready);
      const bubble = page.getByTestId("board-character-bubble");
      await bubble.waitFor();
      await expect
        .poll(
          () =>
            bubble.evaluate((element) => getComputedStyle(element).transform),
          { timeout: 3000 },
        )
        .toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
      await page.waitForTimeout(300);
      const bubbleBox = await box("board-character-bubble");
      const presenter = await box("sharing-current-presenter");
      expect(overlaps(bubbleBox, presenter)).toBe(false);
      expect(bubbleBox.y + bubbleBox.height).toBeLessThanOrEqual(presenter.y);
      const controls = await box("board-control-hud");
      expect(overlaps(bubbleBox, controls)).toBe(false);
    },
  );
});

// フリーボードでキャラが次の道具を差し出す吹き出しも、右上の道具のまとまりを隠さない。
// 隠すと、差し出した「タイマー」の絵に届かない。
describe.each(sizes([1280, 800], [1024, 768], [820, 1180], [768, 1024]))(
  "%i×%i",
  (width, height) => {
    test("フリーボードで次の道具を差し出す吹き出しが、右上の操作を隠さない", async () => {
      await page.clock.install();
      await page.setViewportSize({ width, height });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--free-board&viewMode=story`,
      );
      await page.getByTestId("board-control-hud").waitFor();
      await page.keyboard.press("Escape");
      await page.evaluate(() => document.fonts.ready);
      // 付箋が増えないまま 2 分たつと、タイマーを差し出す。
      await page.clock.fastForward(130_000);
      const bubble = page.getByTestId("board-character-bubble");
      await bubble.getByRole("button", { name: "タイマー" }).waitFor();
      await page.clock.fastForward(1_000);
      await page.waitForTimeout(300);
      const bubbleBox = await box("board-character-bubble");
      const controls = await box("board-control-hud");
      expect(overlaps(bubbleBox, controls)).toBe(false);
    });
  },
);
