import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CompletedRoomSchema } from "../../contracts/completed-rooms";
import { completedRoomFixture } from "../../contracts/completed-rooms.fixture";
import { VerificationActiveSchema } from "../../contracts/verification";
import {
  assertPortAvailable,
  prepareVerificationRuntime,
  type VerificationRuntime,
} from "../../scripts/verification-config.mjs";
import {
  stopProcesses,
  waitForReady,
} from "../../scripts/verification-process.mjs";
import { widths as filterWidths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
const output = "test-results/board-layout";
const widths = filterWidths(390, 1280);

type Bounds = { x: number; y: number; width: number; height: number };
type CardLayout = {
  card: Bounds;
  header: Bounds;
  form: Bounds;
  input: Bounds;
  button: Bounds;
};
type HomeLayout = {
  create: CardLayout;
  join: CardLayout;
  entry: Bounds;
  // これからすることとできあがりの例（付箋の絵）。
  sample: Bounds;
};

async function capture(
  page: Page,
  name: string,
  layout?: HomeLayout,
): Promise<void> {
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: join(output, `${name}.png`) });
  if (layout) {
    await writeFile(
      join(output, `${name}.json`),
      JSON.stringify(layout, null, 2),
    );
  }
}

async function measureHomeLayout(page: Page): Promise<HomeLayout> {
  return page.getByTestId("home-view").evaluate((home) => {
    const bounds = (element: Element | null): Bounds => {
      if (!element) throw new Error("ホームの計測対象が見つかりません。");
      const rect = element.getBoundingClientRect();
      let { x, y } = rect;
      // focus/scrollIntoView による自然なスクロールと、レイアウトの移動を区別する。
      for (
        let parent = element.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        x += parent.scrollLeft;
        y += parent.scrollTop;
      }
      return { x, y, width: rect.width, height: rect.height };
    };
    const card = (testId: string): CardLayout => {
      const element = home.querySelector(`[data-testid="${testId}"]`);
      if (!element) throw new Error(`カード ${testId} が見つかりません。`);
      return {
        card: bounds(element),
        header: bounds(element.querySelector('[data-slot="card-header"]')),
        form: bounds(element.querySelector("form")),
        input: bounds(element.querySelector("input")),
        button: bounds(element.querySelector('button[type="submit"]')),
      };
    };
    return {
      create: card("home-create-room"),
      join: card("home-join-room"),
      entry: bounds(home.querySelector('a[href="/completed-rooms"]')),
      sample: bounds(
        home.querySelector(
          '[role="img"][aria-label="これからすることとできあがりの例"]',
        ),
      ),
    };
  });
}

// 開発用ユーザーでログインしてホームからルームを作り、開始前の画面が開けた時点の URL を返す。
async function signInAndCreateRoom(
  page: Page,
  app: string | undefined,
  email: string,
  theme: string,
): Promise<URL> {
  if (!app) throw new Error("検証用のアプリの URL が決まっていません");
  await page.goto(`${app}/login?next=%2Fhome`);
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill("password");
  await page.getByRole("button", { name: "開発用ユーザーでログイン" }).click();
  await page.waitForURL(`${app}/home`);
  await page.getByRole("textbox", { name: "テーマ（任意）" }).fill(theme);
  await page
    .getByRole("button", { name: "新しいルームを作成", exact: true })
    .click();
  await page.waitForURL(/\/rooms\/[^/]+\/start/);
  // URLの切替だけでは入室は未完了。実際に開けた後のルームを返す。
  await page.getByRole("main").getByTestId("room-lobby-view").waitFor();
  return new URL(page.url());
}

// 実 Next の検査で開く画面と API を、検査の前に 1 回ずつ開いて next dev に組み立てさせる。
// 中身は見ない（未ログインの転送や「見つかりません」でも、組み立ては済む）。状態とかかった時間を返す。
async function warmUpRoutes(app: string): Promise<string> {
  const room = "00000000-0000-4000-8000-000000000000";
  const started = Date.now();
  // beforeAll の 120 秒の制限に収めるため、全体で 60 秒、1 件で 20 秒までしか待たない。
  // 組み立てが間に合わなくても、検査そのものは今までどおり進める。
  const deadline = started + 60_000;
  const lines: string[] = [];
  for (const path of [
    "/login?next=%2Fhome",
    "/home",
    `/rooms/${room}/start`,
    `/rooms/${room}`,
    "/invite/AAAAAA",
    "/completed-rooms",
    `/completed-rooms/${completedRoomFixture().roomId}`,
    "/api/recent-rooms",
    `/api/completed-rooms/${room}`,
    `/api/completed-rooms/${room}/graph`,
    // 検査では POST で呼ぶ。GET は 405 で返るが、組み立ては済む。
    "/api/verification/outcomes",
    "/no-such-page",
  ]) {
    const left = deadline - Date.now();
    if (left <= 0) {
      lines.push(`warm-up: 時間切れのため ${path} 以降を飛ばした`);
      break;
    }
    const at = Date.now();
    try {
      const response = await fetch(`${app}${path}`, {
        redirect: "manual",
        signal: AbortSignal.timeout(Math.min(20_000, left)),
      });
      lines.push(`warm-up: ${path} ${response.status} ${Date.now() - at}ms`);
    } catch (error) {
      lines.push(`warm-up: ${path} 失敗 ${String(error)}`);
    }
  }
  lines.push(`warm-up: 合計 ${Date.now() - started}ms`);
  return `${lines.join("\n")}\n`;
}

