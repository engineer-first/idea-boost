// 本物の画面・API・RoomDO・D1 を通して、つなぎ間違いだけを見つける E2E。この 1 本だけにする。
// 文言・見た目・演出は確かめず、目印は data-testid・data 属性・フォームの name だけを使う
// （docs/development/testing.md の「通しの E2E」）。
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

const origin = process.env.E2E_ORIGIN;
if (!origin?.startsWith("http://localhost:"))
  throw new Error(
    "npm run test:e2e から回してください（手元のサーバーだけ）。",
  );

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser.close());

// 落ちたときだけ、全員の画面を残す。
afterEach(async ({ task }) => {
  if (task.result?.state !== "fail") return;
  const pages = browser.contexts().flatMap((context) => context.pages());
  for (const [index, page] of pages.entries())
    await page.screenshot({ path: `test-results/e2e/person-${index + 1}.png` });
});

// 人ごとに別のブラウザの入れ物（Cookie）を使い、ゲストで入る。
async function enterAsGuest(name: string, path: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => console.error(`${name}: ${error.message}`));
  await page.goto(`${origin}${path}`);
  await page.getByTestId("login-guest").click();
  const input = page.locator('input[autocomplete="nickname"]');
  await input.fill(name);
  await input.press("Enter");
  return page;
}

// 盤面の付箋を、本文で見つける。
const noteOf = (page: Page, text: string) =>
  page
    .getByTestId("board-canvas")
    .locator("[data-board-note-id]")
    .filter({ hasText: text });

// 票の札は付箋の外の層に描かれる。票を入れる付箋は 1 枚だけなので、盤面に 1 つだけ出る。
const waitForVotes = (page: Page, votes: string) =>
  expect
    .poll(
      () => page.getByTestId("dot-vote-badge-count-subjective").allInnerTexts(),
      { timeout: 20_000 },
    )
    .toEqual([votes]);

async function writeNote(page: Page, text: string): Promise<void> {
  const composer = page.getByTestId("free-board-composer").locator("textarea");
  await composer.fill(text);
  await composer.press("Enter");
}

async function toggleVoting(page: Page): Promise<void> {
  await page.getByTestId("free-board-session-trigger").click();
  await page.getByTestId("free-board-vote-toggle").click();
}

it("2人がルームに入り、付箋を書き、投票し、読み直しても付箋と票が残る", async () => {
  // 1 人目がフリーボードのルームを作る。
  const owner = await enterAsGuest("e2e-owner", "/login?next=%2Fhome");
  const create = owner.getByTestId("home-create-room");
  await create.locator('input[name="name"]').fill("e2e");
  await create.locator("button[aria-controls]").click();
  await owner.locator('input[value="free-board"]').check({ force: true });
  await create.locator('button[type="submit"]').click();
  const start = owner.getByTestId("start-phase-button");
  await start.waitFor();

  // 2 人目が招待から入る。本物の招待コードが届くまでは、見えない場所取りがあるので、見えている物を待つ。
  const inviteCode = await owner
    .getByText(/^[A-Z0-9]{6}$/)
    .filter({ visible: true })
    .first()
    .innerText();
  const member = await enterAsGuest("e2e-member", `/invite/${inviteCode}`);
  await member.getByTestId("invite-join-action").click();
  await member.getByTestId("start-phase-button").waitFor();
  await start.click();

  // それぞれが書いた付箋が、相手の画面に届く。
  await writeNote(owner, "e2e-note-owner");
  await writeNote(member, "e2e-note-member");
  for (const page of [owner, member]) {
    await noteOf(page, "e2e-note-owner").waitFor();
    await noteOf(page, "e2e-note-member").waitFor();
  }

  // 2 人とも 1 人目の付箋に 1 票ずつ入れる。
  for (const page of [owner, member]) {
    await toggleVoting(page);
    await page.locator("[data-vote-palette] button").first().click();
    await noteOf(page, "e2e-note-owner")
      .locator("[data-canvas-note-surface]")
      .click();
    await waitForVotes(page, "1");
    await toggleVoting(page);
  }

  // 相手の票も届く。ここで 2 票そろえば、2 人の票をサーバーが受け取っている。
  for (const page of [owner, member]) await waitForVotes(page, "2");

  // 読み直すと、サーバーに残った物だけが出る。
  for (const page of [owner, member]) {
    await page.reload();
    await noteOf(page, "e2e-note-member").waitFor();
    await waitForVotes(page, "2");
  }
});
