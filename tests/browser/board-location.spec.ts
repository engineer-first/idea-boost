import { mkdir } from "node:fs/promises";
import { type Browser, chromium, type Locator, type Page } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import { checksWidth, includeMobile, sizes, widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
  await mkdir("test-results/board-layout", { recursive: true });
});
beforeEach(async () => {
  // 900px 以上は中央のステップバーが現在地を示し、左上の現在地カードを出さない。
  // このファイルはカードを検査するため、既定はカードが出る iPad 縦の幅にする。
  page = await browser.newPage({ viewport: { width: 768, height: 1024 } });
  page.setDefaultTimeout(5000);
});
afterEach(async () => {
  await page?.close();
});
afterAll(async () => {
  await browser?.close();
});
async function open(id: string): Promise<void> {
  await page.goto(`${origin}/iframe.html?id=${id}&viewMode=story`);
  await page.getByTestId("board-location-trigger").waitFor();
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.fonts.ready);
}
async function reachable(target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const viewport = page.viewportSize();
  const box = await target.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect(box?.y).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
    viewport?.width ?? 0,
  );
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
    viewport?.height ?? 0,
  );
  expect(
    await target.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      return [
        [x, y],
        [rect.left + 4, y],
        [rect.right - 4, y],
        [x, rect.top + 4],
        [x, rect.bottom - 4],
      ].every(([px, py]) =>
        element.contains(document.elementFromPoint(px, py)),
      );
    }),
  ).toBe(true);
}