// ホームの「最近のルーム」にそのルームが載るまで、ホームを開き直して待つ。
async function openHomeUntilRecent(page: Page, name: RegExp): Promise<void> {
  const button = page
    .getByRole("region", { name: "最近のルーム" })
    .getByRole("button", { name });
  await expect
    .poll(
      async () => {
        if (await button.isVisible()) return true;
        const shown = await button
          .waitFor({ timeout: 2_000 })
          .then(() => true)
          .catch(() => false);
        if (!shown) await page.reload();
        return shown;
      },
      { timeout: 12_000, interval: 0 },
    )
    .toBe(true);
}

function expectClose(actual: number, expected: number, label: string): void {
  // サブピクセルの丸めだけを許容し、失敗時も後続状態の測定・画像を残す。
  expect.soft(Math.abs(actual - expected), label).toBeLessThanOrEqual(1);
}

function expectEntryLayout(
  layout: HomeLayout,
  width: number,
  state: string,
): void {
  const { create, join } = layout;
  const context = `${width}px ${state}`;
  expect
    .soft(join.card.y, `${context}: 参加は作成の下段`)
    .toBeGreaterThanOrEqual(create.card.y + create.card.height);
  if (width >= 1024) {
    // 作成は左の列に見出し・入力・主ボタンを縦に積み、右の列に付箋の絵を置く。
    // 参加は左に見出し、右に入力を置き、付箋の絵の左端と入力の左端を揃える。
    expectClose(
      create.card.width,
      join.card.width,
      `${context}: 作成と参加の幅`,
    );
    expect
      .soft(create.input.y, `${context}: 作成の入力は見出しの下`)
      .toBeGreaterThanOrEqual(create.header.y + create.header.height);
    expect
      .soft(layout.sample.x, `${context}: 付箋の絵は作成の入力の右`)
      .toBeGreaterThanOrEqual(create.form.x + create.form.width);
    expect
      .soft(
        layout.sample.x + layout.sample.width,
        `${context}: 付箋の絵は作成の欄の中`,
      )
      .toBeLessThanOrEqual(create.card.x + create.card.width + 1);
    expect
      .soft(join.button.x, `${context}: 参加操作はコードの右`)
      .toBeGreaterThanOrEqual(join.input.x + join.input.width);
    expectClose(join.input.y, join.button.y, `${context}: コードと参加の上端`);
  } else {
    expectClose(create.card.x, join.card.x, `${context}: 縦並びの左端`);
    expectClose(create.card.width, join.card.width, `${context}: 縦並びの幅`);
    expect
      .soft(join.button.y, `${context}: 参加操作はコードの下`)
      .toBeGreaterThanOrEqual(join.input.y + join.input.height);
  }
  for (const [name, section] of Object.entries({ create, join })) {
    for (const target of ["input", "button"] as const) {
      expect
        .soft(section[target].height, `${context}: ${name} ${target}の操作面`)
        .toBeGreaterThanOrEqual(44);
      expect
        .soft(section[target].x, `${context}: ${name} ${target}の左端`)
        .toBeGreaterThanOrEqual(section.card.x);
      expect
        .soft(
          section[target].x + section[target].width,
          `${context}: ${name} ${target}の右端`,
        )
        .toBeLessThanOrEqual(section.card.x + section.card.width + 1);
    }
  }
}

function expectStableLayout(
  initial: HomeLayout,
  current: HomeLayout,
  state: string,
): void {
  for (const card of ["create", "join"] as const) {
    for (const target of ["card", "input", "button"] as const) {
      for (const dimension of ["x", "y", "width", "height"] as const) {
        expectClose(
          current[card][target][dimension],
          initial[card][target][dimension],
          `${state}: ${card} ${target} ${dimension} が動かない`,
        );
      }
    }
  }
  for (const dimension of ["x", "y", "width", "height"] as const) {
    expectClose(
      current.entry[dimension],
      initial.entry[dimension],
      `${state}: 履歴CTA ${dimension} が動かない`,
    );
  }
}

