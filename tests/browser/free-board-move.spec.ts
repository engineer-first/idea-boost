import { chromium, type Locator, type Page } from "playwright";
import { describe, expect, test } from "vitest";

// フリーボードにはタイマーが無く、いつも止まったままになる。流れに沿うステップと同じく
// 「タイマーが止まっている間は板を触れない」を当てると、付箋を動かせなくなる（12/8 の指摘）。
// Storybook の偽の通信では保存と配信を確かめられないので、dev:verify の実 RoomDO に二人でつなぐ。
const app = process.env.AUTH_APP_TEST_URL;

async function login(page: Page, email: string): Promise<void> {
  await page.goto(`${app}/login?next=%2Fdev%2Fverify`);
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill("password");
  await page.getByRole("button", { name: "開発用ユーザーでログイン" }).click();
  await page.waitForURL(`${app}/dev/verify`);
}

// 板の上の位置（キャンバス座標）。カメラの寄せ方に左右されないよう、配置要素の left / top を読む。
async function position(note: Locator): Promise<{ x: number; y: number }> {
  return note.evaluate((element) => {
    const placed = element.closest<HTMLElement>('[data-testid^="board-note-"]');
    if (!placed) throw new Error("付箋の配置要素がありません。");
    return {
      x: Number.parseFloat(placed.style.left),
      y: Number.parseFloat(placed.style.top),
    };
  });
}

describe.skipIf(!app)("フリーボードの付箋の移動（実 RoomDO）", () => {
  test("掴んで動かした位置が、ほかの人にも届き、再読み込み後も残る", async () => {
    const browser = await chromium.launch();
    try {
      const actor = await (
        await browser.newContext({ viewport: { width: 1280, height: 800 } })
      ).newPage();
      const peer = await (
        await browser.newContext({ viewport: { width: 1280, height: 800 } })
      ).newPage();
      for (const page of [actor, peer]) page.setDefaultTimeout(10_000);
      await login(actor, "owner@example.test");
      await login(peer, "member@example.test");
      await Promise.all([
        actor.waitForResponse(
          (response) =>
            response.url().endsWith("/api/verification/rooms") &&
            response.request().method() === "POST",
        ),
        actor.getByRole("button", { name: "開始待ちを準備する" }).click(),
      ]);
      const fixed = actor.getByRole("link", {
        name: "このルームを固定して開く（追従なし）",
      });
      await fixed.waitFor();
      const href = await fixed.getAttribute("href");
      if (!href) throw new Error("検証ルームURLがありません。");
      // 動かした位置は、サーバーが受け付けた後に読む（画面の見込みの位置と比べない）。
      const results: { type: string; status?: string }[] = [];
      actor.on("websocket", (socket) =>
        socket.on("framereceived", ({ payload }) => {
          const text = String(payload);
          if (!text.includes('"note:move:result"')) return;
          results.push(JSON.parse(text) as { type: string; status?: string });
        }),
      );
      await actor.goto(`${app}${href}`);
      await actor.getByText("フリーボード", { exact: true }).first().click();
      await actor.getByRole("button", { name: "スタート" }).click();
      const composer = actor.getByRole("textbox", { name: "付箋を書く" });
      await composer.fill("動かす付箋");
      const submit = actor.getByRole("button", { name: "板に出す" });
      // つながる前は送れないので、送れるようになってから出す。
      await expect.poll(() => submit.isEnabled()).toBe(true);
      await submit.click();
      // フリーボードで書いた付箋は、この 1 枚だけが板に出る。
      const note = actor.getByTestId("board-canvas").getByTestId("note-card");
      await note.waitFor();
      const id = await note.getAttribute("data-note-id");
      if (!id) throw new Error("付箋の id がありません。");
      await peer.goto(`${app}${href}`);
      const peerNote = peer.locator(`[data-note-id="${id}"]`);
      await peerNote.waitFor();
      const before = await position(note);

      const box = await note.boundingBox();
      if (!box) throw new Error("付箋が表示されていません。");
      const start = { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 };
      await actor.mouse.move(start.x, start.y);
      await actor.mouse.down();
      await actor.mouse.move(start.x + 160, start.y + 120, { steps: 10 });
      await actor.mouse.up();

      await expect
        .poll(() => results.some(({ status }) => status === "accepted"))
        .toBe(true);
      await expect
        .poll(async () => (await position(note)).x - before.x)
        .toBeGreaterThan(50);
      const moved = await position(note);
      await expect.poll(() => position(peerNote)).toEqual(moved);
      await actor.reload();
      await note.waitFor();
      expect(await position(note)).toEqual(moved);
    } finally {
      await browser.close();
    }
  }, 60_000);
});
