import { chromium } from "playwright";
import { expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
it.each(widths(375, 1280))(
  "完了ルームの5場面を帯と ← → で切り替え、付箋の全文と出力へ%ipxで到達できる",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-detail--history&viewMode=story`,
      );
      const strip = page.getByRole("navigation", { name: "見返す場面" });
      await strip.waitFor();
      for (const name of [
        "課題をグループ化したとき",
        "課題を決めたとき",
        "問いを決めたとき",
        "アイデアを2軸に置いたとき",
        "アイデアを決めたとき",
      ]) {
        const thumb = strip.getByRole("button", { name });
        await thumb.scrollIntoViewIfNeeded();
        const bounds = await thumb.boundingBox();
        if (!bounds) throw new Error(`${name}の帯がない`);
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        await thumb.click();
        expect(await thumb.getAttribute("aria-current")).toBe("true");
        const board = page.getByRole("region", { name });
        expect(
          await board.getByRole("list").getByRole("button").first().isVisible(),
        ).toBe(true);
      }
      // 帯から ← で前の場面へ移り、入力の位置も帯のいまの場面へ移る。
      await page.keyboard.press("ArrowLeft");
      const previous = strip.getByRole("button", {
        name: "アイデアを2軸に置いたとき",
      });
      expect(await previous.getAttribute("aria-current")).toBe("true");
      expect(
        await previous.evaluate((el) => el === document.activeElement),
      ).toBe(true);
      const board = page.getByRole("region", {
        name: "アイデアを2軸に置いたとき",
      });
      await board.scrollIntoViewIfNeeded();
      // 盤面と帯が 1 画面に収まる。
      const boardBox = await board.boundingBox();
      const stripBox = await strip.boundingBox();
      if (!boardBox || !stripBox) throw new Error("盤面か帯がない");
      expect(boardBox.height).toBeGreaterThanOrEqual(320);
      if (width >= 1024)
        expect(stripBox.y + stripBox.height - boardBox.y).toBeLessThanOrEqual(
          844,
        );
      // 付箋を押すと、盤面の中に全文が出る。
      const note = board.getByRole("list").getByRole("button").first();
      await note.click();
      const detail = page.getByRole("dialog", { name: "付箋の全文" });
      await detail.waitFor();
      const detailBox = await detail.boundingBox();
      if (!detailBox) throw new Error("全文が出ない");
      expect(detailBox.x).toBeGreaterThanOrEqual(boardBox.x);
      expect(detailBox.x + detailBox.width).toBeLessThanOrEqual(
        boardBox.x + boardBox.width + 1,
      );
      await page.keyboard.press("Escape");
      expect(await detail.count()).toBe(0);
      expect(await note.evaluate((el) => el === document.activeElement)).toBe(
        true,
      );
      const save = page.getByRole("button", { name: "テキストを保存" });
      await save.scrollIntoViewIfNeeded();
      expect((await save.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      const download = page.waitForEvent("download");
      await save.click();
      expect((await download).suggestedFilename()).toMatch(
        /idea-boost-outcome-/,
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-list--long-content&viewMode=story`,
      );
      const link = page.getByRole("link", { name: "成果を見る" });
      await link.waitFor();
      await link.scrollIntoViewIfNeeded();
      const linkBounds = await link.boundingBox();
      expect(linkBounds?.height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

it.each(widths(375, 1280))(
  "空の途中ページから続きの成果へ%ipxで進める",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-list--empty-page-with-more&viewMode=story`,
      );
      const more = page.getByRole("button", { name: "次のルームを表示" });
      await more.waitFor();
      expect(await page.getByText("過去の成果はまだありません。").count()).toBe(
        0,
      );
      expect(
        await page
          .getByText(
            "このページに表示できるルームはありません。続きのルームを確認してください。",
          )
          .isVisible(),
      ).toBe(true);
      await more.scrollIntoViewIfNeeded();
      const bounds = await more.boundingBox();
      if (!bounds) throw new Error("次ページ操作がありません");
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      await more.click();
      const detail = page.getByRole("link", { name: "成果を見る" });
      await detail.waitFor();
      await detail.scrollIntoViewIfNeeded();
      expect(await detail.isVisible()).toBe(true);
      expect(await more.count()).toBe(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

it.each(widths(390, 1280))(
  "正常空から最新一覧を%ipxで再取得できる",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-list--empty-then-indexed&viewMode=story`,
      );
      const refresh = page.getByRole("button", { name: "最新の一覧を取得" });
      await refresh.waitFor();
      expect(
        await page.getByText("過去の成果はまだありません。").isVisible(),
      ).toBe(true);
      await refresh.scrollIntoViewIfNeeded();
      const bounds = await refresh.boundingBox();
      if (!bounds) throw new Error("最新一覧の取得操作がありません");
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      await refresh.focus();
      await page.keyboard.press("Enter");
      expect(await refresh.isDisabled()).toBe(true);
      await page.getByRole("link", { name: "成果を見る" }).waitFor();
      expect(await page.getByText("過去の成果はまだありません。").count()).toBe(
        0,
      );
      expect(await refresh.isEnabled()).toBe(true);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

it.each(widths(390, 1280))(
  "read-only成果の常設感想と500ms一回案内・送信・focusを%ipxで再利用できる",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.addInitScript(() =>
        Object.defineProperty(navigator, "clipboard", {
          value: { writeText: async () => {} },
          configurable: true,
        }),
      );
      await page.clock.install({ time: 0 });
      await page.clock.pauseAt(1000);
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-detail--success&viewMode=story`,
      );
      const entry = page.getByRole("button", {
        name: "フィードバック",
        exact: true,
      });
      await entry.waitFor();
      await page
        .getByRole("button", { name: "成果をコピー", exact: true })
        .click();
      await page
        .getByText("コピーしました。メモに貼り付けて保存してください。", {
          exact: true,
        })
        .waitFor();
      await page.clock.runFor(499);
      expect(
        await page
          .getByRole("complementary", { name: "フィードバックの案内" })
          .count(),
      ).toBe(0);
      await page.clock.runFor(1);
      const prompt = page.getByRole("complementary", {
        name: "フィードバックの案内",
      });
      await prompt.waitFor();
      await prompt.getByRole("button", { name: "案内を閉じる" }).click();
      expect(await entry.evaluate((el) => el === document.activeElement)).toBe(
        true,
      );
      await page
        .getByRole("button", { name: "成果をコピー", exact: true })
        .click();
      await page.clock.runFor(500);
      expect(await prompt.count()).toBe(0);
      await entry.click();
      const dialog = page.getByRole("dialog", { name: "フィードバック" });
      expect(
        await dialog.getByRole("combobox", { name: "対象" }).inputValue(),
      ).toBe("app");
      await dialog.getByText("よかった", { exact: true }).click();
      await dialog.getByRole("button", { name: "送信", exact: true }).click();
      await dialog.getByText(/受付ID：/).waitFor();
      await dialog.getByRole("button", { name: "受領画面を閉じる" }).click();
      expect(await entry.evaluate((el) => el === document.activeElement)).toBe(
        true,
      );
      await entry.click();
      await dialog
        .getByRole("textbox", { name: "文章（任意）" })
        .fill("閉じても残る感想");
      await page.keyboard.press("Escape");
      expect(await entry.evaluate((el) => el === document.activeElement)).toBe(
        true,
      );
      await entry.click();
      expect(
        await dialog
          .getByRole("textbox", { name: "文章（任意）" })
          .inputValue(),
      ).toBe("閉じても残る感想");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

it.each(widths(390, 1280))(
  "退出後の感想拒否でも入力と成果出力を%ipxで維持する",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-detail--feedback-after-leave&viewMode=story`,
      );
      const entry = page.getByRole("button", {
        name: "フィードバック",
        exact: true,
      });
      await entry.waitFor();
      await entry.click();
      const dialog = page.getByRole("dialog", { name: "フィードバック" });
      await dialog.getByText("よかった", { exact: true }).click();
      await dialog
        .getByRole("textbox", { name: "文章（任意）" })
        .fill("退出後の感想は未送信");
      await dialog.getByRole("button", { name: "送信", exact: true }).click();
      await dialog.getByRole("alert").waitFor();
      expect(await dialog.getByRole("alert").textContent()).toContain(
        "退出後は送信できません",
      );
      expect(
        await dialog
          .getByRole("textbox", { name: "文章（任意）" })
          .inputValue(),
      ).toBe("退出後の感想は未送信");
      expect(
        await dialog
          .getByRole("button", { name: "送信", exact: true })
          .isEnabled(),
      ).toBe(true);
      expect(await dialog.getByText(/受付ID：/).count()).toBe(0);
      await page.keyboard.press("Escape");
      expect(await entry.evaluate((el) => el === document.activeElement)).toBe(
        true,
      );
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "テキストを保存" }).click();
      expect((await download).suggestedFilename()).toMatch(
        /idea-boost-outcome-/,
      );
      await entry.click();
      expect(
        await dialog
          .getByRole("textbox", { name: "文章（任意）" })
          .inputValue(),
      ).toBe("退出後の感想は未送信");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

