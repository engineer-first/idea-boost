import { mkdir } from "node:fs/promises";
import { type Browser, chromium, type Page } from "playwright";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest";
import { flowOpener } from "./step-guide-opener";
import { checksWidth, includeMobile, widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/board-layout";
let browser: Browser;
let page: Page;

beforeAll(async () => {
  await vi.waitFor(
    async () => {
      const response = await fetch(`${origin}/index.json`);
      expect(response.ok).toBe(true);
      // 静的サーバーが接続を閉じる前に応答本文を最後まで消費する。
      await response.arrayBuffer();
    },
    { timeout: 90_000, interval: 1000 },
  );
  await mkdir(output, { recursive: true });
  browser = await chromium.launch();
});
beforeEach(async () => {
  page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
});
afterEach(async () => {
  await page?.close();
});
afterAll(async () => {
  await browser?.close();
});

async function openStory(id: string, args?: string): Promise<void> {
  await page.goto(
    `${origin}/iframe.html?id=${id}&viewMode=story${args ? `&args=${args}` : ""}`,
  );
  await page.locator("#storybook-root > *").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}

async function expectLayout(): Promise<void> {
  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
  const boxes = await page
    .locator(
      [
        '[data-testid="board-context-hud"]',
        '[data-testid="board-control-hud"]',
        '[data-testid="board-connection-status"]',
        '[data-testid="board-failure-notice"]',
        '[data-testid="board-help-panel"] > div',
        '[data-testid="private-notes-toolbar"]',
        '[data-testid="board-tools-hud"]',
        '[data-testid="vote-palette-hud"] > *',
      ].join(","),
    )
    .evaluateAll((elements) =>
      elements.map((element) => ({
        id: element.getAttribute("data-testid") ?? "help",
        presentation: element.getAttribute("data-presentation"),
        ...element.getBoundingClientRect().toJSON(),
      })),
    );
  for (const box of boxes) {
    expect(box.left, box.id).toBeGreaterThanOrEqual(0);
    expect(box.top, box.id).toBeGreaterThanOrEqual(0);
    expect(box.right, box.id).toBeLessThanOrEqual(viewport.width);
    expect(box.bottom, box.id).toBeLessThanOrEqual(viewport.height);
  }
  const collisionBoxes = boxes.filter(
    (box) =>
      !(box.id === "private-notes-toolbar" && box.presentation === "workspace"),
  );

  for (let i = 0; i < collisionBoxes.length; i++) {
    for (const other of collisionBoxes.slice(i + 1)) {
      const box = collisionBoxes[i];
      const overlap =
        Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 &&
        Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1;
      expect(overlap, `${box.id} / ${other.id}`).toBe(false);
    }
  }
  expect(
    await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    })),
  ).toEqual(viewport);
}

test("マイ付箋は0枚・1枚・多数件で展開寸法を固定し、一覧だけをスクロールする", async () => {
  const states = ["empty", "single", "many"] as const;
  const measurements = [];

  for (const state of states) {
    await openStory(`notes-privatenotestoolbar--${state}`);
    const toolbar = page.getByTestId("private-notes-toolbar");
    const scroll = page.getByTestId("private-notes-scroll");
    const box = await toolbar.boundingBox();
    const measurement = await toolbar.evaluate((element) => {
      const title = element.querySelector('[data-slot="card-title"]');
      const css = title ? getComputedStyle(title) : null;
      return {
        height: element.getBoundingClientRect().height,
        width: element.getBoundingClientRect().width,
        titleTextAlign: css?.textAlign,
      };
    });
    measurements.push({
      state,
      ...measurement,
      left: box?.x ?? null,
      top: box?.y ?? null,
      right: box ? box.x + box.width : null,
      bottom: box ? box.y + box.height : null,
      scrollHeight: await scroll.evaluate((element) => element.scrollHeight),
      clientHeight: await scroll.evaluate((element) => element.clientHeight),
      overflowY: await scroll.evaluate(
        (element) => getComputedStyle(element).overflowY,
      ),
    });
    await page.screenshot({ path: `${output}/private-notes-${state}.png` });
  }

  expect(new Set(measurements.map(({ height }) => height)).size).toBe(1);
  expect(new Set(measurements.map(({ width }) => width)).size).toBe(1);
  expect(measurements.every(({ width }) => width <= 240)).toBe(true);
  expect(measurements.every(({ left }) => (left ?? -Infinity) >= 0)).toBe(true);
  expect(measurements.every(({ top }) => (top ?? -Infinity) >= 0)).toBe(true);
  expect(measurements.every(({ right }) => (right ?? Infinity) <= 1280)).toBe(
    true,
  );
  expect(measurements.every(({ bottom }) => (bottom ?? Infinity) <= 720)).toBe(
    true,
  );
  expect(
    measurements.every(({ titleTextAlign }) => titleTextAlign === "start"),
  ).toBe(true);
  expect(measurements.every(({ overflowY }) => overflowY === "auto")).toBe(
    true,
  );

  const many = measurements.find(({ state }) => state === "many");
  expect(many?.scrollHeight).toBeGreaterThan(many?.clientHeight ?? Infinity);
});

const steps = [
  "1-1",
  "1-2",
  "1-3",
  "1-4",
  "1-5",
  "2-1",
  "2-2",
  "2-3",
  "2-4",
  "3-1",
  "3-2",
  "3-3",
  "3-4",
  "3-5",
];
test.each(steps)(
  "1280×720: %s の主要領域が重ならず画面内に収まる",
  async (step) => {
    const [phase, number] = step.split("-");
    await openStory(`room-roomboardlayout--phase-${phase}-step-${number}`);
    await page.getByTestId("board-control-hud").waitFor();
    // 集計ステップは結果ダイアログを閉じたボード本体も検査する。
    await page.keyboard.press("Escape");
    await expectLayout();
    await page.screenshot({ path: `${output}/${step}.png` });
  },
);

