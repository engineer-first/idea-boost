import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

// 開始待ちの左の枠で、流れが最初に全部見え、変えた結果もすぐ見えることを確かめる。
// ルームの状態を持つ物語（並べ替え・足す・外す・時間・種類・見本が効く）で操作する。

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterEach(async () => {
  await page?.close();
});
afterAll(async () => {
  await browser?.close();
});

async function open(
  width: number,
  height: number,
  {
    story = "arrangeable",
    reducedMotion = "reduce",
  }: { story?: string; reducedMotion?: "reduce" | "no-preference" } = {},
): Promise<void> {
  page = await browser.newPage({ viewport: { width, height }, reducedMotion });
  page.setDefaultTimeout(5000);
  await page.goto(
    `${origin}/iframe.html?id=room-roomlobbyview--${story}&viewMode=story`,
  );
  await page.locator("[data-flow-step]").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}

const guide = () => page.getByTestId("lobby-flow-guide");
const stepIds = () =>
  page
    .locator("[data-flow-step]")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-flow-step")),
    );

// 枠の中で、部品の帯にも隠れずに全体が見えているステップ。
const visibleSteps = () =>
  guide().evaluate((element) => {
    const frame = element.getBoundingClientRect();
    const parts = element.querySelector("fieldset:has([data-kind])");
    const bottom = Math.min(
      frame.bottom,
      parts?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
    );
    return [...element.querySelectorAll("[data-flow-step]")].filter((row) => {
      const box = row.getBoundingClientRect();
      return box.top >= frame.top - 1 && box.bottom <= bottom + 1;
    }).length;
  });

test.each([
  { width: 1440, height: 800 },
  { width: 1280, height: 720 },
  { width: 1024, height: 700 },
])(
  "$width × $height で開くと、14 ステップと部品が送らずに見え、下に続きがあることも見える",
  async ({ width, height }) => {
    await open(width, height);
    expect(await visibleSteps()).toBe(14);
    const edges = await guide().evaluate((element) => {
      const frame = element.getBoundingClientRect();
      const parts = element
        .querySelector("fieldset:has([data-kind])")
        ?.getBoundingClientRect();
      const next = element
        .querySelector('input[type="radio"]')
        ?.closest("fieldset")
        ?.getBoundingClientRect();
      return {
        partsInside: !!parts && parts.bottom <= frame.bottom,
        nextPeeks: !!next && next.top < frame.bottom - 8,
      };
    });
    expect(edges).toEqual({ partsInside: true, nextPeeks: true });
  },
);

test.each([
  { width: 1440, height: 800 },
  { width: 1024, height: 700 },
  { width: 700, height: 900 },
  { width: 402, height: 874 },
])(
  "$width × $height で、次のステップへの進み方が流れの上に見え、見本は押せず Tab でも止まらない",
  async ({ width, height }) => {
    await open(width, height);
    const sample = page.getByTestId("next-step-sample");
    const button = sample.locator("button");
    const layout = await sample.evaluate((element) => {
      const line = element.parentElement?.getBoundingClientRect();
      const first = document
        .querySelector("[data-flow-step]")
        ?.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      return {
        aboveFlow: !!line && !!first && line.bottom <= first.top,
        // スマホは招待コードの下に続くので、最初の画面に入る所までを見る。
        inFirstView: box.bottom <= innerHeight,
        notHit: !element.contains(
          document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          ),
        ),
        overflowX: document.documentElement.scrollWidth > innerWidth,
      };
    });
    expect(layout).toEqual({
      aboveFlow: true,
      inFirstView: true,
      notHit: true,
      overflowX: false,
    });
    await button.evaluate((element) => element.focus());
    expect(
      await button.evaluate((element) => element === document.activeElement),
    ).toBe(false);
  },
);

