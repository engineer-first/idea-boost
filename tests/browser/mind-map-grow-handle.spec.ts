import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { type Box, boxOf } from "./geometry";
import { byViewport } from "./viewports";

// マインドマップで、子のある付箋の＋は、すぐ下の兄弟（これも子がある）のたたむボタンにも、右に並ぶ子にも
// 押せる範囲を取られず、取りもしない。マウスなら、選ばずに指しただけでも＋まで動いて押せる。
const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
});
afterEach(async () => {
  await page?.context().close();
});

/** その点を押したときに押されるボタンの名前（ボタンでなければ付箋の id か null）。 */
function pressedAt(point: { x: number; y: number }): Promise<string | null> {
  return page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    const button = element?.closest("button");
    const label = button?.getAttribute("aria-label");
    if (label && label !== "付箋") return label;
    return (
      element
        ?.closest("[data-testid^='board-note-']")
        ?.getAttribute("data-testid") ?? null
    );
  }, point);
}

const centerOf = (box: Box) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

async function open(width: number, height: number, touch: boolean) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: "reduce",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-roomboardview--mind-map-auto-layout&viewMode=story`,
  );
}

/** 付箋の右の真ん中にある、たたむボタンの位置。 */
async function toggleOf(noteBox: Box): Promise<Box> {
  for (const toggle of await page
    .getByRole("button", { name: "枝をたたむ" })
    .all()) {
    const box = await toggle.boundingBox();
    if (
      box &&
      box.x > noteBox.x + noteBox.width - 1 &&
      Math.abs(centerOf(box).y - centerOf(noteBox).y) < 2
    )
      return box;
  }
  throw new Error("たたむボタンが見つからない");
}

// 指で触る端末は押せる範囲が広いので、iPad 縦をタッチで開いて確かめる（スマホ縦では、この story の
// ＋は画面の右の外に出る）。
describe.each(
  byViewport(
    { width: 1024, height: 768, touch: false },
    { width: 1440, height: 900, touch: false },
    { width: 820, height: 1180, touch: true },
  ),
)("$width×$height タッチ:$touch", ({ width, height, touch }) => {
  test("選んだ付箋の＋は、隣の枝のたたむボタンとも子とも押せる範囲を重ねない", async () => {
    await open(width, height, touch);
    // 「食べ物」も、すぐ下の「展示」も子を持つ。
    const food = page.getByTestId("board-note-map-food");
    await food.getByRole("button", { name: "付箋" }).click();
    const grow = await boxOf(food.getByRole("button", { name: "枝を伸ばす" }));
    // 出ている＋は、縮んだままにならず 24px で見える。
    expect(grow.width).toBeCloseTo(24, 0);
    expect(grow.height).toBeCloseTo(24, 0);
    // ＋の真ん中と上下の端で、＋そのものが押される。
    for (const dy of [0, -grow.height / 2 + 2, grow.height / 2 - 2])
      expect(
        await pressedAt({ x: centerOf(grow).x, y: centerOf(grow).y + dy }),
      ).toBe("枝を伸ばす");
    // 「食べ物」と「展示」のたたむボタンは、見えている所のどこでも押せる（＋に取られない）。
    for (const id of ["map-food", "map-show"]) {
      const toggle = await toggleOf(
        await boxOf(page.getByTestId(`board-note-${id}`)),
      );
      for (const point of [
        { x: toggle.x + 2, y: centerOf(toggle).y },
        { x: toggle.x + toggle.width - 2, y: centerOf(toggle).y },
        { x: centerOf(toggle).x, y: toggle.y + 2 },
        { x: centerOf(toggle).x, y: toggle.y + toggle.height - 2 },
      ])
        expect(await pressedAt(point), id).toBe("枝をたたむ");
    }
    // たたむボタンから＋までの間に、どちらも押せないすき間は無い。
    if (!touch) {
      const toggle = await toggleOf(await boxOf(food));
      for (const dy of [-4, 0, 4])
        for (let x = centerOf(toggle).x; x <= centerOf(grow).x; x += 0.5)
          expect(
            await pressedAt({ x, y: centerOf(toggle).y + dy }),
            `たたむボタンの真ん中から右へ ${x - centerOf(toggle).x}px・下へ ${dy}px`,
          ).toMatch(/^枝を(たたむ|伸ばす)$/);
    }
    // 右に並ぶ子（焼きそば・クレープ）は、左端まで子が押される。
    for (const id of ["map-yakisoba", "map-crepe"]) {
      const child = await boxOf(page.getByTestId(`board-note-${id}`));
      expect(
        await pressedAt({ x: child.x + 1, y: centerOf(child).y }),
        id,
      ).toBe(`board-note-${id}`);
    }
    // 押すと子の書きかけが出て、隣の「展示」はたたまれない。
    await page.mouse.click(centerOf(grow).x, centerOf(grow).y);
    await page.getByRole("textbox", { name: "枝の先に書く" }).waitFor();
    await expect
      .poll(() => page.getByTestId("board-note-map-photo").isVisible())
      .toBe(true);
  });

  // 600ms は、指すのをやめた＋が消えるまで（360ms）より長い。
  test.skipIf(touch).each([
    ["ボタンの上", 0],
    ["ボタンの上", 600],
    ["ボタンと＋の間", 600],
  ] as const)(
    "選ばずに指しただけでも、たたむボタンの上を通って＋まで動いて押せる（%sで %dms 止まる）",
    async (place, rest) => {
      await open(width, height, touch);
      const show = await boxOf(page.getByTestId("board-note-map-show"));
      const toggle = await toggleOf(show);
      const grow = await page
        .getByTestId("board-note-map-show")
        .getByRole("button", { name: "枝を伸ばす", includeHidden: true })
        .boundingBox();
      if (!grow) throw new Error("＋の位置が取れない");
      // 付箋の真ん中から、たたむボタンの上を通って＋へ動かす。
      await page.mouse.move(centerOf(show).x, centerOf(show).y);
      await page.mouse.move(centerOf(toggle).x, centerOf(toggle).y, {
        steps: 4,
      });
      if (place === "ボタンと＋の間")
        await page.mouse.move(
          (toggle.x + toggle.width + grow.x) / 2,
          centerOf(toggle).y + 4,
          { steps: 4 },
        );
      await page.waitForTimeout(rest);
      await page.mouse.move(centerOf(grow).x, centerOf(grow).y, { steps: 4 });
      expect(await pressedAt(centerOf(grow))).toBe("枝を伸ばす");
      await page.mouse.down();
      await page.mouse.up();
      await page.getByRole("textbox", { name: "枝の先に書く" }).waitFor();
    },
  );
});

// 部屋を開いた時は線を動かさず、枝を広げた時だけ親から子へ伸ばす。動きを減らす設定では何も動かさない。
test.each(["no-preference", "reduce"] as const)(
  "枝の線・枚数の丸・＋の動き（動きを減らす設定：%s）",
  async (reducedMotion) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion,
    });
    page = await context.newPage();
    page.setDefaultTimeout(5000);
    // 始まった動きの名前（CSS の animation）と、動いた値（transition）を集める。
    await page.addInitScript(() => {
      const started: string[] = [];
      Object.assign(window, { started });
      const note = (event: Event, name: string) => {
        const target = event.target as Element;
        const part = target.closest("[data-side]")
          ? "＋"
          : target.closest("[aria-expanded]")
            ? "丸"
            : target.closest("[data-branch-child]")
              ? "線"
              : null;
        if (part) started.push(`${part}:${name}`);
      };
      document.addEventListener("animationstart", (event) =>
        note(event, "animation"),
      );
      document.addEventListener("transitionrun", (event) => {
        if (event.propertyName === "scale") note(event, "scale");
      });
    });
    const started = () =>
      page.evaluate(() => [
        ...new Set((window as unknown as { started: string[] }).started),
      ]);
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardview--mind-map-auto-layout&viewMode=story`,
    );
    const food = page.getByTestId("board-note-map-food");
    const toggle = await toggleOf(await boxOf(food));
    await page.waitForTimeout(400);
    expect(await started()).toEqual([]);
    await page.mouse.click(centerOf(toggle).x, centerOf(toggle).y);
    const expand = page.getByRole("button", { name: /たたんだ枝を広げる/ });
    await expand.waitFor();
    await page.waitForTimeout(300);
    await expand.click();
    await page.getByTestId("board-note-map-crepe").waitFor();
    await food.hover();
    await page.waitForTimeout(400);
    const moved = await started();
    if (reducedMotion === "reduce") expect(moved).toEqual([]);
    else
      expect(moved).toEqual(
        expect.arrayContaining(["線:animation", "丸:animation", "＋:scale"]),
      );
  },
);