it.each(widths(375, 1280))(
  "Owner向け成果も%ipxで分類・採用・票数を読め、内部座標を表示しない",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.goto(
        `${origin}/iframe.html?id=sharedoutcomes-sharedoutcomeboard--adopted-with-votes&viewMode=story`,
      );
      const list = page.getByRole("list");
      await list.waitFor();
      expect(await list.getByText("採用済み").isVisible()).toBe(true);
      expect(await list.getByText("グループ：受付の改善").isVisible()).toBe(
        true,
      );
      expect(
        await list
          .getByText("イチオシ！ 2票 / いいね 3票 / 合計 5票")
          .isVisible(),
      ).toBe(true);
      expect(await list.getByText(/配置 \(/).count()).toBe(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

it.each(widths(390, 1280))(
  "付箋が多い 2 軸の場面は、盤面を縦に伸ばして読める大きさで描き、帯は画面の下に見えたまま（%ipx）",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width, height: 800 },
        hasTouch: true,
      });
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-history--mapping-crowded&viewMode=story`,
      );
      const stage = page.getByRole("region");
      const notes = stage.getByRole("list").getByRole("button");
      await notes.first().waitFor();
      expect(await notes.count()).toBe(24);
      const stageBox = await stage.boundingBox();
      if (!stageBox) throw new Error("盤面がない");
      // 盤面の中を縦に動かす面は作らない（縦は面ごと動かす）。
      // 横は、幅に合わせると読めないほど小さくなるスマホでだけ動かす。
      const pannable = await stage.evaluate((el) =>
        [el, ...el.querySelectorAll("*")].map((child) => {
          const { overflowX, overflowY } = getComputedStyle(child);
          return {
            x:
              /auto|scroll/.test(overflowX) &&
              child.scrollWidth > child.clientWidth + 1,
            y:
              /auto|scroll/.test(overflowY) &&
              child.scrollHeight > child.clientHeight + 1,
          };
        }),
      );
      expect(pannable.some((p) => p.y)).toBe(false);
      expect(pannable.some((p) => p.x)).toBe(width < 1280);
      // 帯は、開いた直後も場面を替えた後も、画面の下に切れずに見える。
      const strip = page.getByRole("navigation");
      // 帯へ入力の位置を移すと帯が画面に入ってしまうので、盤面から ← → で替える。
      await stage.evaluate((el) => el.focus({ preventScroll: true }));
      for (const key of [null, "ArrowRight", "ArrowLeft"]) {
        if (key) await page.keyboard.press(key);
        const box = await strip.boundingBox();
        if (!box) throw new Error("帯がない");
        expect(box.y + box.height, `${key}`).toBeLessThanOrEqual(800);
      }
      await notes.first().waitFor();
      // PC では付箋と軸の名前を、どれも盤面の幅の中に描く。
      if (width >= 1280)
        for (const box of [
          ...(await Promise.all(
            (await notes.all()).map((note) => note.boundingBox()),
          )),
          await page.getByText("↑ 価値").boundingBox(),
          await page.getByText("実現のしやすさ →").boundingBox(),
        ]) {
          if (!box) throw new Error("付箋か軸の名前がない");
          expect(box.x).toBeGreaterThanOrEqual(stageBox.x);
          expect(box.x + box.width).toBeLessThanOrEqual(
            stageBox.x + stageBox.width,
          );
          expect(box.y + box.height).toBeLessThanOrEqual(
            stageBox.y + stageBox.height,
          );
        }
      if (width >= 1280) {
        // PC では、付箋の幅（200）を 0.6 倍より小さくしない。収まらない分は盤面を縦に伸ばす。
        expect((await notes.first().boundingBox())?.width).toBeGreaterThan(120);
        expect(stageBox.height).toBeGreaterThan(800);
      } else {
        // スマホでも、付箋は押さずに読める大きさ（0.75 倍）で描く。
        expect((await notes.first().boundingBox())?.width).toBeGreaterThan(149);
      }
      // 付箋を押すと、全文が画面の中の、下に留めた帯より上に出る（上の方・下の方の付箋とも）。
      const tops = await Promise.all(
        (await notes.all()).map(
          async (note) => (await note.boundingBox())?.y ?? 0,
        ),
      );
      const order = tops
        .map((top, index) => ({ top, index }))
        .sort((a, b) => a.top - b.top);
      // 盤面の上半分で一番下の付箋は、全文を付箋の下に出す。帯の裏に入りやすい。
      const middle = stageBox.y + stageBox.height / 2;
      const upperLast = [...order].reverse().find(({ top }) => top < middle);
      for (const { index } of [
        order[0],
        ...(upperLast ? [upperLast] : []),
        order[order.length - 1],
      ]) {
        const note = notes.nth(index);
        // 付箋の下端が帯のすぐ上に来るまで面を動かしてから押す（全文が帯の裏に入りやすい所）。
        await note.scrollIntoViewIfNeeded();
        await note.evaluate((el) => {
          const nav = document.querySelector("nav");
          if (!nav) return;
          const gap =
            el.getBoundingClientRect().bottom - nav.getBoundingClientRect().top;
          window.scrollBy(0, gap);
          document.scrollingElement?.scrollBy(0, 0);
        });
        await note.tap();
        const detail = await page.getByRole("dialog").boundingBox();
        const band = await strip.boundingBox();
        if (!detail || !band) throw new Error("全文か帯がない");
        expect(detail.x).toBeGreaterThanOrEqual(0);
        expect(detail.x + detail.width).toBeLessThanOrEqual(width);
        expect(detail.y).toBeGreaterThanOrEqual(0);
        expect(detail.y + detail.height, `${index}`).toBeLessThanOrEqual(
          band.y + 1,
        );
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

it("四隅に散った 2 軸の場面は、PC で付箋を縮めずに、盤面と帯を 1 画面に収める", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    await page.goto(
      `${origin}/iframe.html?id=completedrooms-history--mapping-spread&viewMode=story`,
    );
    const notes = page
      .getByRole("region")
      .getByRole("list")
      .getByRole("button");
    await notes.first().waitFor();
    expect((await notes.first().boundingBox())?.width).toBeGreaterThan(190);
    const strip = await page.getByRole("navigation").boundingBox();
    if (!strip) throw new Error("帯がない");
    expect(strip.y + strip.height).toBeLessThanOrEqual(800);
  } finally {
    await browser.close();
  }
});