test("左右の開閉は独立し、多数の付箋とヒントは内部スクロールで末尾に到達できる", async () => {
  await openStory("room-roomboardlayout--phase-3-step-1");
  await page.getByRole("button", { name: "考えるヒントを開く" }).click();
  expect(await page.getByTestId("board-scroller").isVisible()).toBe(false);
  const toolbar = page.getByTestId("private-notes-toolbar");
  expect(await toolbar.getAttribute("data-presentation")).toBe("workspace");
  const beforeToolbar = await toolbar.boundingBox();
  const scroll = page.getByTestId("private-notes-scroll");
  const size = await scroll.evaluate((e) => ({
    height: e.clientHeight,
    scroll: e.scrollHeight,
  }));
  expect(size.height).toBeGreaterThan(150);
  expect(size.height).toBeLessThan(size.scroll);
  await scroll.evaluate((e) => {
    e.scrollTop = e.scrollHeight;
  });
  expect(await scroll.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  const last = await scroll
    .locator('[data-testid="note-card"]')
    .last()
    .boundingBox();
  const bounds = await scroll.boundingBox();
  expect(last ? last.y + last.height : Infinity).toBeLessThanOrEqual(
    (bounds?.y ?? 0) + (bounds?.height ?? 0),
  );
  await page.getByRole("tab", { name: "発想を広げる" }).click();
  const help = page.locator("#board-help-content");
  await help.getByRole("button", { name: /ほかの観点を見る/ }).click();
  expect(await help.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(
    true,
  );
  await help.evaluate((e) => {
    e.scrollTop = e.scrollHeight;
  });
  expect(await help.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await expectLayout();
  await page.screenshot({ path: `${output}/both-panels.png` });
  await page.getByRole("button", { name: "考えるヒントを閉じる" }).click();
  expect(
    await page
      .getByTestId("private-notes-toolbar")
      .getAttribute("data-expanded"),
  ).toBe("true");
  expect(await toolbar.boundingBox()).toEqual(beforeToolbar);
  expect(
    await page.evaluate(
      () =>
        document
          .elementFromPoint(180, 500)
          ?.closest('[data-testid="board-help-panel"]') === null,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "考えるヒントを開く" }).click();
  expect(
    await page
      .getByRole("tab", { name: "発想を広げる" })
      .getAttribute("aria-selected"),
  ).toBe("true");
  await expectLayout();
});

test.each(["reconnecting", "participant"])(
  "%s でも配置を保ち長い決定文の全文を読める",
  async (variant) => {
    await openStory(`room-roomboardlayout--${variant}`);
    await expectLayout();
    await page.getByText("決定した課題", { exact: true }).click();
    const content = page.getByTestId("board-context-hud");
    expect(await content.textContent()).toContain("全員が自分の考えを伝え");
    expect(await content.textContent()).toContain("決定した問い");
    await expectLayout();
  },
);

for (const [phase, reference] of [
  [2, "issue"],
  [3, "hmw"],
] as const) {
  test(`${phase}-1の広い画面では入力欄を中央に置き、付箋を左から右へ並べる`, async () => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openStory(`room-roomboardlayout--phase-${phase}-step-1`);

    const workspace = page.getByTestId("private-notes-toolbar");
    const panel = await workspace.boundingBox();
    const composer = await workspace
      .getByRole("textbox", { name: "付箋を書く" })
      .boundingBox();
    const cards = workspace
      .getByTestId("private-notes-list")
      .getByTestId("note-card");
    const first = await cards.nth(0).boundingBox();
    const second = await cards.nth(1).boundingBox();
    if (!panel || !composer || !first || !second)
      throw new Error("入力欄または付箋がありません");
    expect(composer.x + composer.width / 2).toBeCloseTo(
      panel.x + panel.width / 2,
      0,
    );
    expect(first.x).toBeLessThan(composer.x);
    expect(first.y).toBeGreaterThan(composer.y + composer.height);
    expect(second.x).toBeGreaterThan(first.x + first.width);
    expect(second.y).toBeCloseTo(first.y, 0);
  });

  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
  ] as const) {
    test(`${phase}-1 ${width}×${height}pxで参照情報は付箋と入力欄に重ならない`, async () => {
      await page.setViewportSize({ width, height });
      await openStory(`room-roomboardlayout--phase-${phase}-step-1`);

      const referenceNote = page
        .getByTestId(`board-reference-${reference}-content`)
        .locator("xpath=..");
      const composer = page
        .getByTestId("private-notes-toolbar")
        .getByRole("textbox", { name: "付箋を書く" });
      expect(await referenceNote.isVisible()).toBe(true);
      expect(await composer.isVisible()).toBe(true);

      const referenceBox = await referenceNote.boundingBox();
      if (!referenceBox) throw new Error("参照付箋が見つかりません");
      const cardBoxes = await page
        .getByTestId("private-notes-list")
        .locator(":scope > *")
        .evaluateAll((elements) =>
          elements.map((element) => element.getBoundingClientRect().toJSON()),
        );
      const composerBox = await composer.evaluate((element) =>
        element.getBoundingClientRect().toJSON(),
      );
      for (const card of [...cardBoxes, composerBox]) {
        const overlaps =
          Math.min(referenceBox.x + referenceBox.width, card.right) >
            Math.max(referenceBox.x, card.left) &&
          Math.min(referenceBox.y + referenceBox.height, card.bottom) >
            Math.max(referenceBox.y, card.top);
        expect(overlaps, JSON.stringify({ referenceBox, card })).toBe(false);
      }
      expect(
        await composer.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return (
            document
              .elementFromPoint(
                bounds.x + bounds.width / 2,
                bounds.y + bounds.height / 2,
              )
              ?.closest('textarea[aria-label="付箋を書く"]') === element
          );
        }),
      ).toBe(true);
    });
  }
}

test("1280×800の3-1で考えるヒントを開閉しても、入力欄と付箋の並びの位置は変わらない", async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openStory("room-roomboardlayout--phase-3-step-1");
  const positions = () =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          '[data-testid="private-notes-list"] > *',
        ),
        document.querySelector<HTMLElement>('[aria-label="付箋を書く"]'),
      ].map((element) => {
        const rect = element?.getBoundingClientRect();
        return rect ? [Math.round(rect.left), Math.round(rect.top)] : null;
      }),
    );
  const closed = await positions();
  expect(closed.length).toBeGreaterThan(1);
  expect(closed.every(Boolean)).toBe(true);
  // 開閉後の配置の再計算（ResizeObserver）が終わるのを待ってから測る。
  const settle = () =>
    page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  await page.getByRole("button", { name: "考えるヒントを開く" }).click();
  const help = page.locator('[data-testid="board-help-panel"] > div');
  await expect
    .poll(() => help.evaluate((e) => e.getBoundingClientRect().width))
    .toBeGreaterThan(300);
  await settle();
  expect(await positions()).toEqual(closed);
  await page.getByRole("button", { name: "考えるヒントを閉じる" }).click();
  await settle();
  expect(await positions()).toEqual(closed);
});

test("3-1で考えるヒントを開いても、付箋と入力欄はヒントに隠れない", async () => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openStory("room-roomboardlayout--phase-3-step-1");
  await page.getByRole("button", { name: "考えるヒントを開く" }).click();
  const help = page.locator('[data-testid="board-help-panel"] > div');
  await expect
    .poll(() => help.evaluate((e) => e.getBoundingClientRect().width))
    .toBeGreaterThan(300);
  const helpBox = await help.boundingBox();
  if (!helpBox) throw new Error("考えるヒントが見つかりません");
  const cards = await page
    .getByTestId("private-notes-list")
    .locator(":scope > *")
    .evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().toJSON()),
    );
  expect(cards.length).toBeGreaterThan(0);
  const composer = await page
    .getByRole("textbox", { name: "付箋を書く" })
    .evaluate((element) => element.getBoundingClientRect().toJSON());
  for (const card of [...cards, composer]) {
    const overlaps =
      Math.min(helpBox.x + helpBox.width, card.right) >
        Math.max(helpBox.x, card.left) &&
      Math.min(helpBox.y + helpBox.height, card.bottom) >
        Math.max(helpBox.y, card.top);
    expect(overlaps, JSON.stringify({ helpBox, card })).toBe(false);
  }
});

