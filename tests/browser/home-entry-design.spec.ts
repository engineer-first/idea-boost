import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { expect, test } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

test.each(widths(1024, 1280))(
  "%ipxでも背景が入口を覆わず、入力・作成・参加・履歴へ到達できる",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width, height: 720 },
        reducedMotion: "reduce",
      });
      await page.goto(
        `${origin}/iframe.html?id=home-homeview--default&viewMode=story`,
      );
      const home = page.getByTestId("home-view");
      const create = page.getByRole("button", {
        name: "新しいルームを作成",
        exact: true,
      });
      // 保存中の作成情報を読み終えると、準備中からこのラベルへ切り替わる。
      await create.waitFor({ state: "visible" });
      expect(await create.isEnabled()).toBe(true);
      const art = home.locator('[aria-hidden="true"]').first();
      if (width >= 1200) {
        // PC の幅は、点々のホワイトボードの地を、共通ヘッダーの下（画面の一番上）まで続ける。
        expect(
          await art.evaluate((element) => {
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            return {
              dots: style.backgroundImage.startsWith("radial-gradient"),
              pointerEvents: style.pointerEvents,
              rect: [rect.x, rect.y, rect.width, rect.height],
            };
          }),
        ).toEqual({
          dots: true,
          pointerEvents: "none",
          rect: [0, 0, width, 720],
        });
      } else {
        expect(
          await art.evaluate(async (element) => {
            const images = await Promise.all(
              ["::before", "::after"].map(async (pseudo) => {
                const url = getComputedStyle(
                  element,
                  pseudo,
                ).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1];
                if (!url) return false;
                const image = new Image();
                image.src = url;
                await image.decode();
                return image.naturalWidth > 0;
              }),
            );
            return (
              getComputedStyle(element).pointerEvents === "none" &&
              images.every(Boolean)
            );
          }),
        ).toBe(true);
      }
      await page.getByRole("textbox", { name: "招待コード" }).fill("AB12CD");
      await expect
        .poll(() =>
          page
            .getByRole("button", { name: "参加する", exact: true })
            .isEnabled(),
        )
        .toBe(true);
      for (const control of [
        page.getByRole("textbox", { name: "テーマ（任意）" }),
        create,
        page.getByRole("textbox", { name: "招待コード" }),
        page.getByRole("button", { name: "参加する", exact: true }),
        page.getByRole("link", { name: /過去の成果を見る/ }),
      ]) {
        await control.scrollIntoViewIfNeeded();
        expect(
          await control.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return (
              rect.width >= 44 &&
              rect.height >= 44 &&
              element.contains(
                document.elementFromPoint(
                  rect.x + rect.width / 2,
                  rect.y + rect.height / 2,
                ),
              )
            );
          }),
        ).toBe(true);
      }
      expect(
        await home.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      const code = page.getByRole("textbox", { name: "招待コード" });
      await code.focus();
      expect(
        await code.evaluate(
          (element) => getComputedStyle(element).outlineWidth,
        ),
      ).toBe("2px");
      await mkdir("test-results/board-layout", { recursive: true });
      await page.screenshot({
        path: `test-results/board-layout/home-pop-${width}.png`,
      });
    } finally {
      await browser.close();
    }
  },
);

