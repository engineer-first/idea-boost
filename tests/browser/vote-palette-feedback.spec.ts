import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/board-layout";
// 使い切ったタイルは、その種類の票を全部取り消すために押せる。
const states = [
  { story: "available", exhausted: 0, disabled: 0 },
  { story: "subjective-exhausted", exhausted: 1, disabled: 0 },
  { story: "objective-exhausted", exhausted: 1, disabled: 0 },
  { story: "all-pending", exhausted: 0, disabled: 2 },
  { story: "exhausted", exhausted: 2, disabled: 0 },
  { story: "rejected", exhausted: 1, disabled: 0 },
  { story: "disconnected", exhausted: 0, disabled: 2 },
  { story: "one-vote-returned", exhausted: 1, disabled: 0 },
] as const;

it.each(widths(390, 1280))(
  "%ipxで残票・使い切り・確認待ちを区別しキーボード選択できる",
  async (width) => {
    const browser = await chromium.launch();
    try {
      await mkdir(output, { recursive: true });
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      for (const state of states) {
        await page.goto(
          `${origin}/iframe.html?id=dotvote-dotvotepaletteview--${state.story}&viewMode=story`,
        );
        const palette = page.getByRole("region", { name: "投票パレット" });
        await palette.waitFor();
        await page.evaluate(() => document.fonts.ready);
        expect(
          await palette.getByText("使い切りました", { exact: true }).count(),
        ).toBe(state.exhausted);
        expect(await palette.locator("button:disabled").count()).toBe(
          state.disabled,
        );
        const box = await palette.boundingBox();
        expect(box?.x).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
        expect(
          await palette.evaluate(
            (element) => element.scrollWidth <= element.clientWidth,
          ),
        ).toBe(true);
        for (const button of await palette.getByRole("button").all()) {
          expect(
            await button.evaluate(
              (element) => element.scrollWidth <= element.clientWidth,
            ),
          ).toBe(true);
          // 残票は文字でなく点で示す。確定しない間は点の代わりにスピナーを出す。
          expect(await button.getByText(/残り\d票/).count()).toBe(0);
          const pips = button.locator(
            '[data-testid^="dot-vote-remaining-pip-"]',
          );
          if ((await pips.count()) === 0) {
            expect(await button.locator('[data-slot="spinner"]').count()).toBe(
              1,
            );
            continue;
          }
          // 点は小さくしすぎず、見分けられる大きさで出す。
          for (const pip of await pips.all()) {
            expect(await pip.isVisible()).toBe(true);
            const pipBox = await pip.boundingBox();
            expect(pipBox?.width ?? 0).toBeGreaterThanOrEqual(12);
            expect(pipBox?.height ?? 0).toBeGreaterThanOrEqual(12);
          }
        }
        for (const kind of ["subjective", "objective"]) {
          expect(
            await palette
              .getByTestId(`dot-vote-sticker-icon-${kind}`)
              .isVisible(),
          ).toBe(true);
        }
        // 投票基準の一文はパレットに出さず、ステップガイドで示す。
        expect(await palette.getByText(/は「/).count()).toBe(0);
        // 画面に出す状態の文言は失敗だけにする。
        expect(await palette.getByRole("status").textContent()).toBe(
          state.story === "rejected" ? "この付箋には投票できません。" : "",
        );
        if (state.story === "all-pending")
          expect(
            await palette.getByText("確認待ち", { exact: true }).count(),
          ).toBe(2);
        await page.screenshot({
          path: `${output}/vote-palette-${state.story}-${width}.png`,
        });
      }

      for (const state of states.slice(0, 5)) {
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardvotefeedback--${state.story}&viewMode=story`,
        );
        const palette = page.getByRole("region", { name: "投票パレット" });
        await palette.waitFor();
        await page.evaluate(() => document.fonts.ready);
        // 初回hydration中は接続待ちになるため、openに反映された状態を撮る。
        await expect
          .poll(() =>
            palette.getByText("使い切りました", { exact: true }).count(),
          )
          .toBe(state.exhausted);
        await expect
          .poll(() => palette.locator("button:disabled").count())
          .toBe(state.disabled);
        if (state.story === "all-pending") {
          await expect
            .poll(() => palette.getByText("確認待ち", { exact: true }).count())
            .toBe(2);
        }
        const box = await palette.boundingBox();
        expect(box?.x).toBeGreaterThanOrEqual(0);
        expect(box?.y).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844);
        const overlays = page.locator(
          '[data-testid="board-context-hud"], [data-testid="board-control-hud"], [data-testid="board-tools-hud"]',
        );
        for (const overlay of await overlays.all()) {
          const other = await overlay.boundingBox();
          if (!box || !other) continue;
          const overlaps =
            Math.min(box.x + box.width, other.x + other.width) >
              Math.max(box.x, other.x) + 1 &&
            Math.min(box.y + box.height, other.y + other.height) >
              Math.max(box.y, other.y) + 1;
          expect(overlaps).toBe(false);
        }
        await page.screenshot({
          path: `${output}/vote-palette-full-board-${state.story}-${width}.png`,
        });
      }

      // 単体の callback モックで済ませず、ボードが持つ選択状態までつなぐ。
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardview--stealth-voting&viewMode=story`,
      );
      const palette = page.getByRole("region", { name: "投票パレット" });
      const objective = palette.getByRole("button", {
        name: "客観 いいねシール 残り1票",
      });
      await objective.waitFor();
      await expect.poll(() => objective.isEnabled()).toBe(true);
      await objective.focus();
      if (width < 640) {
        // スマホ縦はステップに入った時点で残票のあるシールを持っている（案 B）。
        // ここでは「イチオシ！」を使い切っているので、「需要ありそう」を持つ。
        await expect
          .poll(() => objective.getAttribute("aria-pressed"))
          .toBe("true");
        await page.keyboard.press("Enter");
        await expect
          .poll(() => objective.getAttribute("aria-pressed"))
          .toBe("false");
      }
      await page.keyboard.press("Enter");
      await expect
        .poll(() => objective.getAttribute("aria-pressed"))
        .toBe("true");
      await page.keyboard.press("Escape");
      await expect
        .poll(() => objective.getAttribute("aria-pressed"))
        .toBe("false");
      const box = await palette.boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect(box?.y).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844);
      await page.screenshot({
        path: `${output}/vote-palette-board-${width}.png`,
      });
    } finally {
      await browser.close();
    }
  },
);