test.each(
  (
    [
      [1280, 720, 1],
      [1280, 720, 2],
      [1280, 720, 3],
      [390, 844, 1],
      [360, 640, 2],
    ] as const
  ).filter(([width]) => checksWidth(width)),
)(
  "%i×%iのフェーズ%iの個人作業でタイマーに遮られずマイ付箋に入力できる",
  async (width, height, phase) => {
    await page.setViewportSize({ width, height });
    await openStory(`room-roomboardlayout--phase-${phase}-step-1`);
    const composer = page.getByRole("textbox", { name: "付箋を書く" });
    // スマホ縦のタイマーは上端のゲージ。
    const timer = page.getByTestId(
      width < 640 ? "timer-gauge" : "timer-floating",
    );
    await expect
      .poll(async () => {
        const [input, clock] = await Promise.all([
          composer.boundingBox(),
          timer.boundingBox(),
        ]);
        return Boolean(
          input &&
            clock &&
            input.x >= 0 &&
            input.y >= 0 &&
            input.x + input.width <= width &&
            input.y + input.height <= height &&
            (input.x + input.width <= clock.x ||
              clock.x + clock.width <= input.x ||
              clock.y + clock.height <= input.y ||
              input.y + input.height <= clock.y),
        );
      })
      .toBe(true);
    await composer.click({ trial: true });
  },
);

for (const id of [
  "phase-1-step-1",
  "phase-2-step-1",
  "phase-3-step-1",
  "phase-1-step-1-to-step-2",
  "phase-2-step-1-to-step-2",
  "phase-3-step-1-to-step-2",
]) {
  // 実ルームの個人作業では背景キャンバスに付箋が無い。資料用Storyがmeta既定の共有付箋を背景へ混入させないことを守る。
  test(`${id}: 個人作業のStoryは背景キャンバスに付箋を描画しない`, async () => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openStory(`room-roomboardlayout--${id}`);
    await page.getByTestId("private-notes-toolbar").waitFor();
    // 2-1・3-1は背景キャンバスごと hidden になるため、表示状態で絞らずに数える。
    const backgroundNotes = await page
      .locator('[data-testid="board-scroller"] [data-note-id]')
      .count();
    expect(backgroundNotes).toBe(0);
  });
}

test("2-1は例付箋をマイ付箋に表示し、考えるヒントを表示しない", async () => {
  await openStory("room-roomboardlayout--phase-2-step-1");
  await page.keyboard.press("Escape");
  expect(
    await page.getByTestId("board-reference-issue-content").isVisible(),
  ).toBe(true);
  expect(await page.getByTestId("board-help-panel").count()).toBe(0);
  expect(
    await page
      .getByTestId("private-notes-toolbar")
      .getAttribute("data-expanded"),
  ).toBe("true");
  expect(
    await page
      .getByTestId("private-notes-scroll")
      .getByTestId("note-card")
      .count(),
  ).toBeGreaterThanOrEqual(2);
  await expectLayout();
});

test.each([2, 3] as const)(
  "%i-1から同フェーズのステップ2へ移行してもマイ付箋エリアを展開したままにする",
  async (phase) => {
    await openStory(`room-roomboardlayout--phase-${phase}-step-1-to-step-2`);
    const toolbar = page.getByTestId("private-notes-toolbar");
    expect(await toolbar.getAttribute("data-expanded")).toBe("true");

    await page.getByRole("button", { name: "次のステップへ" }).click();
    await expect
      .poll(() => toolbar.getAttribute("data-presentation"))
      .toBe("dock");
    await page.waitForTimeout(600);
    await expect.poll(() => toolbar.getAttribute("data-expanded")).toBe("true");
    await expect
      .poll(() => page.getByTestId("private-notes-scroll").isVisible())
      .toBe(true);

    await openStory(`room-roomboardlayout--phase-${phase}-step-2`);
    const reloadedToolbar = page.getByTestId("private-notes-toolbar");
    await expect
      .poll(() => reloadedToolbar.getAttribute("data-expanded"))
      .toBe("true");
    await expect
      .poll(() => page.getByTestId("private-notes-scroll").isVisible())
      .toBe(true);
  },
);

test("成果公開後は3件を表示し、編集ボードへ戻さずホームへ進める", async () => {
  await page.goto(
    `${origin}/iframe.html?id=room-roomboardlayout--completed&viewMode=story`,
  );
  await page.getByRole("heading", { name: "チームで決めた成果" }).waitFor();
  for (const [noteId, label] of [
    ["outcome-issue", "決定した課題"],
    ["outcome-hmw", "決定した問い"],
    ["outcome-idea", "採用したアイデア"],
  ] as const) {
    const note = page.locator(`[data-note-id="${noteId}"]`);
    expect(await note.isVisible()).toBe(true);
    expect(await note.textContent()).toContain(label);
  }
  expect(await page.getByRole("dialog").count()).toBe(0);
  await page.screenshot({ path: `${output}/completed-result.png` });
  expect(await page.getByRole("button", { name: "ボードへ戻る" }).count()).toBe(
    0,
  );
  const home = page.getByRole("link", { name: "ホームへ戻る" });
  await home.scrollIntoViewIfNeeded();
  expect(await home.isVisible()).toBe(true);
  expect(await home.getAttribute("href")).toBe("/home");
});

test("採用案を選んだ後もボードに留まり、全員に完了チェックを示す", async () => {
  await openStory("room-roomboardlayout--final-decision-pending");
  expect(await page.getByTestId("room-board-view-root").isVisible()).toBe(true);
  expect(
    await page.getByRole("heading", { name: "チームで決めた成果" }).count(),
  ).toBe(0);
  const finish = page.getByRole("button", { name: "完了して成果を表示" });
  expect(await finish.isVisible()).toBe(true);
  expect(await finish.locator("svg").count()).toBe(1);
  await expectLayout();
});

test("決定ステップは高得票でも札が付箋の下の辺にまたがる", async () => {
  await openStory("notes-notecard--result-with-many-votes");
  const card = page.getByTestId("note-card");
  const cardBox = await card.boundingBox();
  const badgeBox = await page.getByTestId("note-vote-badge").boundingBox();
  if (!cardBox || !badgeBox) throw new Error("札と付箋の位置が必要");
  const cardBottom = cardBox.y + cardBox.height;
  expect(badgeBox.y).toBeLessThan(cardBottom);
  expect(badgeBox.y + badgeBox.height).toBeGreaterThan(cardBottom);
  await page.screenshot({ path: `${output}/vote-results-many.png` });
});