test.each([
  [1280, true],
  [900, true],
  [899, false],
  [768, false],
] as const)(
  "幅%iでは左上の現在地と中央のステップバーのどちらか一方だけで現在のステップを示す（広い画面はステップバー：%s）",
  async (width, wide) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardlayout--phase-1-step-2&viewMode=story`,
    );
    await page
      .locator(
        '[data-testid="board-location-card"]:visible, [data-testid="phase-step-trail"]:visible',
      )
      .first()
      .waitFor();
    await page.keyboard.press("Escape");
    expect(await page.getByTestId("board-location-card").isVisible()).toBe(
      !wide,
    );
    expect(await page.getByTestId("phase-step-trail").isVisible()).toBe(wide);
    if (!wide) return;
    // カードの枠が残って左上に空白を作らない。左の列は左上のヒントくんの下から始める（#1680）。
    const slot = await page.getByTestId("board-location-slot").boundingBox();
    const character = await page.getByTestId("board-character").boundingBox();
    expect(slot?.height).toBe(0);
    expect(slot?.y ?? 0).toBeGreaterThanOrEqual(
      (character?.y ?? 0) + (character?.height ?? 0),
    );
  },
);

test.each(sizes([768, 1024], [390, 844]))(
  "%i×%iで全14工程の棒・現在位置・表示幅ごとの高さを保つ（スマホ縦は棒の代わりに上端のタイマーのゲージ）",
  async (width, height) => {
    await page.setViewportSize({ width, height });
    let position = 0;
    for (const [phase, count] of [
      [1, 5],
      [2, 4],
      [3, 5],
    ]) {
      for (let step = 1; step <= count; step++) {
        position++;
        await open(`room-roomboardlayout--phase-${phase}-step-${step}`);
        const card = page.getByTestId("board-location-card");
        expect((await card.boundingBox())?.height).toBe(width >= 901 ? 56 : 44);
        const trigger = page.getByTestId("board-location-trigger");
        if (width < 640) {
          // スマホ縦は進み具合の線を出さず、画面の上端をタイマーのゲージに使う。
          expect(await trigger.getByRole("progressbar").count()).toBe(0);
          const gauge = await page.getByTestId("timer-gauge").boundingBox();
          expect(gauge?.y).toBe(0);
          expect(gauge?.width).toBe(width);
          continue;
        }
        const rail = trigger.getByRole("progressbar", {
          name: "全工程の現在地",
        });
        expect(await rail.getAttribute("aria-valuenow")).toBe(String(position));
        expect(await rail.getAttribute("aria-valuemax")).toBe("14");
        const bars = rail.locator(":scope > span");
        expect(await bars.count()).toBe(14);
        expect(await bars.nth(position - 1).getAttribute("data-current")).toBe(
          "true",
        );
        const boxes = await bars.evaluateAll((elements) =>
          elements.map((element) => {
            const r = element.getBoundingClientRect();
            return { width: r.width, left: r.left, right: r.right };
          }),
        );
        const widths = boxes.map((box) => box.width);
        expect(Math.min(...widths)).toBeGreaterThan(0);
        expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.1);
        const cardBox = await card.boundingBox();
        expect(boxes[0].left).toBeGreaterThanOrEqual(cardBox?.x ?? 0);
        expect(boxes[13].right).toBeLessThanOrEqual(
          (cardBox?.x ?? 0) + (cardBox?.width ?? 0),
        );
        const textBox = await trigger
          .getByTestId("board-location-step")
          .boundingBox();
        expect((await rail.boundingBox())?.y).toBeGreaterThanOrEqual(
          (textBox?.y ?? 0) + (textBox?.height ?? 0),
        );
      }
    }
  },
);

test.each(sizes([542, 618], [390, 844]))(
  "%i×%iでも現在地の位置と幅を保って直下に手順を開く",
  async (width, height) => {
    await page.setViewportSize({ width, height });
    await open("room-roomboardlayout--phase-2-step-1");
    const trigger = page.getByRole("button", { name: /現在地/ });
    const card = page.getByTestId("board-location-card");
    // スマホ縦の札は開くと流れを読める幅に広がるので、入口の位置（左上）だけを保つ。
    const place = async () => {
      const box = await trigger.boundingBox();
      return width < 640 ? { x: box?.x, y: box?.y } : box;
    };
    const before = await trigger.boundingBox();
    const beforePlace = await place();
    await trigger.click();
    expect(await place()).toEqual(beforePlace);
    const expanded = await card.boundingBox();
    expect(expanded).not.toBeNull();
    expect(expanded?.y).toBe((before?.y ?? 0) - 1);
    expect(expanded?.height).toBeGreaterThan(before?.height ?? 0);
    await page.getByRole("tab", { name: /アイデア/ }).click();
    await reachable(
      page
        .getByRole("list", { name: "このフェーズの全手順" })
        .locator("li")
        .last(),
    );
    expect(await place()).toEqual(beforePlace);
    await trigger.click();
    expect(await trigger.boundingBox()).toEqual(before);
  },
);

test("画面を狭めても現在地は横に広がらず、開いた詳細も同じ幅を保つ", async () => {
  await open("room-roomboardlayout--phase-2-step-2");
  const card = page.getByTestId("board-location-card");
  const trigger = page.getByRole("button", { name: /現在地/ });
  let previousWidth = Number.POSITIVE_INFINITY;
  for (const width of widths(899, 768, 640, 639, 637, 542, 390)) {
    await page.setViewportSize({ width, height: 618 });
    const compact = await card.boundingBox();
    expect(compact).not.toBeNull();
    expect(compact?.width).toBeLessThanOrEqual(previousWidth);
    previousWidth = compact?.width ?? 0;
    await reachable(trigger);
    const before = await trigger.boundingBox();
    await trigger.click();
    if (width < 640) {
      // スマホ縦の札は小さいので、開いた流れは読める幅に広げ、入口の位置だけを保つ。
      const opened = await trigger.boundingBox();
      expect({ x: opened?.x, y: opened?.y }).toEqual({
        x: before?.x,
        y: before?.y,
      });
      expect((await card.boundingBox())?.width).toBeGreaterThanOrEqual(
        previousWidth,
      );
    } else {
      expect(await trigger.boundingBox()).toEqual(before);
      expect((await card.boundingBox())?.width).toBe(previousWidth);
    }
    await reachable(page.getByTestId("board-current-step"));
    await trigger.click();
  }
});

test.each(sizes([768, 1024], [390, 844]))(
  "%i×%iで2状態・3フェーズ・長い作業名・一覧・閉じた後の操作へ到達できる",
  async (width, height) => {
    await page.setViewportSize({ width, height });
    await open("room-roomboardlayout--phase-3-step-3");
    const trigger = page.getByRole("button", { name: /現在地/ });
    const card = page.getByTestId("board-location-card");
    const reference = page.getByRole("button", { name: "決定した課題" });
    const canvas = page.getByTestId("board-canvas");
    const boxes = await Promise.all([
      reference.boundingBox(),
      canvas.boundingBox(),
    ]);
    await reachable(trigger);
    await page.screenshot({
      path: `test-results/board-layout/location-${width}-compact.png`,
    });
    await trigger.click();
    expect(await card.getAttribute("data-state")).toBe("expanded");
    await reachable(page.getByTestId("board-current-step"));
    expect(
      await page.getByTestId("board-current-step").textContent(),
    ).toContain("価値×実現のしやすさで評価");
    expect(
      await Promise.all([reference.boundingBox(), canvas.boundingBox()]),
    ).toEqual(boxes);
    expect(
      await page
        .getByRole("tab", { name: /アイデア/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
    const list = page.getByRole("list", { name: "このフェーズの全手順" });
    expect(await list.locator("li").count()).toBe(5);
    expect(await list.locator('[aria-current="step"]').textContent()).toContain(
      "価値×実現のしやすさで評価",
    );
    for (const row of await list.locator("li").all()) await reachable(row);
    for (const tab of await page
      .getByRole("tablist", { name: "3つのフェーズの手順" })
      .getByRole("tab")
      .all())
      await reachable(tab);
    await reachable(trigger);
    await page.screenshot({
      path: `test-results/board-layout/location-${width}-steps.png`,
    });
    await page.getByRole("tab", { name: /問い/ }).click();
    expect(await list.locator("li").count()).toBe(4);
    expect(await trigger.textContent()).toContain("③アイデア");
    expect(await trigger.getByTestId("board-location-step").textContent()).toBe(
      "2軸評価",
    );
    // スマホ縦は進み具合の線を出さない（上端はタイマーのゲージ）。
    if (width >= 640)
      expect(
        await trigger.getByRole("progressbar").getAttribute("aria-valuenow"),
      ).toBe("12");
    await trigger.click();
    await trigger.click();
    expect(
      await page
        .getByRole("tab", { name: /アイデア/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
    await page.keyboard.press("Escape");
    expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(
      true,
    );
    expect(await page.getByTestId("step-guide").count()).toBe(0);
    // スマホ縦は右上のボタンの代わりに、下端のつまみで進む。
    await reachable(
      width < 640
        ? page
            .getByTestId("pull-to-advance")
            .getByRole("button", { name: "次のステップへ" })
        : page.getByRole("button", { name: "次のステップへ", exact: true }),
    );
    await open("room-roomboardlayout--phase-3-step-1");
    const hint = page.getByRole("button", {
      name: "考えるヒントを開く",
    });
    await reachable(hint);
    const notes = page.getByTestId("private-notes-toolbar");
    expect(await notes.getAttribute("data-presentation")).toBe("workspace");
    expect(await notes.isVisible()).toBe(true);
    await page.getByRole("button", { name: /現在地/ }).click();
    await page.getByRole("button", { name: /現在地/ }).click();
    await reachable(hint);
    expect(await notes.isVisible()).toBe(true);
  },
);

test("実際の付箋を押すと手順を畳むと同時に選択し、カメラと参照欄を保持する", async () => {
  await open("room-roomboardlayout--phase-3-step-3");
  const reference = page.getByRole("button", { name: "決定した課題" });
  await reference.click();
  const canvas = page.getByTestId("board-canvas");
  const before = await canvas.boundingBox();
  const trigger = page.getByRole("button", { name: /現在地/ });
  await trigger.click();
  // 開いた手順の下に隠れない、右側の付箋を押す。
  const note = page.getByTestId("note-card").last();
  await note.getByRole("button", { name: "付箋", exact: true }).click();
  expect(await trigger.getAttribute("aria-expanded")).toBe("false");
  expect(await note.getAttribute("data-selected")).toBe("true");
  expect(await reference.getAttribute("aria-expanded")).toBe("true");
  expect(await canvas.boundingBox()).toEqual(before);
});

test("キーボードで3フェーズを直接閲覧し、上の入口とEscapeで閉じる", async () => {
  await open("room-roomboardlayout--phase-2-step-1");
  const trigger = page.getByRole("button", { name: /現在地/ });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect
    .poll(() =>
      page
        .getByRole("tab", { name: /問い/ })
        .evaluate((el) => el === document.activeElement),
    )
    .toBe(true);
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() =>
      page.getByRole("tab", { name: /アイデア/ }).getAttribute("aria-selected"),
    )
    .toBe("true");
  expect(
    await page.getByRole("tab", { name: /問い/ }).getAttribute("aria-current"),
  ).toBe("step");
  expect(await trigger.textContent()).toContain("②問い");
  expect(await trigger.getByTestId("board-location-step").textContent()).toBe(
    "個人",
  );
  expect(
    await trigger.getByRole("progressbar").getAttribute("aria-valuenow"),
  ).toBe("6");
  await page.keyboard.press("Escape");
  expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(
    true,
  );
  await page.keyboard.press("Enter");
  expect(
    await page.getByRole("tab", { name: /問い/ }).getAttribute("aria-selected"),
  ).toBe("true");
  await page.keyboard.press("Enter");
  expect(await trigger.getAttribute("aria-expanded")).toBe("false");
});

test.skipIf(!includeMobile)(
  "手順一覧にキーボードフォーカスが見え、短い画面でも末尾までスクロールできる",
  async () => {
    await page.setViewportSize({ width: 360, height: 320 });
    await open("room-roomboardlayout--phase-3-step-3");
    const trigger = page.getByRole("button", { name: /現在地/ });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const panel = page.getByRole("tabpanel");
    expect(await panel.evaluate((el) => el === document.activeElement)).toBe(
      true,
    );
    const outline = await panel.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
      };
    });
    expect(outline.style).toBe("solid");
    expect(outline.width).toBeGreaterThanOrEqual(2);
    await page.keyboard.press("End");
    await expect
      .poll(() => panel.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
    await reachable(panel.getByRole("listitem").last());
    await page.keyboard.press("Escape");
    expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(
      true,
    );
  },
);

test.each(
  (
    [
      [768, 1024, "auth-required"],
      [390, 844, "auth-required"],
    ] as const
  ).filter(([width]) => checksWidth(width)),
)(
  "%i×%iの%sでも接続案内とマイ付箋を保って現在地と全手順へ到達できる",
  async (width, height, state) => {
    await page.setViewportSize({ width, height });
    await open(`room-roomboardlayout--${state}`);
    const trigger = page.getByRole("button", { name: /現在地/ });
    const notice = page.getByTestId("board-connection-status");
    const notes = page.getByTestId("private-notes-toolbar");
    const scroll = page.getByTestId("private-notes-scroll");
    await scroll.evaluate((el) => {
      el.scrollTop = 80;
    });
    const scrollTop = await scroll.evaluate((el) => el.scrollTop);
    const before = await Promise.all([
      notice.boundingBox(),
      notes.boundingBox(),
    ]);
    await page.screenshot({
      path: `test-results/board-layout/location-${state}-${width}-compact.png`,
    });
    await reachable(trigger);
    await trigger.click();
    const card = await page.getByTestId("board-location-card").boundingBox();
    expect(card?.y).toBeGreaterThanOrEqual(0);
    expect((card?.y ?? 0) + (card?.height ?? 0)).toBeLessThanOrEqual(height);
    for (const tab of await page
      .getByTestId("board-location-card")
      .getByRole("tab")
      .all())
      await reachable(tab);
    const list = page.getByRole("list", { name: "このフェーズの全手順" });
    for (const row of await list.locator("li").all()) await reachable(row);
    await reachable(trigger);
    expect(
      await Promise.all([notice.boundingBox(), notes.boundingBox()]),
    ).toEqual(before);
    await page.screenshot({
      path: `test-results/board-layout/location-${state}-${width}-expanded.png`,
    });
    await page.keyboard.press("Escape");
    await reachable(trigger);
    if ((await notes.getAttribute("data-presentation")) === "workspace") {
      expect(await notes.isVisible()).toBe(true);
    } else {
      await reachable(page.getByTestId("private-notes-scroll"));
    }
    expect(await scroll.evaluate((el) => el.scrollTop)).toBe(scrollTop);
    const link = notice.getByRole("link");
    if (await link.count()) await reachable(link);
  },
);

test.each(sizes([768, 1024]))(
  "%i×%iでフィードバックの対象・未送信入力・復帰先を保持する",
  async (width, height) => {
    await page.setViewportSize({ width, height });
    await open("room-roomboardview--with-feedback");
    const location = page.getByRole("button", { name: /現在地/ });
    await location.click();
    const trigger = page.getByRole("button", { name: "ルームメニューを開く" });
    await trigger.click();
    await reachable(
      page.getByRole("button", { name: "フィードバック", exact: true }),
    );
    await page
      .getByRole("button", { name: "フィードバック", exact: true })
      .click();
    expect(await location.getAttribute("aria-expanded")).toBe("false");
    await expect
      .poll(() =>
        page
          .getByRole("heading", { name: "フィードバック", exact: true })
          .evaluate((el) => el === document.activeElement),
      )
      .toBe(true);
    expect(await page.getByLabel("対象", { exact: true }).inputValue()).toBe(
      "1-1",
    );
    await page.getByLabel("対象", { exact: true }).selectOption("app");
    const body = page.getByRole("textbox", { name: "文章（任意）" });
    await body.fill("後で送る意見");
    await page.getByRole("button", { name: "入力欄を閉じる" }).click();
    expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(
      true,
    );
    await trigger.click();
    await page
      .getByRole("button", { name: "フィードバック", exact: true })
      .click();
    expect(await page.getByLabel("対象", { exact: true }).inputValue()).toBe(
      "app",
    );
    expect(await body.inputValue()).toBe("後で送る意見");
    await page.keyboard.press("Escape");
    expect(await trigger.evaluate((el) => el === document.activeElement)).toBe(
      true,
    );
  },
);

// 高さが小さいときも、展開中のタブと上の閉じる入口を下部HUDが覆わない。
test.skipIf(!includeMobile).each([3, 4, 5])(
  "360×320の3-%iでも現在地の直下の手順と上の開閉操作へ到達できる",
  async (step) => {
    await page.setViewportSize({ width: 360, height: 320 });
    await open(`room-roomboardlayout--phase-3-step-${step}`);
    const trigger = page.getByRole("button", { name: /現在地/ });
    await trigger.click();
    for (const tab of await page.getByRole("tab").all()) await reachable(tab);
    await reachable(
      page
        .getByRole("list", { name: "このフェーズの全手順" })
        .locator("li")
        .last(),
    );
    await reachable(trigger);
    await trigger.click();
  },
);

const nextLabels = [
  ["共有", "整理", "投票", "決定", "問い"],
  ["共有", "投票", "決定", "アイデア"],
  ["共有", "2軸評価", "投票", "決定", "成果"],
];
// スマホ縦の札は「次：」を出さず、開いた全体の流れで読む。
// 個人に戻れる間は札の左端に「↶ 個人」を並べ、札の幅を保つため「次：」を隠す（#2036）。
test.each(sizes([768, 1024]))(
  "%i×%iで14工程の現在地と次（戻れる間は「↶ 個人」）をHUD用の高さで同じ行に収める",
  async (width, height) => {
    await page.setViewportSize({ width, height });
    for (const [index, labels] of nextLabels.entries()) {
      for (const [step, label] of labels.entries()) {
        await open(`room-roomboardlayout--phase-${index + 1}-step-${step + 1}`);
        const trigger = page.getByTestId("board-location-trigger");
        const restart = page.getByTestId("board-location-restart");
        const canRestart = await restart.isVisible();
        await expect(
          trigger.getByText(`次：${label}`, { exact: true }).isVisible(),
          `${index + 1}-${step + 1}`,
        ).resolves.toBe(!canRestart);
        const measurements = await trigger.evaluate((element) => {
          const action = element.firstElementChild;
          const children = [
            ...(action?.children ?? []),
            element.children[1],
          ].map((child) => child.getBoundingClientRect());
          const rail = element.querySelector('[role="progressbar"]');
          const railRect = rail?.getBoundingClientRect();
          return {
            height: element
              .closest('[data-testid="board-location-card"]')
              ?.getBoundingClientRect().height,
            railCount: rail?.children.length,
            railTop: railRect?.top,
            // 隠した「次：」（display: none）は並びの比較から外す。
            rects: children
              .filter((r) => r.width > 0 || r.height > 0)
              .map((r) => ({
                left: r.left,
                right: r.right,
                top: r.top,
                bottom: r.bottom,
              })),
            overflow: element.scrollWidth > element.clientWidth,
          };
        });
        expect(measurements.height).toBe(width >= 901 ? 56 : 44);
        if (canRestart) {
          // 「↶ 個人」は現在地の左に同じ行で並び、札の高さに収まる。
          const restartBox = await restart.boundingBox();
          const triggerBox = await trigger.boundingBox();
          expect(restartBox && triggerBox).toBeTruthy();
          if (restartBox && triggerBox) {
            expect(restartBox.x + restartBox.width).toBeLessThanOrEqual(
              triggerBox.x + 1,
            );
            expect(restartBox.height).toBeLessThanOrEqual(
              measurements.height ?? 0,
            );
          }
        }
        expect(measurements.railCount).toBe(14);
        expect(measurements.railTop).toBeGreaterThanOrEqual(
          Math.max(...measurements.rects.map((rect) => rect.bottom)),
        );
        expect(measurements.overflow).toBe(false);
        for (let i = 1; i < measurements.rects.length; i++) {
          expect(measurements.rects[i].left).toBeGreaterThanOrEqual(
            measurements.rects[i - 1].right,
          );
          expect(measurements.rects[i].top).toBeLessThan(
            measurements.rects[0].bottom,
          );
        }
      }
    }
  },
);

// 「↶ 個人」は戻る補助の操作なので、次への主色の面（青地・白）と今のステップの水色と見分ける。
// 白地・青の枠・青の文字と矢印にし、ホバーで淡い青の面にする（#2036、2026-12-10 のオーナーの指定）。
test.each(sizes([1280, 800], [768, 1024], [390, 844]))(
  "%i×%iで「↶ 個人」は白地に青の枠と文字で、ホバーで淡い青になる",
  async (width, height) => {
    await page.setViewportSize({ width, height });
    // 広い画面は現在地の札を出さず、ステップバーに「↶ 個人」を置く。
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardlayout--phase-1-step-3&viewMode=story`,
    );
    await page.evaluate(() => document.fonts.ready);
    const restart = page
      .getByTestId(
        width >= 900 ? "phase-step-trail-restart" : "board-location-restart",
      )
      .first();
    await restart.waitFor();
    const colors = () =>
      restart.evaluate((el) => {
        const style = getComputedStyle(el);
        const icon = el.querySelector("svg");
        return {
          background: style.backgroundColor,
          border: style.borderTopColor,
          borderWidth: style.borderTopWidth,
          color: style.color,
          icon: icon ? getComputedStyle(icon).color : null,
        };
      });
    const primary = "rgb(3, 94, 222)";
    expect(await colors()).toEqual({
      background: "rgb(255, 255, 255)",
      border: primary,
      borderWidth: "1px",
      color: primary,
      icon: primary,
    });
    await page.mouse.move(0, 0);
    await restart.hover();
    await expect
      .poll(async () => (await colors()).background)
      .toBe("rgb(232, 241, 255)");
  },
);