async function expectReachable(page: Page, target: Locator): Promise<void> {
  await target.evaluate((element) =>
    element.scrollIntoView({ block: "center" }),
  );
  const bounds = await target.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  expect(bounds?.y).toBeGreaterThanOrEqual(0);
  expect((bounds?.x ?? Infinity) + (bounds?.width ?? 0)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  );
  expect((bounds?.y ?? Infinity) + (bounds?.height ?? 0)).toBeLessThanOrEqual(
    page.viewportSize()?.height ?? 0,
  );
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const hasNoOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <= innerWidth &&
      Array.from(
        document.querySelectorAll("main, [data-testid=home-view]"),
      ).every((element) => element.scrollWidth <= element.clientWidth),
  );
  if (hasNoOverflow) return;

  const diagnostic = await page.evaluate(() => {
    function describe(element: Element) {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const path: string[] = [];
      for (
        let current: Element | null = element;
        current && path.length < 6;
        current = current.parentElement
      ) {
        const id = current.id ? `#${current.id}` : "";
        const testId = current.getAttribute("data-testid");
        const noteId = current.getAttribute("data-note-id");
        const slot = current.getAttribute("data-slot");
        path.unshift(
          `${current.tagName.toLowerCase()}${id}${testId ? `[data-testid="${testId}"]` : ""}${noteId ? `[data-note-id="${noteId}"]` : ""}${slot ? `[data-slot="${slot}"]` : ""}`,
        );
        if (current.tagName === "MAIN") break;
      }

      return {
        path: path.join(" > "),
        tag: element.tagName.toLowerCase(),
        id: element.id || null,
        testId: element.getAttribute("data-testid"),
        noteId: element.getAttribute("data-note-id"),
        slot: element.getAttribute("data-slot"),
        className: (element.getAttribute("class") ?? "").slice(0, 240),
        left: Math.round(rect.left * 10) / 10,
        right: Math.round(rect.right * 10) / 10,
        width: Math.round(rect.width * 10) / 10,
        clientWidth: (element as HTMLElement).clientWidth,
        scrollWidth: (element as HTMLElement).scrollWidth,
        minWidth: style.minWidth,
        maxWidth: style.maxWidth,
        overflowX: style.overflowX,
        position: style.position,
        flex: style.flex,
      };
    }

    const roots = [
      document.documentElement,
      document.body,
      ...document.querySelectorAll("main, [data-testid=home-view]"),
    ].map(describe);
    const overflowing = Array.from(document.querySelectorAll("body *"))
      .map(describe)
      .filter(
        (element) =>
          element.scrollWidth > element.clientWidth + 1 ||
          element.left < -1 ||
          element.right > innerWidth + 1,
      )
      .sort((a, b) => {
        const overflowA = Math.max(
          a.scrollWidth - a.clientWidth,
          -a.left,
          a.right - innerWidth,
        );
        const overflowB = Math.max(
          b.scrollWidth - b.clientWidth,
          -b.left,
          b.right - innerWidth,
        );
        return overflowB - overflowA;
      })
      .slice(0, 40);

    return {
      viewportWidth: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      roots,
      overflowing,
    };
  });

  console.error(
    `[horizontal-overflow-diagnostic] ${JSON.stringify(diagnostic, null, 2)}`,
  );
  expect(hasNoOverflow).toBe(true);
}