test("四隅とも隣に掛かり、隣を決定して前に出しても、票の札の数字は隠れず、札どうしも重ならない", async () => {
  await openStory(
    "room-roomboardcanvas--result-vote-badges-surrounded-by-decided-note",
  );
  await page.getByTestId("note-vote-badge").first().waitFor();
  const result = await page.evaluate(() => {
    const hidden: string[] = [];
    const counts = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-testid^="dot-vote-badge-count-"]',
      ),
    ];
    // 札は押せない（pointer-events: none）ので、確かめる間だけ当たるようにし、
    // 数字の真ん中で一番上にある要素が数字そのものかを見る。
    const probe = document.createElement("style");
    probe.textContent =
      '[data-testid="note-vote-badge"], [data-testid="note-vote-badge"] * { pointer-events: auto !important; }';
    document.head.append(probe);
    for (const count of counts) {
      const box = count.getBoundingClientRect();
      const top = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      if (top !== count)
        hidden.push(
          count.closest<HTMLElement>('[data-testid^="board-vote-badge-"]')
            ?.dataset.testid ?? "札の層がない",
        );
    }
    probe.remove();
    const chips = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-testid="note-vote-badge"]',
      ),
    ].map((badge) => badge.getBoundingClientRect());
    let touching = 0;
    for (const [index, a] of chips.entries())
      for (const b of chips.slice(index + 1))
        if (
          a.left < b.right + 2 &&
          b.left < a.right + 2 &&
          a.top < b.bottom + 2 &&
          b.top < a.bottom + 2
        )
          touching += 1;
    const paper = document
      .querySelector(
        '[data-testid="board-note-surround-many"] [data-slot="sticky-note-paper"]',
      )
      ?.getBoundingClientRect();
    const manyBadge = document
      .querySelector(
        '[data-testid="board-vote-badge-surround-many"] [data-testid="note-vote-badge"]',
      )
      ?.getBoundingClientRect();
    return {
      counts: counts.length,
      hidden,
      touching,
      manyRatio: paper && manyBadge ? manyBadge.width / paper.width : null,
    };
  });
  expect(result.counts).toBeGreaterThan(0);
  expect(result.hidden).toEqual([]);
  expect(result.touching).toBe(0);
  // 票が多くても、札は付箋の幅の 6 割に収まる。
  expect(result.manyRatio).not.toBeNull();
  expect(result.manyRatio ?? 1).toBeLessThanOrEqual(0.6);
  await page.screenshot({ path: `${output}/vote-badges-surrounded.png` });
});

test("重なった付箋でも、前に出さない票の札はほかの付箋に掛けない", async () => {
  for (const storyId of [
    "room-roomboardcanvas--result-vote-badges-on-overlapping-notes",
    "room-roomboardcanvas--result-vote-badges-on-overlapping-bubbles",
  ]) {
    await openStory(storyId);
    await page.getByTestId("note-vote-badge").first().waitFor();
    const overlaps = await page.evaluate(() => {
      const notes = [
        ...document.querySelectorAll<HTMLElement>(
          '[data-testid^="board-note-"]',
        ),
      ];
      const found: string[] = [];
      let checked = 0;
      for (const host of notes) {
        // 札は付箋の重なりと別の、前の層（board-vote-badge-<id>）に描く。
        const id = host.dataset.testid?.replace("board-note-", "");
        const badge = document.querySelector<HTMLElement>(
          `[data-testid="board-vote-badge-${id}"] [data-testid="note-vote-badge"]:not([data-raised])`,
        );
        if (!badge) continue;
        checked += 1;
        // 札の実際の大きさ（数字の桁や拡大を含む）で、ほかの付箋の紙面と比べる。
        const b = badge.getBoundingClientRect();
        for (const other of notes) {
          if (other === host) continue;
          const paper = other.querySelector('[data-slot="sticky-note-paper"]');
          if (!paper) continue;
          const p = paper.getBoundingClientRect();
          if (
            b.left < p.right &&
            p.left < b.right &&
            b.top < p.bottom &&
            p.top < b.bottom
          )
            found.push(`${host.dataset.testid} -> ${other.dataset.testid}`);
        }
      }
      return { found, checked };
    });
    expect(overlaps.checked).toBeGreaterThan(0);
    expect(overlaps.found).toEqual([]);
  }
});

test("票の札は候補操作と決定済み印に重ねない", async () => {
  for (const [storyId, controlName, objectiveCount] of [
    ["notes-notecard--result-with-candidate-action", "除外する", 8],
    ["notes-notecard--result-with-decision", "取り組む課題に決定済み", 10],
  ] as const) {
    await openStory(storyId);
    const votes = await page
      .getByRole("img", { name: `「需要ありそう」シール ${objectiveCount}票` })
      .boundingBox();
    const control = await page
      .getByRole(controlName === "除外する" ? "button" : "status", {
        name: controlName,
      })
      .boundingBox();
    expect(votes).not.toBeNull();
    expect(control).not.toBeNull();
    if (!votes || !control) {
      throw new Error(`${storyId} の配置を取得できません`);
    }
    const overlaps =
      Math.min(votes.x + votes.width, control.x + control.width) -
        Math.max(votes.x, control.x) >
        1 &&
      Math.min(votes.y + votes.height, control.y + control.height) -
        Math.max(votes.y, control.y) >
        1;
    expect(overlaps, storyId).toBe(false);
  }
});

test.each([
  [
    "通常キャンバス",
    "room-roomboardcanvas--two-client-shared-adoption-focus",
    /採用する付箋:/,
  ],
  [
    "アイデアマップ",
    "room-roomboardcanvas--two-client-shared-idea-adoption-focus",
    /採用するアイデア:/,
  ],
] as const)(
  "%s の2クライアントで選択者の hover・focus を参加者の点線表示へ即時反映する",
  async (label, storyId, targetName) => {
    await openStory(storyId);
    const host = page.getByRole("region", { name: "選択操作のクライアント" });
    const participant = page.getByRole("region", {
      name: "参加者クライアント",
    });
    const target = host.getByRole("button", { name: targetName });
    const participantNote = participant.getByTestId("note-card");
    const expectHostFocus = async () => {
      await expect
        .poll(() =>
          host
            .getByTestId("note-card")
            .locator('[data-slot="sticky-note-paper"]')
            .evaluate((element) => {
              const style = getComputedStyle(element);
              return {
                outline: style.outlineStyle,
                color: style.outlineColor,
                width: style.outlineWidth,
                background: style.backgroundImage,
              };
            }),
        )
        .toEqual({
          outline: "dashed",
          color: "rgb(194, 65, 12)",
          width: "3px",
          background: "none",
        });
    };

    await target.hover();
    await expectHostFocus();
    await expect(
      participantNote.getAttribute("data-adoption-focused"),
    ).resolves.toBe("true");
    const focusStyle = await participantNote
      .locator('[data-slot="sticky-note-paper"]')
      .evaluate((element) => {
        const probe = document.createElement("div");
        probe.style.outlineColor = "#C2410C";
        document.body.append(probe);
        const focusOrange = getComputedStyle(probe).outlineColor;
        probe.remove();
        const style = getComputedStyle(element);
        return {
          outlineStyle: style.outlineStyle,
          outlineWidth: Number.parseFloat(style.outlineWidth),
          outlineColor: style.outlineColor,
          focusOrange,
          backgroundImage: style.backgroundImage,
        };
      });
    expect(focusStyle.outlineStyle).toBe("dashed");
    expect(focusStyle.outlineWidth).toBe(3);
    expect(focusStyle.outlineColor).toBe(focusStyle.focusOrange);
    expect(focusStyle.backgroundImage).toBe("none");
    expect(await participant.getByText(/検討中|フォーカス中/).count()).toBe(0);
    await page.screenshot({
      path: `${output}/shared-adoption-focus-${label}.png`,
    });

    await page.mouse.move(0, 0);
    await expect(
      participantNote.getAttribute("data-adoption-focused"),
    ).resolves.toBeNull();

    await page.keyboard.press("Tab");
    await target.focus();
    await expectHostFocus();
    await expect(
      participantNote.getAttribute("data-adoption-focused"),
    ).resolves.toBe("true");
    await target.evaluate((element) => (element as HTMLElement).blur());
    await expect(
      participantNote.getAttribute("data-adoption-focused"),
    ).resolves.toBeNull();
  },
);