test.each([1024, 1180, 1440])(
  "幅 %i px で、部品 6 つが 1 行に収まって切れず、枠も横にはみ出さない",
  async (width) => {
    await open(width, 700);
    const parts = await page
      .getByRole("group", { name: "持って足す" })
      .evaluate((element) => {
        const frame = element.getBoundingClientRect();
        const boxes = [...element.querySelectorAll("button")].map((button) => ({
          box: button.getBoundingClientRect(),
          cut: button.scrollWidth > button.clientWidth + 1,
        }));
        return {
          count: boxes.length,
          rows: new Set(boxes.map(({ box }) => Math.round(box.top))).size,
          inside: boxes.every(
            ({ box, cut }) =>
              !cut && box.left >= frame.left && box.right <= frame.right,
          ),
          apart: boxes.every(
            ({ box }, index) =>
              index === 0 || box.left >= boxes[index - 1].box.right - 0.5,
          ),
        };
      });
    expect(parts).toEqual({ count: 6, rows: 1, inside: true, apart: true });
    expect(
      await guide().evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
  },
);

test("低い画面でキーボードで行をたどっても、選んだ行が部品の帯に隠れない", async () => {
  await open(1024, 700);
  for (const id of await stepIds()) {
    await page.locator(`[data-flow-step="${id}"]`).focus();
    const hidden = await guide().evaluate((element) => {
      const row = document.activeElement?.getBoundingClientRect();
      const parts = element
        .querySelector("fieldset:has([data-kind])")
        ?.getBoundingClientRect();
      return !row || !parts || row.bottom > parts.top + 1;
    });
    expect(hidden, `${id} が帯に隠れる`).toBe(false);
  }
});

test.each(["reduce", "no-preference"] as const)(
  "見本を選ぶと、枠が一番上へ戻って変わった流れが見える（動き：%s）",
  async (reducedMotion) => {
    await open(1440, 800, { reducedMotion });
    const before = await stepIds();
    const chip = page.getByRole("button", { name: /^全ステップを短めに/ });
    await chip.scrollIntoViewIfNeeded();
    await guide().evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    expect(await guide().evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await chip.click();
    await expect.poll(() => guide().evaluate((el) => el.scrollTop)).toBe(0);
    expect(
      await guide()
        .getByText(/約\d+分/)
        .first()
        .textContent(),
    ).toContain("63");
    expect(await visibleSteps()).toBe((await stepIds()).length);
    expect(before.length).toBeGreaterThan(0);
  },
);

test("スマホで見本を選んでも、流れの見出しが画面の中へ戻る", async () => {
  await open(390, 844);
  const chip = page.getByRole("button", { name: /^全ステップを短めに/ });
  await chip.scrollIntoViewIfNeeded();
  await chip.click();
  await expect
    .poll(() =>
      page.getByRole("heading", { name: "全体の流れ" }).evaluate((el) => {
        const box = el.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight / 2;
      }),
    )
    .toBe(true);
});

test("時間の長いステップほど背が高く、時間を変えるとその場で変わる", async () => {
  await open(1440, 800);
  const heightOf = (id: string) =>
    page
      .locator(`[data-flow-step="${id}"]`)
      .evaluate((el) => el.getBoundingClientRect().height);
  const short = await heightOf("1-1");
  expect(await heightOf("3-5")).toBeGreaterThan(short);
  const field = page.locator('[data-flow-step="1-1"] input');
  await field.fill("20");
  await field.press("Enter");
  await expect.poll(() => heightOf("1-1")).toBeGreaterThan(short);
});

test("流れを見たまま、下の部品を上の行へ運んで足せ、行を部品へ運ぶと外れる", async () => {
  await open(1440, 800);
  const before = await stepIds();
  const drag = async (from: string, to: string) => {
    const start = await page.locator(from).boundingBox();
    const end = await page.locator(to).boundingBox();
    if (!start || !end) throw new Error("持つ所か入れる所が見えない");
    const x = start.x + 60;
    const y = start.y + start.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 6, y - 10, { steps: 4 });
    await page.mouse.move(end.x + 60, end.y + end.height / 2, { steps: 12 });
    await page.mouse.up();
  };
  await drag('button[aria-label="投票を足す"]', '[data-flow-gap="1:1-2"]');
  await expect.poll(stepIds).toHaveLength(before.length + 1);
  expect(
    await page.locator("[data-flow-step]").nth(1).getAttribute("data-kind"),
  ).toBe("vote");
  expect(await guide().evaluate((el) => el.scrollTop)).toBe(0);
  const added = (await stepIds())[1];
  await drag(`[data-flow-step="${added}"]`, 'role=group[name="持って足す"]');
  await expect.poll(stepIds).toEqual(before);
});

// 部品の帯は流れの上に重なって留まる。帯の上は「流れの中」ではないので、離しても何も足さない。
// 流れの終わりが帯の下にある所まで送っても、送っていなくても同じ。
test.each([
  { width: 1440, height: 800, scroll: 0 },
  { width: 1440, height: 800, scroll: 90 },
  { width: 1024, height: 632, scroll: 0 },
])(
  "$width × $height（$scroll px 送る）で、部品を少しずれて押しても、帯へ戻して離しても、ステップは足されない",
  async ({ width, height, scroll }) => {
    await open(width, height);
    await guide().evaluate((element, top) => {
      element.scrollTop = top;
    }, scroll);
    const before = await stepIds();
    const band = page.getByRole("group", { name: "持って足す" });
    for (const part of await band.getByRole("button").all()) {
      const box = await part.boundingBox();
      if (!box) throw new Error("部品が見えない");
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      // 押す間に 6px ずれる（上下左右）。
      for (const [dx, dy] of [
        [6, 0],
        [-6, 0],
        [0, 6],
        [0, -6],
      ]) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 3 });
        await page.mouse.up();
        expect(await stepIds(), `${dx},${dy} ずれて押した`).toEqual(before);
      }
      // 流れの中まで運んでから、帯へ戻して離す。
      const row = await page.locator("[data-flow-step]").nth(5).boundingBox();
      if (!row) throw new Error("行が見えない");
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(row.x + 60, row.y + 4, { steps: 6 });
      await page.mouse.move(x, y, { steps: 6 });
      await page.mouse.up();
      expect(await stepIds(), "帯へ戻して離した").toEqual(before);
    }
  },
);

