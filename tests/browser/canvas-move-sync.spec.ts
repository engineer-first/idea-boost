import { chromium, type Locator, type Page } from "playwright";
import { describe, expect, test } from "vitest";

const app = process.env.AUTH_APP_TEST_URL;
type Bounds = { x: number; y: number; width: number; height: number };

async function login(page: Page, email: string): Promise<void> {
  await page.goto(`${app}/login?next=%2Fdev%2Fverify`);
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill("password");
  await page.getByRole("button", { name: "開発用ユーザーでログイン" }).click();
  await page.waitForURL(`${app}/dev/verify`);
}

async function startWork(actor: Page, peer: Page): Promise<void> {
  const startSharing = actor.getByRole("button", {
    name: "最初の人を開始",
    exact: true,
  });
  if (await startSharing.count()) await startSharing.click();
  else {
    await actor.getByTestId("room-timer").click();
  }
  // 発表開始のカウントダウンを含め、通常の操作可能な状態を待つ。
  for (const page of [actor, peer])
    await expect
      .poll(() => page.getByTestId("room-timer").getAttribute("data-status"), {
        timeout: 10000,
      })
      .toBe("running");
}

// 入室時に開くステップガイドなどを閉じ、ボードを操作できる状態にする。
// 遅れて開くことがあるので、続けて 2 回開いていないのを見てから戻る。
async function closeDialogs(page: Page): Promise<void> {
  for (let i = 0, clear = 0; i < 12 && clear < 2; i++) {
    await page.waitForTimeout(300);
    if ((await page.locator('[data-slot="dialog-overlay"]').count()) === 0) {
      clear++;
      continue;
    }
    clear = 0;
    await page.keyboard.press("Escape");
  }
}

async function bounds(note: Locator): Promise<Bounds> {
  const box = await note.boundingBox();
  if (!box) throw new Error("移動対象が表示されていません。");
  return box;
}

async function position(note: Locator): Promise<{ x: number; y: number }> {
  return note.evaluate((element) => {
    const placed = element.closest<HTMLElement>(
      '[data-testid^="board-note-"], [data-testid^="idea-value-feasibility-map-note-"]',
    );
    if (!placed) throw new Error("付箋の配置要素がありません。");
    return {
      x: Number.parseFloat(getComputedStyle(placed).left),
      y: Number.parseFloat(getComputedStyle(placed).top),
    };
  });
}

async function drag(
  page: Page,
  note: Locator,
): Promise<{ x: number; y: number }> {
  const box = await bounds(note);
  const x = box.x + box.width * 0.4;
  const y = box.y + box.height * 0.4;
  const id = await note.getAttribute("data-note-id");
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document
          .elementFromPoint(x, y)
          ?.closest("[data-note-id]")
          ?.getAttribute("data-note-id"),
      { x, y },
    ),
  ).toBe(id);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 24, y + 12, { steps: 4 });
  return { x, y };
}