// Storybook の Next router はモック。実際の URL 遷移は下の実 Next/Worker で検証する。
it.each(filterWidths(390, 640, 1280))(
  "作成を主役に参加を下段へ配置し、blur検証と履歴入口のTab操作を%ipxで行える",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      const historyRequests: string[] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith("/api/completed-rooms"))
          historyRequests.push(request.url());
      });
      await page.goto(
        `${origin}/iframe.html?id=home-homeview--default&viewMode=story`,
      );
      const name = page.getByRole("textbox", { name: "テーマ（任意）" });
      const code = page.getByRole("textbox", { name: "招待コード" });
      const create = page.getByRole("button", {
        name: "新しいルームを作成",
        exact: true,
      });
      const join = page.getByRole("button", { name: "参加する", exact: true });
      const error = page.getByRole("alert");
      const entry = page.getByRole("link", { name: /過去の成果を見る/ });
      const destructive = await code.evaluate((element) => {
        // CSS最適化による百分率等の表記差を、同じブラウザのcomputed色へ正規化する。
        const reference = document.createElement("span");
        reference.hidden = true;
        reference.style.color = "var(--destructive)";
        (element.parentElement ?? document.body).append(reference);
        try {
          return getComputedStyle(reference).color;
        } finally {
          reference.remove();
        }
      });
      const initialBorder = await code.evaluate(
        (element) => getComputedStyle(element).borderColor,
      );
      expect(await code.inputValue()).toBe("");
      expect(await error.count()).toBe(0);
      expect(await code.getAttribute("aria-invalid")).not.toBe("true");
      expect(initialBorder).not.toBe(destructive);
      expect(await join.isDisabled()).toBe(true);
      await page.evaluate(() => document.fonts.ready);
      const initialLayout = await measureHomeLayout(page);
      expectEntryLayout(initialLayout, width, "initial");
      for (const target of [name, create, code, join, entry]) {
        await expectReachable(page, target);
      }
      await expectNoHorizontalOverflow(page);
      await capture(page, `home-invite-${width}-initial`, initialLayout);

      // 「自分でカスタマイズ」を開いても、プリセットが画面の中に収まり、Tab で届く。
      const customize = page.getByRole("button", {
        name: "自分でカスタマイズ",
      });
      await customize.click();
      const presets = page.getByRole("radio");
      expect(await presets.count()).toBe(5);
      for (const preset of await presets.all()) {
        await expectReachable(page, preset.locator("xpath=ancestor::label[1]"));
      }
      await expectNoHorizontalOverflow(page);
      await capture(page, `home-invite-${width}-customize`);
      await customize.click();
      expect(await presets.count()).toBe(0);

      await code.focus();
      await page.keyboard.press("Tab");
      expect(await error.count()).toBe(0);
      await code.fill("ab");
      expect(await code.inputValue()).toBe("AB");
      expect(await error.count()).toBe(0);
      expect(await code.getAttribute("aria-invalid")).not.toBe("true");
      expect(await join.isDisabled()).toBe(true);
      await page.keyboard.press("Tab");
      await error.waitFor();
      expect(await code.getAttribute("aria-invalid")).toBe("true");
      const errorId = await error.getAttribute("id");
      expect(errorId).toBeTruthy();
      expect(
        (await code.getAttribute("aria-describedby"))?.split(/\s+/),
      ).toContain(errorId);
      expect(
        await error.evaluate((element) => getComputedStyle(element).color),
      ).toBe(destructive);
      await expect
        .poll(() =>
          code.evaluate((element) => getComputedStyle(element).borderColor),
        )
        .toBe(destructive);
      const errorLayout = await measureHomeLayout(page);
      expectEntryLayout(errorLayout, width, "error");
      expectStableLayout(initialLayout, errorLayout, `${width}px error`);
      for (const target of [name, create, code, error, join, entry]) {
        await expectReachable(page, target);
      }
      const inputBounds = await code.boundingBox();
      const errorBounds = await error.boundingBox();
      const joinBounds = await join.boundingBox();
      expect(inputBounds).not.toBeNull();
      expect(errorBounds).not.toBeNull();
      expect(errorBounds?.y).toBeGreaterThanOrEqual(
        (inputBounds?.y ?? 0) + (inputBounds?.height ?? 0),
      );
      expect(
        (errorBounds?.y ?? 844) + (errorBounds?.height ?? 0),
      ).toBeLessThanOrEqual(
        width >= 1024
          ? errorLayout.join.card.y + errorLayout.join.card.height
          : (joinBounds?.y ?? 0),
      );
      await expectNoHorizontalOverflow(page);
      await capture(page, `home-invite-${width}-error`, errorLayout);

      await code.focus();
      await page.keyboard.press("Backspace");
      expect(await code.inputValue()).toBe("A");
      expect(await error.count()).toBe(0);
      expect(await code.getAttribute("aria-invalid")).not.toBe("true");
      expect(await code.getAttribute("aria-describedby")).toBeNull();
      await code.fill("abc123");
      await page.keyboard.press("Tab");
      expect(await code.inputValue()).toBe("ABC123");
      expect(await join.isEnabled()).toBe(true);
      expect(await error.count()).toBe(0);
      expect(await code.getAttribute("aria-invalid")).not.toBe("true");
      await expect
        .poll(() =>
          code.evaluate((element) => getComputedStyle(element).borderColor),
        )
        .toBe(initialBorder);
      await expectNoHorizontalOverflow(page);
      const correctedLayout = await measureHomeLayout(page);
      expectEntryLayout(correctedLayout, width, "corrected");
      expectStableLayout(
        initialLayout,
        correctedLayout,
        `${width}px corrected`,
      );
      for (const target of [name, create, code, join, entry]) {
        await expectReachable(page, target);
      }
      await capture(page, `home-invite-${width}-corrected`, correctedLayout);
      await name.fill("授業の相談");
      expect(await entry.getAttribute("href")).toBe("/completed-rooms");
      expect(await entry.getAttribute("target")).not.toBe("_blank");
      expect(await page.locator("details, summary").count()).toBe(0);
      expect(
        await page.getByRole("button", { name: "最新の一覧を取得" }).count(),
      ).toBe(0);
      await page.getByRole("button", { name: "参加する", exact: true }).focus();
      await page.keyboard.press("Tab");
      expect(
        await entry.evaluate((element) => element === document.activeElement),
      ).toBe(true);
      const bounds = await entry.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect(bounds?.y).toBeGreaterThanOrEqual(0);
      expect((bounds?.y ?? 844) + (bounds?.height ?? 0)).toBeLessThanOrEqual(
        844,
      );
      await page.keyboard.press("Shift+Tab");
      expect(
        await page
          .getByRole("button", { name: "参加する", exact: true })
          .evaluate((element) => element === document.activeElement),
      ).toBe(true);
      expect(await name.inputValue()).toBe("授業の相談");
      expect(await code.inputValue()).toBe("ABC123");
      expect(historyRequests).toEqual([]);
      await expectNoHorizontalOverflow(page);
      await capture(page, `home-history-${width}-entry`);
    } finally {
      await browser.close();
    }
  },
);