test("確定を取り消して選び直した時は、現在hover中の候補だけを参加者へ共有する", async () => {
  await openStory("room-roomboardcanvas--two-client-adoption-reselection");
  const host = page.getByRole("region", { name: "選択操作のクライアント" });
  const participant = page.getByRole("region", {
    name: "参加者クライアント",
  });

  await host
    .getByRole("button", { name: "採用する付箋: 前回選んだ候補" })
    .click();
  await page.getByRole("button", { name: "確定を取り消して選び直す" }).click();
  await host
    .getByRole("button", { name: "採用する付箋: 今回選ぶ候補" })
    .hover();

  const previous = participant.locator('[data-note-id="note-1"]');
  const current = participant.locator('[data-note-id="note-2"]');
  await expect(
    previous.getAttribute("data-adoption-focused"),
  ).resolves.toBeNull();
  await expect(current.getAttribute("data-adoption-focused")).resolves.toBe(
    "true",
  );
  await page.screenshot({
    path: `${output}/shared-adoption-focus-after-reselection.png`,
  });
});

test.each([1280, 1024, 768])(
  "幅 %i でも現在地を省略せず、タイマーと次への操作を保つ",
  async (width) => {
    await page.setViewportSize({ width, height: 720 });
    await openStory("room-roomboardlayout--phase-3-step-1");
    await page.getByTestId("board-control-hud").waitFor();
    const hud = page.getByTestId("board-context-hud");
    const location = flowOpener(page, width);
    expect(await location.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
    await location.click();
    const step = page.getByTestId("board-current-step");
    expect(await step.textContent()).toContain("アイデアを書き出す（個人）");
    expect(await step.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
    await location.click();
    expect(await hud.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
    const timer = await page.getByTestId("room-timer").boundingBox();
    expect({ width: timer?.width, height: timer?.height }).toEqual({
      width: 72,
      height: 72,
    });
    const next = page.getByRole("button", {
      name: "次のステップへ",
      exact: true,
    });
    const box = await next.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    expect(
      await page
        .getByTestId("private-notes-toolbar")
        .getAttribute("data-expanded"),
    ).toBe("true");
    expect(
      await page
        .getByTestId("private-notes-toolbar")
        .getAttribute("data-presentation"),
    ).toBe("workspace");
    const toolbarBox = await page
      .getByTestId("private-notes-toolbar")
      .boundingBox();

    const composer = page
      .getByTestId("private-notes-toolbar")
      .getByRole("textbox", { name: "付箋を書く" });

    expect(await composer.isVisible()).toBe(true);
    expect(
      (toolbarBox?.x ?? Infinity) + (toolbarBox?.width ?? 0),
    ).toBeLessThanOrEqual(width);
    await expectLayout();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.screenshot({ path: `${output}/refreshed-${width}.png` });
  },
);

test("考えるヒントはNoto Sans JPと白地のタブにし、スクロールしても大分類を切り替えられる", async () => {
  await openStory("room-roomboardlayout--phase-3-step-1");
  await page.getByRole("button", { name: "考えるヒントを開く" }).click();
  await page.getByRole("tab", { name: "発想を広げる", exact: true }).click();
  const panel = page.getByTestId("board-help-panel");
  expect(await panel.evaluate((e) => getComputedStyle(e).fontFamily)).toContain(
    "Noto Sans JP",
  );
  expect(
    await panel
      .locator("[data-help-toggle]")
      .evaluate(
        (e) =>
          getComputedStyle(e).backgroundColor ===
          getComputedStyle(e.parentElement as Element).backgroundColor,
      ),
  ).toBe(true);
  for (const tabs of await panel.getByRole("tablist").all()) {
    expect(await tabs.getAttribute("data-variant")).toBe("line");
  }
  await page.locator("#board-help-content").evaluate((e) => {
    e.scrollTop = e.scrollHeight;
  });
  const tab = panel.getByRole("tab", { name: "書き出し", exact: true });
  const box = await tab.boundingBox();
  expect(
    await tab.evaluate((e) => {
      const rect = e.getBoundingClientRect();
      return e.contains(
        document.elementFromPoint(
          rect.x + rect.width / 2,
          rect.y + rect.height / 2,
        ),
      );
    }),
  ).toBe(true);
  expect(box?.height).toBeGreaterThanOrEqual(32);
});

test.each([1024, 768])(
  "幅 %i の全ステップで現在地と進行操作を隠さない",
  async (width) => {
    await page.setViewportSize({ width, height: 720 });
    for (const step of steps) {
      const [phase, number] = step.split("-");
      await openStory(`room-roomboardlayout--phase-${phase}-step-${number}`);
      const hud = page.getByTestId("board-context-hud");
      await page.getByTestId("board-control-hud").waitFor();
      await page.keyboard.press("Escape");
      expect(
        await flowOpener(page, width).evaluate(
          (e) => e.scrollWidth <= e.clientWidth,
        ),
        step,
      ).toBe(true);
      expect(
        await hud.evaluate((e) => e.scrollWidth <= e.clientWidth),
        step,
      ).toBe(true);
      for (const next of await page
        .getByTestId("board-control-hud")
        .getByRole("button", { name: /次の/ })
        .all()) {
        const box = await next.boundingBox();
        expect(box, step).not.toBeNull();
        expect((box?.x ?? 0) + (box?.width ?? 0), step).toBeLessThanOrEqual(
          width,
        );
      }
      await expectLayout();
    }
  },
);

test.each([1280, 1024, 768])(
  "幅 %i でも進捗バーと参加者の省略表示を残す",
  async (width) => {
    await page.setViewportSize({ width, height: 720 });
    await openStory("room-roomboardlayout--phase-3-step-1");
    // 進捗の線は左上の現在地カードの中にあり、カードはステップバーの出ない狭い幅だけに出す。
    const progress = page.getByTestId("board-progress-rail");
    await progress.waitFor({ state: "attached" });
    expect(await progress.isVisible()).toBe(width < 900);
    const members = page.getByRole("button", {
      name: "参加者 12人",
      exact: true,
    });
    expect(
      await members
        .locator(
          ':scope > span[aria-hidden="true"] > span:not([data-testid="member-overflow-indicator"]):visible',
        )
        .count(),
    ).toBe(width >= 1280 ? 10 : width >= 1024 ? 3 : 1);
    const more = members.getByTestId("member-overflow-indicator");
    expect(await more.isVisible()).toBe(true);
    expect(await more.locator(":scope > span:visible").textContent()).toBe(
      width >= 1280 ? "+2" : width >= 1024 ? "+9" : "+11",
    );
    const moreBox = await more.boundingBox();
    expect({ width: moreBox?.width, height: moreBox?.height }).toEqual({
      width: 28,
      height: 28,
    });
    expect(
      await more.evaluate((e) =>
        Number.parseFloat(getComputedStyle(e).borderRadius),
      ),
    ).toBeGreaterThanOrEqual(14);
    await more.click();
    const dialog = page.getByRole("dialog", { name: "参加者一覧" });
    await dialog.waitFor();
    expect(await dialog.locator("li").count()).toBe(12);
  },
);

test.each([1280, 768])(
  "%ipxでHUDに初期参照を表示し、決定内容を開いてもキャンバスを固定する",
  async (width) => {
    await page.setViewportSize({ width, height: 720 });
    await openStory("room-roomboardlayout--phase-3-step-1");
    const hud = page.getByTestId("board-context-hud");
    const canvas = await page.getByTestId("board-canvas").boundingBox();
    const initial = await hud.boundingBox();
    expect(initial?.height).toBeLessThanOrEqual(390);
    expect(await page.getByTestId("board-location-trigger").isVisible()).toBe(
      width < 900,
    );
    expect(await page.getByTestId("board-current-step").count()).toBe(0);
    expect(await page.getByTestId("board-progress-rail").isVisible()).toBe(
      width < 900,
    );

    const issueTrigger = page.getByRole("button", { name: "決定した課題" });
    await issueTrigger.click();
    expect(
      await page.getByTestId("board-reference-issue-content").isVisible(),
    ).toBe(true);
    const issueContent = page.locator(
      `[id="${await issueTrigger.getAttribute("aria-controls")}"]`,
    );
    await expect
      .poll(() =>
        issueContent.evaluate((element) =>
          element
            .getAnimations()
            .every((animation) => animation.playState === "finished"),
        ),
      )
      .toBe(true);
    await expectLayout();
    expect(await page.getByTestId("board-canvas").boundingBox()).toEqual(
      canvas,
    );

    await page.emulateMedia({ reducedMotion: "reduce" });
    const hmwTrigger = page.getByRole("button", { name: "決定した問い" });
    await hmwTrigger.click();
    expect(await issueTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(await hmwTrigger.getAttribute("aria-expanded")).toBe("true");
    const hmwContent = page.getByTestId("board-reference-hmw-content");
    const hmwDisclosure = page.locator(
      `[id="${await hmwTrigger.getAttribute("aria-controls")}"]`,
    );
    expect(await hmwContent.isVisible()).toBe(true);
    expect(
      await hmwDisclosure.evaluate(
        (element) => getComputedStyle(element).transitionDuration,
      ),
    ).toBe("0s");
    expect(await page.getByTestId("board-canvas").boundingBox()).toEqual(
      canvas,
    );
    await expectLayout();
  },
);

test("決定内容を参照したまま発想支援の3項目目へ到達できる", async () => {
  await openStory("room-roomboardlayout--phase-3-step-1");
  await page.keyboard.press("Escape");
  expect(
    await page.getByTestId("board-reference-hmw-content").isVisible(),
  ).toBe(true);
  await page.getByRole("button", { name: "考えるヒントを開く" }).click();
  await page.getByRole("tab", { name: "発想を広げる", exact: true }).click();
  await page.getByRole("button", { name: /ほかの観点を見る/ }).click();
  const content = await page.locator("#board-help-content").boundingBox();
  await page
    .locator("#board-help-content li:visible")
    .nth(2)
    .scrollIntoViewIfNeeded();
  const third = await page
    .locator("#board-help-content li:visible")
    .nth(2)
    .boundingBox();
  expect((third?.y ?? 0) + (third?.height ?? 0)).toBeLessThanOrEqual(
    (content?.y ?? 0) + (content?.height ?? 0),
  );
});

test("参加者が全員表示される幅では省略マークを出さない", async () => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await openStory("room-roomboardview--with-notes");
  const members = page.getByRole("button", { name: "参加者 3人", exact: true });
  await members.waitFor();
  expect(
    await members.getByTestId("member-overflow-indicator").isVisible(),
  ).toBe(false);
  await page.setViewportSize({ width: 768, height: 720 });
  expect(
    await members.getByTestId("member-overflow-indicator").isVisible(),
  ).toBe(true);
});

test.each([1280, 1024, 768])(
  "%dpxで決定内容を1項目ずつ展開でき、作業領域を動かさない",
  async (width) => {
    await page.setViewportSize({ width, height: 720 });
    await openStory("room-roomboardlayout--reference-and-notes");
    expect(await page.getByTestId("board-carryovers").count()).toBe(0);
    const canvas = await page.getByTestId("board-canvas").boundingBox();
    const timer = await page.getByTestId("room-timer").boundingBox();
    const notes = await page.getByTestId("private-notes-toolbar").boundingBox();
    const hmw = page.getByRole("button", { name: "決定した問い" });
    const issue = page.getByRole("button", { name: "決定した課題" });
    expect(await hmw.getAttribute("aria-expanded")).toBe("true");
    expect(await issue.getAttribute("aria-expanded")).toBe("false");

    await expect.poll(() => hmw.getAttribute("aria-expanded")).toBe("true");
    const hmwContent = page.getByTestId("board-reference-hmw-content");
    expect(await hmwContent.isVisible()).toBe(true);
    await expectLayout();
    await hmwContent.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });
    const lastText = hmwContent.locator("p");
    const textBox = await lastText.boundingBox();
    const scrollBox = await hmwContent.boundingBox();
    if (!textBox || !scrollBox)
      throw new Error("決定文の表示領域が見つかりません");
    expect(textBox.y + textBox.height).toBeLessThanOrEqual(
      scrollBox.y + scrollBox.height,
    );

    await issue.click();
    await expect.poll(() => issue.getAttribute("aria-expanded")).toBe("true");
    await expect.poll(() => hmw.getAttribute("aria-expanded")).toBe("false");
    expect(
      await page.getByTestId("board-reference-issue-content").isVisible(),
    ).toBe(true);
    expect(
      await page.getByTestId("board-reference-hmw-content").isVisible(),
    ).toBe(false);
    expect(await page.getByTestId("room-timer").boundingBox()).toEqual(timer);
    expect(
      await page.getByTestId("private-notes-toolbar").boundingBox(),
    ).toEqual(notes);
    expect(await page.getByTestId("board-canvas").boundingBox()).toEqual(
      canvas,
    );
    await expectLayout();
    await page.screenshot({ path: `${output}/context-issue-${width}.png` });
  },
);

test("参加者1人でも現在地の詳細がマイ付箋に重ならない", async () => {
  await openStory("room-roomboardlayout--single-participant");
  await page.getByText("決定した課題", { exact: true }).click();
  await expectLayout();
});

test.each([1280, 1024, 768])(
  "幅 %i で招待と独立タイマーを開閉しても操作バーの寸法と主要操作を保つ",
  async (width) => {
    await page.setViewportSize({ width, height: 720 });
    await openStory("room-roomboardlayout--timer-paused");
    const controls = page.getByRole("group", { name: "ルームの操作" });
    await controls.waitFor();
    const initialBox = await controls.boundingBox();
    const floating = page.getByTestId("timer-floating");
    expect(
      await controls.evaluate((e) =>
        e.contains(document.querySelector('[data-testid="timer-floating"]')),
      ),
    ).toBe(false);
    await floating
      .getByRole("button", { name: "再開", exact: true })
      .press("Escape");
    const timer = page.getByTestId("room-timer");
    const timerBox = await timer.boundingBox();
    expect({ width: timerBox?.width, height: timerBox?.height }).toEqual({
      width: 72,
      height: 72,
    });
    const contextBox = await page
      .getByTestId("board-context-hud")
      .boundingBox();
    expect(contextBox?.width).toBeLessThanOrEqual(360);
    await controls
      .getByRole("button", { name: "ルームメニューを開く" })
      .click();
    const invite = page.getByRole("button", { name: "招待", exact: true });
    await invite.click();
    const panel = page.getByRole("dialog", { name: "ルームに招待" });
    await panel.waitFor();
    expect(
      await panel
        .getByRole("button", { name: "招待リンクをコピー" })
        .isVisible(),
    ).toBe(true);
    const bounds = await panel.boundingBox();
    expect(bounds?.x).toBeGreaterThanOrEqual(0);
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    await expect
      .poll(() => invite.evaluate((e) => document.activeElement === e))
      .toBe(true);
    await page.keyboard.press("Escape");
    await timer.click();
    await page.getByTestId("room-timer-actions").waitFor();
    expect(
      await page.getByRole("button", { name: "再開", exact: true }).isVisible(),
    ).toBe(true);
    await page.keyboard.press("Escape");
    expect(await controls.boundingBox()).toEqual(initialBox);
    await page.getByRole("button", { name: "ルームメニューを開く" }).click();
    const menu = page.getByRole("dialog", {
      name: "ルームメニュー",
      exact: true,
    });
    expect(
      await menu
        .getByRole("button", { name: "退出する", exact: true })
        .isVisible(),
    ).toBe(true);
    expect(await menu.getByText("招待URL", { exact: true }).count()).toBe(0);
    await page.keyboard.press("Escape");
    await expectLayout();
  },
);

test.each(["reconnecting", "connecting"])(
  "%s の表示と開いたマイ付箋を重ねない",
  async (state) => {
    await page.setViewportSize({ width: 768, height: 720 });
    await openStory(
      state === "reconnecting"
        ? "room-roomboardlayout--reconnecting"
        : "room-roomboardlayout--connecting",
    );
    await page.getByTestId("board-connection-status").waitFor();
    expect(
      await page
        .getByTestId("private-notes-toolbar")
        .getAttribute("data-expanded"),
    ).toBe("true");
    await expectLayout();
  },
);

test.each([1280, 768, 390])(
  "%ipxで失敗の帯を、開いたマイ付箋やタイマーと重ねない",
  async (width) => {
    await page.setViewportSize({ width, height: 720 });
    await openStory("room-roomboardlayout--failure-notice");
    await page.getByTestId("board-failure-notice").waitFor();
    await expectLayout();
  },
);

test.each([1280, 1024, 768])(
  "%ipxで執筆の参照情報を読み、独立して開閉できる",
  async (width) => {
    await page.setViewportSize({ width, height: 720 });
    for (const [phase, reference] of [
      [2, "issue"],
      [3, "hmw"],
    ] as const) {
      await openStory(`room-roomboardlayout--phase-${phase}-step-1`);
      const decision = page.getByTestId(`board-reference-${reference}`);
      const content = page.getByTestId(`board-reference-${reference}-content`);
      await decision.waitFor();
      expect(await content.isVisible()).toBe(true);
      const trigger = page.getByRole("button", {
        name: reference === "hmw" ? "決定した問い" : "決定した課題",
        exact: true,
      });
      expect(await content.isVisible()).toBe(true);
      expect(await trigger.getAttribute("aria-expanded")).toBe("true");
      const scrollBox = await content.boundingBox();
      if (!scrollBox) throw new Error("参照欄が見つかりません");
      const fullText = await content.locator("p").boundingBox();
      if (!fullText) throw new Error("参照文が見つかりません");
      expect(scrollBox.height).toBeGreaterThanOrEqual(
        Math.min(fullText.height, 80),
      );
      await expectLayout();
      await page.keyboard.press("Escape");
      expect(await content.isVisible()).toBe(true);
      await content.evaluate((e) => {
        e.scrollTop = e.scrollHeight;
      });
      const paragraph = await content.locator("p").boundingBox();
      const after = await content.boundingBox();
      if (!paragraph || !after) throw new Error("参照欄の全文が見つかりません");
      expect(paragraph.y + paragraph.height).toBeLessThanOrEqual(
        after.y + after.height,
      );
      await trigger.click();
      expect(await content.isVisible()).toBe(false);
      await trigger.press("Enter");
      expect(await content.isVisible()).toBe(true);
      await expectLayout();
      await page.screenshot({
        path: `${output}/reference-${phase}-${width}.png`,
      });
    }
  },
);

test("U03: 3-3のマップ増減と追加執筆へ通常pointerで到達できる", async () => {
  await openStory("room-roomboardlayout--map-controls");
  const map = page.getByRole("group", { name: "2軸マップの広さ操作" });
  await map.waitFor();
  await page.screenshot({ path: `${output}/u03-map.png` });
  await map
    .getByRole("button", { name: "マップを広くする" })
    .click({ timeout: 2500 });
  expect(await map.getByRole("status").textContent()).toContain("3段階目");
  await map.getByRole("button", { name: "マップを狭くする" }).click();
  expect(await map.getByRole("status").textContent()).toContain("2段階目");
  expect(
    await page
      .getByRole("button", { name: "個人に戻って書き足す" })
      .isVisible(),
  ).toBe(true);
});

test.skipIf(!includeMobile)(
  "U03: 390pxで旧ガイドを表示せず、現在の操作へ到達できる",
  async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openStory("room-roomboardlayout--phase-3-step-1");
    await page.screenshot({ path: `${output}/u03-narrow.png` });
    expect(await page.getByTestId("step-guide").count()).toBe(0);
    const controls = await page.getByTestId("board-control-hud").boundingBox();
    expect((controls?.x ?? 0) + (controls?.width ?? 0)).toBeLessThanOrEqual(
      390,
    );
    expect(
      await page
        .getByTestId("private-notes-toolbar")
        .getByRole("textbox", { name: "付箋を書く" })
        .isVisible(),
    ).toBe(true);
  },
);