test("作成ボタンは押した瞬間に反応し、離した場所で取消でき、文字のコントラストを保つ", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
    });
    await page.goto(
      `${origin}/iframe.html?id=roomlifecycle-createroomsection--default&viewMode=story`,
    );
    const button = page.getByRole("button", {
      name: "新しいルームを作成",
      exact: true,
    });
    // 日本語の字形が無い環境（CI）では、字形が届くと見出しの行数が変わってボタンが下へ動き、
    // 押した点が外れる。読み込みを終えてから測って押す。
    await button.waitFor({ state: "visible" });
    await page.evaluate(() => document.fonts.ready);
    const before = await button.boundingBox();
    if (!before) throw new Error("作成ボタンが見つかりません。");
    const ratio = await button.evaluate((element) => {
      const style = getComputedStyle(element);
      const luminance = (color: string): number => {
        const channels = color
          .match(/[\d.]+/g)
          ?.slice(0, 3)
          .map(Number);
        if (channels?.length !== 3)
          throw new Error(`RGB色が必要です: ${color}`);
        const [r, g, b] = channels.map((value) => {
          const channel = value / 255;
          return channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const a = luminance(style.color);
      const b = luminance(style.backgroundColor);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    // 押す直前のボタンの中心に合わせる。ほかの要素が上に重なっていれば、hover がその要素を名指しして失敗する。
    await button.hover();
    await page.mouse.down();
    const pressed = await button.boundingBox();
    expect(pressed?.width).toBeLessThan(before.width);
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await expect
      .poll(async () => (await button.boundingBox())?.width)
      .toBe(before.width);
    const reduced = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      reducedMotion: "reduce",
    });
    await reduced.goto(
      `${origin}/iframe.html?id=roomlifecycle-createroomsection--default&viewMode=story`,
    );
    const reducedButton = reduced.getByRole("button", {
      name: "新しいルームを作成",
      exact: true,
    });
    await reducedButton.waitFor({ state: "visible" });
    await reduced.evaluate(() => document.fonts.ready);
    const staticBounds = await reducedButton.boundingBox();
    if (!staticBounds) throw new Error("作成ボタンが見つかりません。");
    await reducedButton.hover();
    await reduced.mouse.down();
    expect((await reducedButton.boundingBox())?.width).toBe(staticBounds.width);
    await reduced.mouse.move(1, 1);
    await reduced.mouse.up();
  } finally {
    await browser.close();
  }
});

test("ノートPCの幅では盤面を左に大きく見せ、カスタマイズは盤面の上に 2 列で開き、閉じると盤面に戻る", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    await page.goto(
      `${origin}/iframe.html?id=home-homeview--default&viewMode=story`,
    );
    const create = page.getByRole("button", {
      name: "新しいルームを作成",
      exact: true,
    });
    await create.waitFor({ state: "visible" });
    const board = page.locator("[data-steps]");
    const boardBox = await board.boundingBox();
    const createBox = await create.boundingBox();
    expect(boardBox?.width).toBeGreaterThanOrEqual(600);
    expect((boardBox?.x ?? 0) + (boardBox?.width ?? 0)).toBeLessThan(
      createBox?.x ?? 0,
    );
    const toggle = page.getByRole("button", { name: "自分でカスタマイズ" });
    await toggle.click();
    const cards = page.locator("#home-customize label");
    await cards.first().waitFor({ state: "visible" });
    // 下に隠れた盤面は、見えも押せもしない。作成は開いたまま押せる。
    expect(await board.isVisible()).toBe(false);
    expect(await create.boundingBox()).toEqual(createBox);
    const layout = await page.evaluate(() => {
      const panel = document
        .querySelector("#home-customize")
        ?.getBoundingClientRect();
      const labels = [
        ...document.querySelectorAll("#home-customize label"),
        ...document.querySelectorAll('#home-customize a[href*="/home/flow"]'),
      ];
      return {
        panel: { right: panel?.right ?? 0, bottom: panel?.bottom ?? 0 },
        cards: labels.map((label) => {
          const box = label.getBoundingClientRect();
          const overflow = [...label.querySelectorAll("svg")].some((icon) => {
            const rect = icon.getBoundingClientRect();
            // 札が狭いとフェーズを行に分け、間の矢印を出さない（大きさ 0）。
            return (
              rect.width > 0 && (rect.left < box.left || rect.right > box.right)
            );
          });
          return { top: Math.round(box.top), bottom: box.bottom, overflow };
        }),
      };
    });
    expect(layout.cards).toHaveLength(6);
    expect(layout.cards.some((card) => card.overflow)).toBe(false);
    // 横に 2 つずつ並び、6 つとも送らずに見える。
    expect(layout.cards[0]?.top).toBe(layout.cards[1]?.top);
    expect(layout.cards[2]?.top).toBeGreaterThan(layout.cards[1]?.top ?? 0);
    for (const card of layout.cards)
      expect(card.bottom).toBeLessThanOrEqual(layout.panel.bottom);
    expect(layout.panel.right).toBeLessThanOrEqual(createBox?.x ?? 0);
    await page.getByRole("button", { name: "閉じる" }).click();
    expect(await board.isVisible()).toBe(true);
    expect(
      await toggle.evaluate((element) => element === document.activeElement),
    ).toBe(true);
  } finally {
    await browser.close();
  }
});