// 盤面を狭めないよう低い 1 本の帯にし、名前は長い種類（「需要ありそう」・英語）でも 1 行で出す。
it.each(widths(390, 1280))(
  "%ipxでパレットは低い帯に収まり、名前を1行で出し、選んだ面をホバー中も薄めない",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      const surfaces: string[] = [];
      for (const story of ["available", "selected-objective", "english"]) {
        const english = story === "english";
        await page.goto(
          `${origin}/iframe.html?id=dotvote-dotvotepaletteview--${story}&viewMode=story&args=phase:3`,
        );
        const palette = page.locator("[data-vote-palette]");
        await palette.waitFor();
        await page.evaluate(() => document.fonts.ready);
        const box = await palette.boundingBox();
        // スマホの英語だけ、残票を名前の下に置くので少し高い。
        expect(box?.height ?? 999).toBeLessThanOrEqual(
          english && width < 640 ? 84 : 72,
        );
        expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(width);
        for (const button of await palette.getByRole("button").all()) {
          expect(
            (await button.boundingBox())?.height ?? 0,
          ).toBeGreaterThanOrEqual(44);
          expect(
            await button.evaluate((element) => {
              const edge = element.getBoundingClientRect().right;
              return [...element.querySelectorAll("[data-state]")].every(
                (pip) => pip.getBoundingClientRect().right < edge,
              );
            }),
          ).toBe(true);
          const name = button.locator('[data-slot="vote-kind-name"]');
          expect(
            await name.evaluate((element) => {
              const range = document.createRange();
              range.selectNodeContents(element);
              return {
                lines: new Set(
                  [...range.getClientRects()].map((rect) =>
                    Math.round(rect.top),
                  ),
                ).size,
                clipped: element.scrollWidth > element.clientWidth,
              };
            }),
          ).toEqual({ lines: 1, clipped: false });
        }
        if (story !== "selected-objective") continue;
        const selected = palette.locator('button[aria-pressed="true"]');
        const surface = () =>
          selected.evaluate((element) => {
            for (const animation of element.getAnimations()) animation.finish();
            return getComputedStyle(element).backgroundColor;
          });
        surfaces.push(await surface());
        await selected.hover();
        surfaces.push(await surface());
        const soft = await page.evaluate(() => {
          const probe = document.createElement("div");
          probe.className = "bg-vote-objective-soft";
          document.body.append(probe);
          return getComputedStyle(probe).backgroundColor;
        });
        expect(surfaces).toEqual([soft, soft]);
      }
    } finally {
      await browser.close();
    }
  },
);

// 残票の点がスピナーに替わっても、帯とボタンの幅を変えない（票を送るたびにちらつかせない）。
it.each(widths(390, 1280))(
  "%ipxで確認待ち・切断中もパレットの幅が変わらない",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      const measured: number[][] = [];
      for (const story of ["available", "all-pending", "disconnected"]) {
        await page.goto(
          `${origin}/iframe.html?id=dotvote-dotvotepaletteview--${story}&viewMode=story&args=phase:3`,
        );
        const palette = page.locator("[data-vote-palette]");
        await palette.waitFor();
        await page.evaluate(() => document.fonts.ready);
        measured.push(
          await palette.evaluate((element) =>
            [element, ...element.querySelectorAll("button")].map((target) =>
              Math.round(target.getBoundingClientRect().width),
            ),
          ),
        );
      }
      expect(measured[1]).toEqual(measured[0]);
      expect(measured[2]).toEqual(measured[0]);
    } finally {
      await browser.close();
    }
  },
);