// 固定情報との意図した部分重なりは許容し、各操作対象に到達できる可視部分が残ることを調べる。
async function expectHudTargets(context: string): Promise<void> {
  const targets = page.locator(
    [
      '[data-testid="board-header-row"] button',
      '[data-testid="board-header-row"] summary',
      '[data-testid="board-tools-hud"] button',
      '[data-testid="idea-map-size-controls-hud"] button',
      '[data-testid="phase-loop-hud"] button',
      '[data-testid="vote-palette-hud"] button',
      '[data-testid="private-notes-toolbar"] button',
    ].join(","),
  );
  const visible = await targets.evaluateAll((elements) =>
    elements.flatMap((e) => {
      const box = e.getBoundingClientRect();
      if (
        e.closest('[inert],[aria-hidden="true"]') ||
        !e.checkVisibility({ visibilityProperty: true }) ||
        !box.width ||
        !box.height
      )
        return [];
      let clip = {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
      };
      for (
        let parent = e.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        if (/(auto|hidden|scroll)/.test(getComputedStyle(parent).overflow)) {
          const p = parent.getBoundingClientRect();
          clip = {
            left: Math.max(clip.left, p.left),
            right: Math.min(clip.right, p.right),
            top: Math.max(clip.top, p.top),
            bottom: Math.min(clip.bottom, p.bottom),
          };
        }
      }
      if (clip.right - clip.left < 2 || clip.bottom - clip.top < 2) return [];
      const disabled = e instanceof HTMLButtonElement && e.disabled;
      const probePoints: Array<[number, number]> = [0.2, 0.5, 0.8].flatMap(
        (xRatio) =>
          [0.2, 0.5, 0.8].map((yRatio): [number, number] => [
            clip.left + (clip.right - clip.left) * xRatio,
            clip.top + (clip.bottom - clip.top) * yRatio,
          ]),
      );
      return [
        {
          // タイマー通知音は既存timer枠の内側に置く独立操作。
          family: e.parentElement?.querySelector(
            ':scope > [data-testid="room-timer"]',
          )
            ? "timer"
            : e.closest(
                  '[data-testid="board-reference-issue"], [data-testid="board-reference-hmw"], [data-testid="board-help-panel"]',
                )
              ? "context"
              : e.closest('[data-presentation="workspace"]')
                ? "workspace"
                : null,
          index: elements.indexOf(e),
          contains: elements
            .filter((other) => other !== e && e.contains(other))
            .map((other) => elements.indexOf(other)),
          name: e.getAttribute("aria-label") ?? e.textContent,
          ...clip,
          hit:
            disabled ||
            probePoints.some(([probeX, probeY]) =>
              e.contains(document.elementFromPoint(probeX, probeY)),
            ),
        },
      ];
    }),
  );
  for (const target of visible)
    expect(target.hit, `${context}: ${target.name}`).toBe(true);
  for (let index = 0; index < visible.length; index++)
    for (const b of visible.slice(index + 1)) {
      const a = visible[index];
      if (
        (a.family === "timer" && b.family === "timer") ||
        // 全幅の個人作業エリアでは参照欄・ヒントと付箋カードの部分重なりを許容する。
        // 上のhit検査と参照情報・ヒント・入力欄の操作テストで双方の到達性を保つ。
        (a.family === "context" && b.family === "workspace") ||
        (a.family === "workspace" && b.family === "context") ||
        a.contains.includes(b.index) ||
        b.contains.includes(a.index)
      )
        continue;
      expect(
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
        `${a.name} / ${b.name}`,
      ).toBe(false);
    }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()?.width,
  );
}