it.each(widths)(
  "専用一覧の読込・再試行・ページング・期限切れ更新を%ipxで操作できる",
  async (width) => {
    const browser = await chromium.launch();
    let releaseInitial: (() => void) | undefined;
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      let attempt = 0;
      const initial = new Promise<void>((resolve) => {
        releaseInitial = resolve;
      });
      await page.route("**/api/completed-rooms*", async (route) => {
        attempt++;
        if (attempt === 1) {
          await initial;
          await route.fulfill({ status: 503, json: {} });
        } else if (attempt === 2) {
          expect(
            new URL(route.request().url()).searchParams.has("cursor"),
          ).toBe(false);
          await route.fulfill({ json: { rooms: [], nextCursor: "page-2" } });
        } else if (attempt === 3) {
          expect(
            new URL(route.request().url()).searchParams.get("cursor"),
          ).toBe("page-2");
          await route.fulfill({
            json: { rooms: [completedRoomFixture()], nextCursor: null },
          });
        } else {
          // サーバーが期限切れのルームを返さなくなった更新結果を表示する。
          expect(
            new URL(route.request().url()).searchParams.has("cursor"),
          ).toBe(false);
          await route.fulfill({ json: { rooms: [], nextCursor: null } });
        }
      });
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-container--default&viewMode=story`,
      );
      await page
        .getByRole("heading", { name: "過去の成果", exact: true })
        .waitFor();
      expect(
        await page
          .getByRole("link", { name: "ホームへ戻る", exact: true })
          .getAttribute("href"),
      ).toBe("/home");
      expect(await page.getByRole("main").count()).toBe(1);
      await page.getByRole("status").waitFor();
      expect(
        await page
          .getByRole("button", { name: "最新の一覧を取得" })
          .isDisabled(),
      ).toBe(true);
      releaseInitial?.();
      await page.getByRole("alert").waitFor();
      await page.getByRole("button", { name: "再取得", exact: true }).click();
      const more = page.getByRole("button", { name: "次のルームを表示" });
      await more.waitFor();
      expect(await page.getByText("過去の成果はまだありません。").count()).toBe(
        0,
      );
      await more.click();
      const outcome = page.getByRole("link", {
        name: "成果を見る",
        exact: true,
      });
      await outcome.waitFor();
      expect(await outcome.getAttribute("href")).toBe(
        `/completed-rooms/${completedRoomFixture().roomId}`,
      );
      await capture(page, `completed-rooms-${width}-success`);
      expect(attempt).toBe(3);
      await page.getByRole("button", { name: "最新の一覧を取得" }).click();
      await page.getByText("過去の成果はまだありません。").waitFor();
      expect(await outcome.count()).toBe(0);
      expect(attempt).toBe(4);
      await expectNoHorizontalOverflow(page);
    } finally {
      releaseInitial?.();
      await browser.close();
    }
  },
);

it.each(widths)(
  "大量・長文の専用一覧を%ipxで最後まで読んでページングできる",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      const rooms = Array.from({ length: 30 }, (_, index) =>
        completedRoomFixture({
          roomId: `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`,
          idea: `${index + 1}件目：${"授業で考えた長いアイデア".repeat(30)}`,
        }),
      );
      await page.route("**/api/completed-rooms*", async (route) => {
        const cursor = new URL(route.request().url()).searchParams.get(
          "cursor",
        );
        if (cursor) {
          expect(cursor).toBe("page-2");
          await route.fulfill({
            json: { rooms: [completedRoomFixture()], nextCursor: null },
          });
        } else {
          await route.fulfill({ json: { rooms, nextCursor: "page-2" } });
        }
      });
      await page.goto(
        `${origin}/iframe.html?id=completedrooms-container--default&viewMode=story`,
      );
      const more = page.getByRole("button", { name: "次のルームを表示" });
      await more.waitFor();
      expect(
        await page
          .getByRole("link", { name: "成果を見る", exact: true })
          .count(),
      ).toBe(30);
      await more.scrollIntoViewIfNeeded();
      const bounds = await more.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect(bounds?.y).toBeGreaterThanOrEqual(0);
      expect((bounds?.y ?? 844) + (bounds?.height ?? 0)).toBeLessThanOrEqual(
        844,
      );
      await expectNoHorizontalOverflow(page);
      await capture(page, `completed-rooms-${width}-many`);
      await more.click();
      await page
        .locator(`a[href="/completed-rooms/${completedRoomFixture().roomId}"]`)
        .waitFor();
      expect(
        await page
          .getByRole("link", { name: "成果を見る", exact: true })
          .count(),
      ).toBe(31);
      expect(await more.count()).toBe(0);
      await expectNoHorizontalOverflow(page);
      const home = page.getByRole("link", {
        name: "ホームへ戻る",
        exact: true,
      });
      await home.scrollIntoViewIfNeeded();
      expect(await home.isVisible()).toBe(true);
    } finally {
      await browser.close();
    }
  },
);

// URL 指定時は既存 dev:verify を利用する。指定がない CI でも実 Next/Worker を起動し、
// Storybook router mock では保証できない Link と履歴を検査する。通常 DB は変更しない。
describe("実Next/Workerでのホーム・完了一覧・成果の移動", () => {
  let app = process.env.AUTH_APP_TEST_URL;
  let runtime: VerificationRuntime | undefined;
  const children: ChildProcess[] = [];
  let serverLog = "";

  beforeAll(async () => {
    if (app) return;
    const projectDir = process.cwd();
    runtime = await prepareVerificationRuntime(projectDir, {
      ...process.env,
      IDEA_BOOST_VERIFY_APP_PORT: "3106",
      IDEA_BOOST_VERIFY_API_PORT: "8806",
    });
    await Promise.all([
      assertPortAvailable(runtime.appPort),
      assertPortAvailable(runtime.apiPort),
    ]);
    const isolatedState = join(runtime.directory, "browser-state");
    const start = (args: string[]): ChildProcess => {
      const child = spawn(
        process.execPath,
        args.map((arg) => (arg === runtime?.persistPath ? isolatedState : arg)),
        {
          cwd: projectDir,
          env: runtime?.env,
          stdio: ["ignore", "pipe", "pipe"],
          detached: process.platform !== "win32",
        },
      );
      children.push(child);
      child.stdout?.on("data", (data) => {
        serverLog += String(data);
      });
      child.stderr?.on("data", (data) => {
        serverLog += String(data);
      });
      return child;
    };
    const migration = start(runtime.migrateArgs);
    await new Promise<void>((resolve, reject) => {
      migration.once("error", reject);
      migration.once("exit", (code) =>
        code === 0
          ? resolve()
          : reject(new Error(`検証DBの準備に失敗しました。\n${serverLog}`)),
      );
    });
    const worker = start(runtime.workerArgs);
    await waitForReady(`http://127.0.0.1:${runtime.apiPort}/api/health`, [
      worker,
    ]);
    const next = start(runtime.nextArgs);
    await waitForReady(runtime.readyUrl, [worker, next]);
    app = `http://localhost:${runtime.appPort}`;
    // next dev は画面を初めて開いたときに組み立てる。遅い CI では 1 画面に数秒かかり、
    // 最初の検査が 30 秒の制限を超えていた。検査で開く画面を先に 1 回ずつ開いて組み立てておく。
    // かかった時間はサーバーのログに残し、CI で余裕を測れるようにする。
    serverLog += await warmUpRoutes(app);
  });

  afterAll(async () => {
    try {
      await stopProcesses(children);
    } finally {
      if (runtime) {
        await mkdir(output, { recursive: true });
        await writeFile(
          join(output, "home-history-next-worker.log"),
          serverLog,
        );
        await rm(runtime.directory, { recursive: true, force: true });
      }
    }
  });

  it("成功後の新規作成と現在ルームへの再訪は、自動確認の応答で取り消されない", async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 844 },
      });
      // 入室ごとの一回tokenは異なるので、戻り先のルームをURL pathで照合する。
      const first = await signInAndCreateRoom(
        page,
        app,
        "owner@example.test",
        "前の会",
      );
      await page.goto(`${app}/home`);
      // 最近のルームは開いた時点の一覧を1回だけ読む。入室の記録が一覧に届く前に読むと載らないので、
      // 載るまで開き直す（CI の遅い runner で、待つだけでは載らずに時間切れになっていた）。
      await openHomeUntilRecent(page, /^前の会/);
      await page
        .getByRole("textbox", { name: "テーマ（任意）" })
        .fill("ルームA");
      await page
        .getByRole("button", { name: "新しいルームを作成", exact: true })
        .click();
      await page.waitForURL(/\/rooms\/[^/]+\/start/);
      // URLの切替だけでは入室は未完了。実際に開けた後の新規作成を確認する。
      await page.getByRole("main").getByTestId("room-lobby-view").waitFor();
      await page.getByText("前の会から退出しました", { exact: true }).waitFor();
      expect(
        await page.getByRole("button", { name: "退出して作成する" }).count(),
      ).toBe(0);
      await expect
        .poll(() =>
          page
            .getByRole("button", { name: "スタート", exact: true })
            .isEnabled(),
        )
        .toBe(true);
      await page.screenshot({
        path: join(output, "automatic-switch-after.png"),
        animations: "disabled",
      });
      const second = new URL(page.url());
      expect(second.pathname).not.toBe(first.pathname);
      await page.goto(`${app}/home`);
      // 前の会からは退出済みなので、最近のルームには今のルームだけが残る。
      const recent = page.getByRole("region", { name: "最近のルーム" });
      await recent.getByRole("button", { name: /^ルームA/ }).waitFor();
      expect(
        await recent.getByRole("button", { name: /^前の会/ }).count(),
      ).toBe(0);
      await recent.getByRole("button", { name: /^ルームA/ }).click();
      await page.waitForURL(
        (url) =>
          url.origin === second.origin && url.pathname === second.pathname,
        { timeout: 5000 },
      );
      await page.getByRole("main").getByTestId("room-lobby-view").waitFor();
      expect(new URL(page.url()).pathname).toBe(second.pathname);
      // 前のルームは確認なしで退出済み。保存URLで権限を復活させない。
      await page.goto(first.origin + first.pathname);
      await page
        .getByRole("heading", { name: "ページが見つかりません", exact: true })
        .waitFor();
      expect(
        await page.getByRole("main").getByTestId("room-lobby-view").count(),
      ).toBe(0);
    } finally {
      await browser.close();
    }
  });

  // 新規作成の検査と分け、遅い CI でも1件ずつ制限時間内に終わる長さに保つ。
  it("招待リンクからの参加は、自動確認の応答で取り消されない", async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 900 },
      });
      await signInAndCreateRoom(page, app, "owner@example.test", "ルームC");
      const inviter = await browser.newPage({
        viewport: { width: 1280, height: 900 },
      });
      await signInAndCreateRoom(inviter, app, "member@example.test", "ルームB");
      const inviteButton = inviter.getByRole("button", {
        name: "招待リンクをコピー",
        exact: true,
      });
      await inviteButton.waitFor();
      // 画面にはURLの全文を出さないので、コピーで書き込まれる値を受け取る。
      await inviter.evaluate(() => {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (value: string) => {
              document.documentElement.dataset.copiedInviteUrl = value;
            },
          },
        });
      });
      await inviteButton.click();
      // 「リンクをコピー」は招待文ごとコピーするので、参加リンクの行からURLを取り出す。
      const copiedInvite = await inviter.evaluate(
        () => document.documentElement.dataset.copiedInviteUrl,
      );
      const inviteUrl = copiedInvite?.match(/^参加リンク: (\S+)$/m)?.[1];
      if (!inviteUrl) throw new Error("招待URLなし");
      await page.goto(inviteUrl);
      await page
        .getByRole("button", { name: "参加する", exact: true })
        .waitFor();
      expect(new URL(page.url()).pathname).toMatch(/^\/invite\//);
      await page.screenshot({
        path: join(output, "automatic-invite-before.png"),
        animations: "disabled",
      });
      await page.getByRole("button", { name: "参加する", exact: true }).click();
      await page.waitForURL(/\/rooms\/[^/]+\/start/);
      await page
        .getByText("ルームCから退出しました", { exact: true })
        .waitFor();
      await expect
        .poll(() =>
          page
            .getByRole("button", { name: "スタート", exact: true })
            .isEnabled(),
        )
        .toBe(true);
      expect(
        await page.getByRole("button", { name: "退出して参加する" }).count(),
      ).toBe(0);
      await page.screenshot({
        path: join(output, "automatic-invite-after.png"),
        animations: "disabled",
      });
      expect(new URL(page.url()).pathname).toBe(
        new URL(inviter.url()).pathname,
      );
      await page.reload();
      await expect
        .poll(() =>
          page
            .getByRole("button", { name: "スタート", exact: true })
            .isEnabled(),
        )
        .toBe(true);
      expect(
        await page
          .getByText("ルームCから退出しました", { exact: true })
          .count(),
      ).toBe(0);
      await inviter.close();
    } finally {
      await browser.close();
    }
  });

  it.each(widths)(
    "%ipxでEnterから同じタブの一覧・詳細へ移動し、戻るリンクとbrowser Backが機能する",
    async (width) => {
      const browser = await chromium.launch();
      try {
        const context = await browser.newContext({
          viewport: { width, height: 844 },
        });
        const page = await context.newPage();
        for (const path of [
          "/completed-rooms",
          `/completed-rooms/${completedRoomFixture().roomId}`,
        ]) {
          await page.goto(`${app}${path}`);
          await page
            .getByRole("heading", { name: "成果を表示できません", exact: true })
            .waitFor();
          expect(page.url()).toBe(`${app}${path}`);
          expect(
            await page
              .getByRole("link", { name: "始め方を選ぶ", exact: true })
              .getAttribute("href"),
          ).toBe(`/login?next=${encodeURIComponent(path)}&guest_next=%2Fhome`);
        }
        await page.goto(`${app}/login?next=%2Fhome`);
        await page.getByLabel("メールアドレス").fill("owner@example.test");
        await page.getByLabel("パスワード").fill("password");
        await page
          .getByRole("button", { name: "開発用ユーザーでログイン" })
          .click();
        await page.waitForURL(`${app}/home`);
        const prepared = await page.request.post(
          `${app}/api/verification/outcomes`,
          {
            data: { scenario: "completed", roomName: `履歴導線${width}px` },
            headers: { origin: app as string },
          },
        );
        expect(prepared.ok()).toBe(true);
        const { roomId } = VerificationActiveSchema.parse(
          await prepared.json(),
        );
        const detailResponse = await page.request.get(
          `${app}/api/completed-rooms/${roomId}`,
        );
        expect(detailResponse.ok()).toBe(true);
        const room = CompletedRoomSchema.parse(await detailResponse.json());
        await page
          .getByRole("textbox", { name: "テーマ（任意）" })
          .fill("授業の相談");
        await page.getByRole("textbox", { name: "招待コード" }).fill("ABC123");
        await page
          .getByRole("button", { name: "参加する", exact: true })
          .focus();
        await page.keyboard.press("Tab");
        const entry = page.getByRole("link", { name: /過去の成果を見る/ });
        expect(
          await entry.evaluate((element) => element === document.activeElement),
        ).toBe(true);
        await page.keyboard.press("Enter");
        await page.waitForURL(`${app}/completed-rooms`);
        await page
          .getByRole("heading", { name: "過去の成果", exact: true })
          .waitFor();
        expect(context.pages()).toHaveLength(1);
        const outcome = page.locator(`a[href="/completed-rooms/${roomId}"]`);
        await outcome.waitFor();
        await capture(page, `home-history-${width}-actual-list`);
        await outcome.click();
        await page.waitForURL(`${app}/completed-rooms/${roomId}`);
        await page
          .getByRole("heading", { name: "チームで決めた成果", exact: true })
          .waitFor();
        const ideaNote = page.locator('[data-note-id="outcome-idea"]');
        await ideaNote.waitFor();
        expect(await ideaNote.textContent()).toContain(room.idea);
        expect(context.pages()).toHaveLength(1);
        await expectNoHorizontalOverflow(page);
        await capture(page, `home-history-${width}-actual-detail`);
        const backToList = page.getByRole("link", {
          name: "過去の成果の一覧へ",
          exact: true,
        });
        expect(await backToList.getAttribute("href")).toBe("/completed-rooms");
        await backToList.click();
        await page.waitForURL(`${app}/completed-rooms`);
        await outcome.waitFor();
        await page.goBack();
        await page.waitForURL(`${app}/completed-rooms/${roomId}`);
        await page
          .getByRole("heading", { name: "チームで決めた成果", exact: true })
          .waitFor();
        await page.goBack();
        await page.waitForURL(`${app}/completed-rooms`);
        await outcome.waitFor();
        await page.goBack();
        await page.waitForURL(`${app}/home`);
        await entry.waitFor();
        expect(context.pages()).toHaveLength(1);
        await expectNoHorizontalOverflow(page);
        await capture(page, `home-history-${width}-actual-back-home`);
      } finally {
        await browser.close();
      }
    },
    90_000,
  );
  it("1280×632で最近のルームがあっても作成・参加を初期画面に表示し、1280×800では全体をスクロールせず見渡せる", async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 632 },
      });
      await page.goto(`${app}/login?next=%2Fhome`);
      await page.getByLabel("メールアドレス").fill("member@example.test");
      await page.getByLabel("パスワード").fill("password");
      await page
        .getByRole("button", { name: "開発用ユーザーでログイン" })
        .click();
      await page.waitForURL(`${app}/home`);
      const create = page.getByRole("button", {
        name: "新しいルームを作成",
        exact: true,
      });
      const checkEntry = async (state: string): Promise<void> => {
        await create.waitFor({ state: "visible" });
        await page.evaluate(() => document.fonts.ready);
        expect(
          await page.getByTestId("home-view").evaluate((el) => el.scrollTop),
        ).toBe(0);
        for (const control of [
          create,
          page.getByRole("textbox", { name: "招待コード" }),
          page.getByRole("button", { name: "参加する", exact: true }),
        ]) {
          const bounds = await control.boundingBox();
          expect
            .soft(bounds?.y, `${state}: 操作面の上端`)
            .toBeGreaterThanOrEqual(0);
          expect
            .soft(
              (bounds?.y ?? 632) + (bounds?.height ?? 0),
              `${state}: 操作面の下端`,
            )
            .toBeLessThanOrEqual(632);
        }
        await capture(page, `home-short-${state}`);
      };
      await checkEntry("without-return");
      await page
        .getByRole("textbox", { name: "テーマ（任意）" })
        .fill("高さ確認の会");
      await create.click();
      await page.getByRole("main").getByTestId("room-lobby-view").waitFor();
      await page.goto(`${app}/home`);
      await page
        .getByRole("region", { name: "最近のルーム" })
        .getByRole("button", { name: /^高さ確認の会/ })
        .waitFor();
      await checkEntry("with-recent-rooms");
      // 標準的なノートPCの高さでは、最近のルームから過去の成果までスクロールせずに見渡せる。
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole("link", { name: /過去の成果を見る/ }).waitFor();
      expect(
        await page
          .getByTestId("home-view")
          .evaluate((el) => el.scrollHeight <= el.clientHeight),
      ).toBe(true);
      await capture(page, "home-1280x800-with-recent-rooms");
    } finally {
      await browser.close();
    }
  });
});