// 最近のルームは最大 3 件。長い名前でも、付箋・見出し・盤面・作成が重ならず、送らずに見渡せる。
test.each([
  [1200, 800],
  [1440, 800],
  [1920, 1080],
  [2560, 1440],
])(
  "%i×%iで、長い名前の最近のルームがあっても、盤面・付箋・作成が重ならない",
  async (width, height) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width, height },
        reducedMotion: "reduce",
      });
      const now = Date.now();
      const day = 24 * 60 * 60 * 1000;
      await page.route("**/api/recent-rooms", (route) =>
        route.fulfill({
          json: {
            rooms: [
              [
                "a",
                "active",
                "新入生が一週間で友だちを三人つくれるように".repeat(2),
              ],
              [
                "b",
                "completed",
                "Supercalifragilisticexpialidocious_".repeat(2),
              ],
              [
                "c",
                "completed",
                "通学路の危ない場所を写真と地図で共有する".repeat(2),
              ],
            ].map(([id, status, label]) => ({
              roomId: `${id.repeat(8)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
              label,
              status,
              createdAt: now - 170 * day,
              ...(status === "completed" && { completedAt: now - 168 * day }),
              expiresAt: now + 10 * day,
            })),
          },
        }),
      );
      await page.goto(
        `${origin}/iframe.html?id=home-homeview--account&viewMode=story`,
      );
      await page
        .getByRole("region", { name: "最近のルーム" })
        .waitFor({ state: "visible" });
      await page.evaluate(() => document.fonts.ready);
      const layout = await page.getByTestId("home-view").evaluate((home) => {
        const rect = (selector: string) => {
          const box = home.querySelector(selector)?.getBoundingClientRect();
          if (!box) throw new Error(`${selector} が見つかりません。`);
          return { x: box.x, y: box.y, right: box.right, bottom: box.bottom };
        };
        const notes = [
          ...home.querySelectorAll('[data-testid="sample-note"]'),
        ].map((note) => note.getBoundingClientRect());
        const rooms = [...home.querySelectorAll("[data-status]")].map((room) =>
          room.getBoundingClientRect(),
        );
        return {
          scrolls:
            home.scrollHeight > home.clientHeight ||
            home.scrollWidth > home.clientWidth,
          map: rect("[data-phase]:last-child"),
          heading: rect("#recent-rooms-heading"),
          create: rect('[data-testid="home-create-room"]'),
          past: rect('a[href="/completed-rooms"]'),
          notes: {
            top: Math.min(...notes.map((note) => note.top)),
            right: Math.max(...notes.map((note) => note.right)),
            bottom: Math.max(...notes.map((note) => note.bottom)),
          },
          rooms: rooms.map((room) => ({ x: room.x, right: room.right })),
          // 状態と消えるまでの日数が、付箋の外へはみ出していないか。
          clipped: [...home.querySelectorAll("[data-status]")].some((room) => {
            const box = room.getBoundingClientRect();
            return [...room.querySelectorAll("svg")].some((icon) => {
              const mark = icon.getBoundingClientRect();
              return mark.width > 0 && mark.right > box.right;
            });
          }),
        };
      });
      expect(layout.scrolls).toBe(false);
      expect(layout.clipped).toBe(false);
      expect(layout.notes.top).toBeGreaterThan(layout.map.bottom);
      expect(layout.notes.bottom).toBeLessThan(layout.heading.y);
      expect(layout.notes.right).toBeLessThan(layout.create.x);
      expect(layout.rooms).toHaveLength(3);
      for (const [index, room] of layout.rooms.entries())
        expect(room.right).toBeLessThan(
          layout.rooms[index + 1]?.x ?? layout.past.x,
        );
      expect(layout.past.right).toBeLessThan(layout.create.x);
    } finally {
      await browser.close();
    }
  },
);