test("部品を帯のすぐ上で離しても、帯に隠れて見えない行の間には入らない", async () => {
  await open(1024, 632);
  const before = await stepIds();
  const band = await page
    .getByRole("group", { name: "持って足す" })
    .boundingBox();
  const part = await page
    .getByRole("button", { name: "投票を足す" })
    .boundingBox();
  if (!band || !part) throw new Error("部品が見えない");
  const gaps = await page.locator("[data-flow-gap]").evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();
      return box.top + box.height / 2;
    }),
  );
  // 帯のすぐ下に隠れた隙間のほうが近い場面であることを確かめておく。
  expect(gaps.some((y) => y >= band.y && y < band.y + 8)).toBe(true);
  const release = async (above: number) => {
    await page.mouse.move(part.x + 20, part.y + 10);
    await page.mouse.down();
    await page.mouse.move(part.x + 20, band.y - above, { steps: 5 });
    await page.mouse.up();
  };
  await release(4);
  expect(await stepIds()).toEqual(before);
  // 見えている行の間の近くなら入る。
  await release(30);
  await expect.poll(stepIds).toHaveLength(before.length + 1);
  const after = await stepIds();
  const added = after.findIndex((id) => !before.includes(id));
  const top = await page
    .locator("[data-flow-step]")
    .nth(added)
    .evaluate((element) => element.getBoundingClientRect().top);
  expect(top).toBeLessThan(band.y);
});

test("フリーボードを選んでも、付箋の形の見本が枠の幅いっぱいに見える", async () => {
  await open(1440, 800);
  await page
    .getByRole("radio", { name: "フリーボード" })
    .check({ force: true });
  const samples = page.getByRole("radio", { name: /^(付箋|ふきだし)$/ });
  expect(await samples.count()).toBe(2);
  const frame = await guide().boundingBox();
  for (const sample of await samples.all())
    expect((await sample.boundingBox())?.width).toBeGreaterThan(
      (frame?.width ?? Number.POSITIVE_INFINITY) * 0.8,
    );
});

test.each([
  { width: 1440, height: 732 },
  { width: 1024, height: 632 },
])(
  "$width × $height で、足した直後の知らせと「元に戻す」が部品の帯に重ならない",
  async ({ width, height }) => {
    await open(width, height);
    await page
      .locator('[data-flow-step="1-4"]')
      .getByRole("button", { name: /を外す$/ })
      .click();
    const undo = page.getByRole("button", { name: "元に戻す" });
    await undo.waitFor();
    const parts = await page
      .getByRole("group", { name: "持って足す" })
      .boundingBox();
    const notice = await undo.locator("..").boundingBox();
    if (!parts || !notice) throw new Error("知らせか部品が見えない");
    expect(notice.y + notice.height).toBeLessThanOrEqual(parts.y + 1);
    expect(parts.y + parts.height).toBeLessThanOrEqual(height);
  },
);

test("外した後に見本を選ぶと、前の知らせと「元に戻す」は消える", async () => {
  await open(1440, 800);
  await page
    .locator('[data-flow-step="1-4"]')
    .getByRole("button", { name: /を外す$/ })
    .click();
  const undo = page.getByRole("button", { name: "元に戻す" });
  await undo.waitFor();
  await page.getByRole("button", { name: /^全ステップを短めに/ }).click();
  await expect.poll(() => undo.count()).toBe(0);
});

test("キーボードだけで、種類を替えてもフォーカスを失わず、流れへ戻れる", async () => {
  await open(1440, 800);
  await page.getByRole("radio", { name: "課題からアイデアまで" }).focus();
  await page.keyboard.press("ArrowDown");
  const focused = () =>
    page.evaluate(
      () => (document.activeElement as HTMLInputElement | null)?.value,
    );
  await expect.poll(focused).toBe("ideas");
  await page.keyboard.press("ArrowDown");
  await expect.poll(focused).toBe("free");
  await expect.poll(() => page.locator("[data-flow-step]").count()).toBe(0);
  await page.keyboard.press("ArrowDown");
  await expect.poll(focused).toBe("flow");
  await expect.poll(visibleSteps).toBe(14);
});