test.each(widths(1280, 390))(
  "U03: %ipxの全14工程で参加者の実操作対象を遮らない",
  async (width) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
    for (const step of steps) {
      const [phase, number] = step.split("-");
      await openStory(`room-roomboardlayout--phase-${phase}-step-${number}`);
      await page.getByTestId("board-control-hud").waitFor();
      expect(
        await page
          .getByRole("dialog", { name: "投票結果", exact: true })
          .count(),
      ).toBe(0);
      expect(await page.getByTestId("step-guide").count()).toBe(0);
      await expectHudTargets(step);
    }
  },
  60_000,
);

// スマホ縦は参照を下のシートで開くので、mobile-board-references.spec.ts で確かめる。
test.each(widths(1280, 768))(
  "%ipxで長い参照本文の全文と集計に到達でき、閉じた本文へフォーカスしない",
  async (width) => {
    await page.setViewportSize({ width, height: 900 });
    await openStory("room-roomboardlayout--long-reference");
    const trigger = page.getByRole("button", {
      name: "決定した問い",
      exact: true,
    });
    const body = page.getByTestId("board-reference-hmw-content");
    const note = page
      .locator('[data-slot="sticky-note"]')
      .filter({ has: body });
    expect((await body.locator("p").textContent())?.length).toBe(2000);
    expect(await trigger.getAttribute("aria-expanded")).toBe("true");
    const bounds = await note.boundingBox();
    expect(bounds?.width).toBe(200);
    expect(bounds?.height).toBeLessThanOrEqual(width <= 639 ? 150 : 240);
    const contentBounds = await note
      .locator('[data-slot="sticky-note-content"]')
      .boundingBox();
    expect.soft(contentBounds?.width).toBeCloseTo(bounds?.width ?? 0);
    const geometry = await note.evaluate((element) => {
      const stamp = element.querySelector<HTMLElement>(".sticky-note-stamp");
      const paper = element.querySelector('[data-slot="sticky-note-paper"]');
      const body = element.querySelector("section");
      if (!stamp || !paper || !body) throw new Error("参照付箋がありません");
      const rect = element.getBoundingClientRect();
      const s = stamp.getBoundingClientRect();
      const b = body.getBoundingClientRect();
      const overlaps = (r: DOMRect) =>
        Math.min(r.right, s.right) > Math.max(r.left, s.left) &&
        Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top);
      return {
        size: stamp.offsetWidth,
        fontSize: parseFloat(getComputedStyle(stamp).fontSize),
        inside:
          s.left >= rect.left &&
          s.right <= rect.right &&
          s.top >= rect.top &&
          s.bottom <= rect.bottom,
        viewport:
          s.left >= 0 &&
          s.right <= innerWidth &&
          s.top >= 0 &&
          s.bottom <= innerHeight,
        paperWidth: paper.getBoundingClientRect().width,
        overlapsBody: overlaps(b),
        overlapsVotes: [...element.querySelectorAll('[role="img"]')].some(
          (vote) => overlaps(vote.getBoundingClientRect()),
        ),
      };
    });
    expect(geometry).toEqual({
      size: 44,
      fontSize: 14,
      inside: true,
      viewport: true,
      paperWidth: 200,
      overlapsBody: false,
      overlapsVotes: false,
    });
    await body.focus();
    await page.keyboard.press("End");
    await body.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });
    const paragraph = await body.locator("p").boundingBox();
    const bodyBounds = await body.boundingBox();
    expect((paragraph?.y ?? 0) + (paragraph?.height ?? 0)).toBeLessThanOrEqual(
      (bodyBounds?.y ?? 0) + (bodyBounds?.height ?? 0),
    );
    expect(
      await note.getByRole("img", { name: /イチオシ！.*8票/ }).isVisible(),
    ).toBe(true);
    expect(
      await note.getByRole("status", { name: "採用済み" }).isVisible(),
    ).toBe(true);
    await trigger.focus();
    await trigger.press("Enter");
    await expect.poll(() => body.isVisible()).toBe(false);
    expect(await body.getAttribute("tabindex")).toBe("-1");
    await page.keyboard.press("Tab");
    expect(await body.evaluate((e) => e === document.activeElement)).toBe(
      false,
    );
    await trigger.press("Space");
    await expect.poll(() => body.isVisible()).toBe(true);
  },
);