// Storybookのfake transportでは二者への実配信を検証できない。
// 既存auth-entryと同じ専用dev:verify指定時に、別認証contextで実RoomDOへ接続する。
// 各caseは新規ルームだけを操作し、通常DBを使わない。
describe.skipIf(!app)("実RoomDOの他者移動同期", () => {
  test("3-2の共有付箋をマイ付箋欄上へドラッグしても未共有化せず、移動確定し再読込後も共有を保つ", async () => {
    const browser = await chromium.launch();
    try {
      const actor = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      const peer = await browser.newPage({
        viewport: { width: 1280, height: 720 },
      });
      actor.setDefaultTimeout(5_000);
      peer.setDefaultTimeout(5_000);
      await login(actor, "owner@example.test");
      await login(peer, "member@example.test");
      await Promise.all([
        actor.waitForResponse(
          (response) =>
            response.url().endsWith("/api/verification/rooms") &&
            response.request().method() === "POST",
        ),
        actor.getByRole("button", { name: /^3-2 / }).click(),
      ]);
      const fixed = actor.getByRole("link", {
        name: "このルームを固定して開く（追従なし）",
      });
      await fixed.waitFor();
      const href = await fixed.getAttribute("href");
      if (!href) throw new Error("検証ルームURLがありません。");
      const sent: { type: string }[] = [];
      actor.on("websocket", (socket) =>
        socket.on("framesent", ({ payload }) => {
          const message = JSON.parse(String(payload)) as { type: string };
          sent.push(message);
        }),
      );
      for (const page of [actor, peer]) {
        await page.goto(`${app}${href}`);
        await page.getByTestId("board-canvas").waitFor();
        await page.getByRole("button", { name: "ズームを100%に戻す" }).click();
      }
      await startWork(actor, peer);
      const note = actor
        .getByTestId("board-canvas")
        .getByTestId("note-card")
        .filter({ hasText: "学びたいことプロフィール" });
      const id = await note.getAttribute("data-note-id");
      expect(id).toBeTruthy();
      const peerNote = peer.locator(`[data-note-id="${id}"]`);
      await peerNote.waitFor();
      await actor.getByTestId("private-notes-scroll").waitFor();
      await drag(actor, note);
      await expect
        .poll(() => sent.some((message) => message.type === "note:move:start"))
        .toBe(true);
      const toolbar = actor.getByTestId("private-notes-toolbar");
      const target = await bounds(toolbar);
      await actor.mouse.move(
        target.x + target.width / 2,
        target.y + target.height / 2,
        { steps: 8 },
      );
      await actor.mouse.up();
      await expect
        .poll(() => sent.some((message) => message.type === "note:move:commit"))
        .toBe(true);
      const types = sent.map((message) => message.type);
      expect(types).not.toContain("note:unpublish");
      expect(types).not.toContain("note:move:cancel");
      expect(await peerNote.count()).toBe(1);
      await actor.reload();
      await actor.getByTestId("board-canvas").waitFor();
      await actor.getByTestId("private-notes-scroll").waitFor();
      expect(
        await actor
          .getByTestId("private-notes-toolbar")
          .locator(`[data-note-id="${id}"]`)
          .count(),
      ).toBe(0);
      await expect
        .poll(() =>
          actor
            .getByTestId("board-canvas")
            .locator(`[data-note-id="${id}"]`)
            .count(),
        )
        .toBe(1);
      await peer.reload();
      await peer.getByTestId("board-canvas").waitFor();
      expect(await peerNote.count()).toBe(1);
    } finally {
      await browser.close();
    }
  });
  test("1-2で発表を終えてマイ付箋を出し切った人が、欄の列の何も見えていない所へ共有付箋を離すと、離した位置に保存され相手にも同じ位置で出る", async () => {
    const browser = await chromium.launch();
    try {
      const viewport = { width: 1280, height: 720 };
      const actorContext = await browser.newContext({ viewport });
      const peerContext = await browser.newContext({ viewport });
      const owner = await actorContext.newPage();
      const member = await peerContext.newPage();
      await login(owner, "owner@example.test");
      await login(member, "member@example.test");
      // ステップガイドは遅れて開くことがある。押す操作を遮ったら、その場で閉じる。
      for (const page of [owner, member])
        await page.addLocatorHandler(
          page.locator('[data-slot="dialog-overlay"]'),
          async () => {
            await page.keyboard.press("Escape");
          },
        );
      // マイ付箋を出せるのは今の発表者だけで、最初の発表者は検証ルームごとに変わる。
      // 2人のどちらかが発表者のルームになるまで作り直す。
      let actor: Page | undefined;
      let peer: Page | undefined;
      for (let attempt = 0; attempt < 6 && !actor; attempt++) {
        if (attempt > 0) await owner.goto(`${app}/dev/verify`);
        // 操作ページの「固定して開く」のリンクは、作る前のルームを指したまま読めることがある。
        // 操作ページのボタンと同じ要求を送り、応答のルームを直接開く（リンクと同じ行き先）。
        const roomId = await owner.evaluate(async () => {
          const response = await fetch("/api/verification/rooms", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ checkpoint: "1-2" }),
          });
          if (!response.ok) throw new Error("検証ルームを作れません。");
          return ((await response.json()) as { roomId: string }).roomId;
        });
        const href = `/rooms/${roomId}`;
        for (const page of [owner, member]) {
          await page.goto(`${app}${href}`);
          await page.getByTestId("board-canvas").waitFor();
          await page.evaluate(() => document.fonts.ready);
          await closeDialogs(page);
          await page
            .getByRole("button", { name: "ズームを100%に戻す" })
            .click();
        }
        for (const page of [owner, member]) await closeDialogs(page);
        // 発表を始める操作が出てから押す（出る前に数えると、タイマーを探して待ち続ける）。
        await owner
          .getByRole("button", { name: "最初の人を開始", exact: true })
          .or(owner.getByTestId("room-timer"))
          .first()
          .waitFor();
        await startWork(owner, member);
        for (const page of [owner, member]) await closeDialogs(page);
        const waits = async (page: Page) =>
          (await page.getByText("自分の番で発表できます").count()) > 0;
        if (!(await waits(owner))) [actor, peer] = [owner, member];
        else if (!(await waits(member))) [actor, peer] = [member, owner];
      }
      if (!actor || !peer)
        throw new Error("2人のどちらも発表者になりませんでした。");
      // 発表者のマイ付箋を盤面へ出し切る。欄は見出しだけの短い箱になる。
      const toolbar = actor.getByTestId("private-notes-toolbar");
      const mine = toolbar.getByTestId("note-card");
      for (let i = 0; (await mine.count()) > 0 && i < 4; i++) {
        const left = await mine.count();
        const card = await bounds(mine.first());
        await actor.mouse.move(card.x + card.width * 0.4, card.y + 20);
        await actor.mouse.down();
        await actor.mouse.move(300 + i * 40, 250 + i * 30, { steps: 10 });
        await actor.mouse.up();
        await expect.poll(() => mine.count()).toBeLessThan(left);
      }
      // 次の人へ番を渡す。発表者の間は、聞き手の長い欄に隠れないよう欄の列を避けて保存する（#1534）。
      // 番を渡した後は、見えている欄だけを避ける。
      const passTurn = actor.getByRole("button", { name: "次の人へ" });
      await passTurn.click();
      await expect.poll(() => passTurn.count(), { timeout: 20_000 }).toBe(0);
      // 次の人の発表が始まる（カウントダウンの間は盤面を動かせない）のを待つ。
      await expect
        .poll(
          () => actor.getByTestId("room-timer").getAttribute("data-status"),
          {
            timeout: 20_000,
          },
        )
        .toBe("running");
      await closeDialogs(actor);
      const column = await bounds(actor.getByTestId("private-notes-dock"));
      await expect
        .poll(async () => {
          const panel = await bounds(toolbar);
          return column.y + column.height - (panel.y + panel.height);
        })
        .toBeGreaterThan(260);
      const panel = await bounds(toolbar);
      const notes = actor.locator(
        '[data-testid="board-canvas"] [data-testid="note-card"]',
      );
      let note: Locator | undefined;
      for (let i = 0; i < (await notes.count()) && !note; i++) {
        const candidate = notes.nth(i);
        const box = await bounds(candidate);
        // 欄の列より左にあり、掴む点のいちばん手前がその付箋（ほかの付箋や HUD に隠れていない）。
        const grabbed = await actor.evaluate(
          ({ x, y }) =>
            document
              .elementFromPoint(x, y)
              ?.closest("[data-note-id]")
              ?.getAttribute("data-note-id"),
          { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 },
        );
        if (
          box.x + box.width < column.x - 20 &&
          grabbed === (await candidate.getAttribute("data-note-id"))
        )
          note = candidate;
      }
      if (!note) throw new Error("操作可能な付箋がありません。");
      const id = await note.getAttribute("data-note-id");
      const peerNote = peer
        .getByTestId("board-canvas")
        .locator(`[data-note-id="${id}"]`);
      await peerNote.waitFor();
      const box = await bounds(note);
      const pointer = await drag(actor, note);
      // 付箋の箱が欄の列に入り、見えている欄より下に来る所まで運ぶ。
      await actor.mouse.move(
        pointer.x + (column.x + 20 - box.x),
        pointer.y + (panel.y + panel.height + 40 - box.y),
        { steps: 12 },
      );
      await expect
        .poll(async () => (await bounds(note)).x)
        .toBeGreaterThan(column.x);
      const held = await position(note);
      await actor.mouse.up();
      // 離した後、相手に確定の位置が届くまで待ってから、自分の画面の位置も確かめる。
      const offBy = async (target: Locator) => {
        const now = await position(target);
        return Math.max(Math.abs(now.x - held.x), Math.abs(now.y - held.y));
      };
      await expect
        .poll(() => offBy(peerNote), { timeout: 10_000 })
        .toBeLessThan(0.5);
      expect(await offBy(note)).toBeLessThan(0.5);
      // 読み込み直しても、離した位置のまま。
      await peer.reload();
      await peer.getByTestId("board-canvas").waitFor();
      await expect
        .poll(() => offBy(peerNote), { timeout: 10_000 })
        .toBeLessThan(0.5);
    } finally {
      await browser.close();
    }
  }, 120_000);
  test.each(["1-2", "1-3", "3-3"])(
    "%sで他者preview・取消・確定・切断が一致する",
    async (checkpoint) => {
      const browser = await chromium.launch();
      try {
        const actorContext = await browser.newContext({
          viewport: { width: 1280, height: 720 },
        });
        const peerContext = await browser.newContext({
          viewport: { width: 1280, height: 720 },
        });
        const actor = await actorContext.newPage();
        const peer = await peerContext.newPage();
        await login(actor, "owner@example.test");
        await login(peer, "member@example.test");
        await Promise.all([
          actor.waitForResponse(
            (response) =>
              response.url().endsWith("/api/verification/rooms") &&
              response.request().method() === "POST",
          ),
          actor
            .getByRole("button", { name: new RegExp(`^${checkpoint} `) })
            .click(),
        ]);
        const fixed = actor.getByRole("link", {
          name: "このルームを固定して開く（追従なし）",
        });
        await fixed.waitFor();
        const href = await fixed.getAttribute("href");
        if (!href) throw new Error("検証ルームURLがありません。");
        for (const page of [actor, peer]) {
          await page.goto(`${app}${href}`);
          await page.getByTestId("board-canvas").waitFor();
          await page.evaluate(() => document.fonts.ready);
          await page
            .getByRole("button", { name: "ズームを100%に戻す" })
            .click();
          await expect
            .poll(async () =>
              (
                await page.getByTestId("board-canvas").getAttribute("style")
              )?.includes(
                checkpoint.startsWith("3-") ? "scale(1)" : "scale(0.75)",
              ),
            )
            .toBe(true);
        }
        await startWork(actor, peer);
        const notes = actor.locator(
          '[data-testid="board-canvas"] [data-testid="note-card"]',
        );
        let note: Locator | undefined;
        for (let i = 0; i < (await notes.count()); i++) {
          const candidate = notes.nth(i),
            box = await bounds(candidate);
          if (
            box.x > 380 &&
            box.y > 230 &&
            box.x + box.width < 1180 &&
            box.y + box.height < 590
          ) {
            note = candidate;
            break;
          }
        }
        if (!note) throw new Error("操作可能な付箋がありません。");
        const id = await note.getAttribute("data-note-id");
        const peerNote = peer.locator(`[data-note-id="${id}"]`).first();
        const before = await bounds(peerNote);
        const actorBefore = await bounds(note);
        const savedBefore = await position(peerNote);
        const actorCamera = await actor
          .getByTestId("board-canvas")
          .getAttribute("style");
        const pointer = await drag(actor, note);
        await expect
          .poll(async () => (await bounds(note)).x - actorBefore.x)
          .toBeGreaterThan(15);
        const preview = await bounds(note);
        expect(
          await actor.getByTestId("board-canvas").getAttribute("style"),
        ).toBe(actorCamera);
        await expect
          .poll(async () =>
            Math.abs(
              (await bounds(peerNote)).x -
                before.x -
                (preview.x - actorBefore.x),
            ),
          )
          .toBeLessThan(0.5);
        await expect
          .poll(async () =>
            Math.abs(
              (await bounds(peerNote)).y -
                before.y -
                (preview.y - actorBefore.y),
            ),
          )
          .toBeLessThan(0.5);
        // 同じdragを保持したまま再度動かし、最初の通知だけでなく追従を確認する。
        await actor.mouse.move(pointer.x + 44, pointer.y + 22, { steps: 4 });
        await expect
          .poll(async () => (await bounds(note)).x - preview.x)
          .toBeGreaterThan(10);
        const continued = await position(note);
        await expect
          .poll(async () =>
            Math.abs((await position(peerNote)).x - continued.x),
          )
          .toBeLessThan(0.5);
        await expect
          .poll(async () =>
            Math.abs((await position(peerNote)).y - continued.y),
          )
          .toBeLessThan(0.5);
        // pointerup前の取消で他者のoverlayも消し、確定座標へ戻す。
        await actor.keyboard.press("Escape");
        await actor.mouse.up();
        await expect
          .poll(async () => Math.abs((await bounds(peerNote)).x - before.x))
          .toBeLessThan(0.5);
        await expect
          .poll(async () => Math.abs((await bounds(peerNote)).y - before.y))
          .toBeLessThan(0.5);
        await peer.reload();
        await peer.getByTestId("board-canvas").waitFor();
        await peer.getByRole("button", { name: "ズームを100%に戻す" }).click();
        await expect
          .poll(async () => await position(peerNote))
          .toEqual(savedBefore);
        // 次のoperationは前回の終了通知に消されず、pointerup後の確定に揃う。
        await drag(actor, note);
        await expect
          .poll(async () => (await position(note)).x - savedBefore.x)
          .toBeGreaterThan(10);
        const second = await position(note);
        await expect
          .poll(async () => Math.abs((await position(peerNote)).x - second.x))
          .toBeLessThan(0.5);
        await actor.mouse.up();
        await expect
          .poll(async () => Math.abs((await position(peerNote)).x - second.x))
          .toBeLessThan(0.5);
        await peer.reload();
        await peer.getByTestId("board-canvas").waitFor();
        await peer.getByRole("button", { name: "ズームを100%に戻す" }).click();
        await expect
          .poll(async () => Math.abs((await position(peerNote)).x - second.x))
          .toBeLessThan(0.5);
        await expect
          .poll(async () => Math.abs((await position(peerNote)).y - second.y))
          .toBeLessThan(0.5);
        // 実ブラウザを閉じると相手の未確定表示は即時消え、保存済み位置に戻る。
        await drag(actor, note);
        await expect
          .poll(async () => (await position(peerNote)).x - second.x)
          .toBeGreaterThan(10);
        await actorContext.close();
        await expect
          .poll(async () => Math.abs((await position(peerNote)).x - second.x))
          .toBeLessThan(0.5);
        await expect
          .poll(async () => Math.abs((await position(peerNote)).y - second.y))
          .toBeLessThan(0.5);
      } finally {
        await browser.close();
      }
    },
  );
});
