// フリーボードの画面のカード（ADR 0046）。置くのは HTTP、動かす・並べる・消す・戻すのは WS。
// 中身は在籍者だけが読める。WS には id・番号・位置・大きさだけを流す。
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import {
  BOARD_CODE_SUMMARY_MAX,
  BOARD_HTML_MAX_BYTES,
  BOARD_IMAGE_LIMIT,
  BOARD_IMAGE_MAX_BYTES,
} from "../../contracts/board-image";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "../test-helpers";
import { readPrdBoardMaterials } from "./prd-board-materials";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});
function guest(name: string): TestUser {
  return { sub: crypto.randomUUID(), kind: "guest", email: null, name };
}
function send(socket: RoomSocket, message: Record<string, unknown>) {
  socket.ws.send(JSON.stringify(message));
}
async function replyOf(socket: RoomSocket, type: string) {
  for (let i = 0; i < 30; i++) {
    const message = await Promise.race([
      socket.next(),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`${type} が届きませんでした。`)),
          2000,
        ),
      ),
    ]);
    if (message.type === type) return message;
  }
  throw new Error(`${type} が届きませんでした。`);
}

async function setup(mode: "flow" | "free") {
  const owner = guest("はな");
  const peer = guest("たろう");
  const { roomId, inviteCode } = await createRoomAs(owner);
  await joinRoomAs(peer, inviteCode);
  const a = await connectRoomAs(owner, roomId);
  const b = await connectRoomAs(peer, roomId);
  sockets.push(a, b);
  await a.next();
  await b.next();
  if (mode === "free") {
    send(a, {
      type: "room:board-mode",
      boardMode: "free",
      operationId: crypto.randomUUID(),
    });
    await replyOf(b, "room:board-mode-changed");
  }
  send(a, { type: "start_phase" });
  await replyOf(a, "phase:updated");
  await replyOf(b, "phase:updated");
  return { roomId, owner, peer, a, b };
}

// PNG の頭 8 バイト＋中身。形式は頭のバイトで確かめる。
function png(size = 64): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
}

async function upload(
  user: TestUser,
  roomId: string,
  body: BodyInit,
  options: {
    id?: string;
    kind?: "image" | "code";
    type?: string;
    x?: number;
  } = {},
) {
  const query = new URLSearchParams({
    id: options.id ?? crypto.randomUUID(),
    kind: options.kind ?? "image",
    x: String(options.x ?? 100),
    y: "200",
    width: "320",
    height: "240",
  });
  return exports.default.fetch(
    `https://api.test/api/rooms/${roomId}/images?${query}`,
    {
      method: "POST",
      headers: {
        Cookie: await sessionCookieFor(user),
        "Content-Type": options.type ?? "image/png",
      },
      body,
    },
  );
}
async function read(user: TestUser, roomId: string, imageId: string) {
  return exports.default.fetch(
    `https://api.test/api/rooms/${roomId}/images/${imageId}`,
    { headers: { Cookie: await sessionCookieFor(user) } },
  );
}

describe("フリーボードの画面のカード", () => {
  it("置いた画面は番号つきで全員の板に出て、在籍者だけが中身を読める。入り直しても残る", async () => {
    const { roomId, owner, peer, b } = await setup("free");
    const response = await upload(owner, roomId, png());
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: true;
      image: { id: string };
    };
    expect(body).toMatchObject({
      ok: true,
      image: { seq: 1, kind: "image", x: 100, y: 200, width: 320, height: 240 },
    });
    expect(await replyOf(b, "image:added")).toEqual({
      type: "image:added",
      image: body.image,
    });

    const image = await read(peer, roomId, body.image.id);
    expect(image.status).toBe(200);
    expect(image.headers.get("Content-Type")).toBe("image/png");
    expect(image.headers.get("Cache-Control")).toContain("private");
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(png());

    const outsider = guest("よそ");
    expect((await read(outsider, roomId, body.image.id)).status).toBe(404);
    expect((await upload(outsider, roomId, png())).status).toBe(404);

    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      images: [body.image],
    });
  });

  it("同じ id で送り直しても 1 枚だけ置く", async () => {
    const { roomId, owner } = await setup("free");
    const id = crypto.randomUUID();
    const first = await (await upload(owner, roomId, png(), { id })).json();
    const second = await (await upload(owner, roomId, png(), { id })).json();
    expect(second).toEqual(first);
    await runInRoomDO(roomId, (_room, state) => {
      expect(
        state.storage.sql.exec("SELECT COUNT(*) AS n FROM board_images").one()
          .n,
      ).toBe(1);
    });
  });

  it("貼った HTML は要約の文字だけを持つコードの画面にする", async () => {
    const { roomId, owner, peer } = await setup("free");
    const summary = "見出し: ログイン\nボタン: 送る";
    const response = await upload(owner, roomId, summary, {
      kind: "code",
      type: "text/plain; charset=utf-8",
    });
    const body = (await response.json()) as { image: { id: string } };
    expect(body).toMatchObject({ ok: true, image: { kind: "code", seq: 1 } });
    const text = await read(peer, roomId, body.image.id);
    expect(text.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await text.text()).toBe(summary);
    const long = await upload(
      owner,
      roomId,
      "あ".repeat(BOARD_CODE_SUMMARY_MAX + 1),
      { kind: "code", type: "text/plain; charset=utf-8" },
    );
    expect(await long.json()).toEqual({ ok: false, reason: "too-large" });
  });

  it("貼った画面の HTML はそのまま持ち、スクリプトを動かさず別の origin に隔てる CSP を付けて返す", async () => {
    const { roomId, owner, peer } = await setup("free");
    const html =
      '<!DOCTYPE html><html><head><script src="https://cdn.tailwindcss.com"></script></head><body><h1>ログイン</h1></body></html>';
    const response = await upload(owner, roomId, html, {
      kind: "code",
      type: "text/html; charset=utf-8",
    });
    const body = (await response.json()) as { image: { id: string } };
    expect(body).toMatchObject({ ok: true, image: { kind: "code", seq: 1 } });
    const page = await read(peer, roomId, body.image.id);
    expect(page.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    const policy = page.headers.get("Content-Security-Policy") ?? "";
    // スクリプトも allow-same-origin も付けず、アプリのクッキー・保存域に触れない別の origin で描く。
    expect(policy).toMatch(/^sandbox;/);
    expect(policy).not.toContain("allow-scripts");
    expect(policy).not.toContain("allow-same-origin");
    expect(policy).toContain("script-src 'none'");
    expect(policy).toContain("connect-src 'none'");
    expect(policy).toContain("form-action 'none'");
    expect(page.headers.get("Cache-Control")).toContain("private");
    expect(await page.text()).toBe(html);

    // PRD の材料には、タグを外した文言を渡す。
    await runInRoomDO(roomId, (_room, state) => {
      const materials = readPrdBoardMaterials(state.storage.sql);
      expect(materials.screens[0]).toMatchObject({ kind: "code" });
      expect(materials.screens[0]?.summary).toContain("ログイン");
      expect(materials.screens[0]?.summary).not.toContain("<");
      expect(materials.screens[0]?.summary).not.toContain("tailwind");
    });

    const large = await upload(
      owner,
      roomId,
      `<html>${"a".repeat(BOARD_HTML_MAX_BYTES)}</html>`,
      { kind: "code", type: "text/html; charset=utf-8" },
    );
    expect(await large.json()).toEqual({ ok: false, reason: "too-large" });
    // 見る人の枠を自動で外のページへ移す meta は受けない。
    const refresh = await upload(
      owner,
      roomId,
      '<html><head><META HTTP-EQUIV = "Refresh" content="0;url=https://x.test/"></head></html>',
      { kind: "code", type: "text/html; charset=utf-8" },
    );
    expect(await refresh.json()).toEqual({ ok: false, reason: "format" });
    // 文字参照で書いても、ブラウザは refresh と読む。値を見ずに http-equiv ごと断る。
    for (const value of ["&#114;efresh", "re&#x66;resh"]) {
      const encoded = await upload(
        owner,
        roomId,
        `<html><head><meta http-equiv="${value}" content="0;url=https://x.test/"></head></html>`,
        { kind: "code", type: "text/html; charset=utf-8" },
      );
      expect(await encoded.json()).toEqual({ ok: false, reason: "format" });
    }
    const notUtf8 = await upload(owner, roomId, new Uint8Array([0xff, 0xfe]), {
      kind: "code",
      type: "text/html; charset=utf-8",
    });
    expect(await notUtf8.json()).toEqual({ ok: false, reason: "format" });
  });

  it("画像でない中身・大きすぎる画像・上限を超えた画面は置かず、理由を返す", async () => {
    const { roomId, owner } = await setup("free");
    const html = new TextEncoder().encode("<html><script></script></html>");
    expect(
      await (await upload(owner, roomId, html, { type: "image/png" })).json(),
    ).toEqual({ ok: false, reason: "format" });
    expect(
      await (
        await upload(owner, roomId, png(), { type: "image/svg+xml" })
      ).json(),
    ).toEqual({ ok: false, reason: "format" });
    expect(
      await (
        await upload(owner, roomId, png(BOARD_IMAGE_MAX_BYTES + 1))
      ).json(),
    ).toEqual({ ok: false, reason: "too-large" });

    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 1; i <= BOARD_IMAGE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO board_images(id,seq,kind,x,y,width,height,content_type,body,created_by,created_at) VALUES(?,?,'image',0,0,100,100,'image/png',?,?,0)",
          crypto.randomUUID(),
          i,
          png(),
          owner.sub,
        );
    });
    expect(await (await upload(owner, roomId, png())).json()).toEqual({
      ok: false,
      reason: "limit",
    });
  });

  it("流れに沿って進めるときは置けない", async () => {
    const { roomId, owner } = await setup("flow");
    expect(await (await upload(owner, roomId, png())).json()).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("動かす・並べるは位置と大きさをまとめて全員に届け、消すと読めず、戻すと同じ番号で戻る", async () => {
    const { roomId, owner, peer, a, b } = await setup("free");
    const one = (
      (await (await upload(owner, roomId, png())).json()) as {
        image: { id: string };
      }
    ).image;
    const two = (
      (await (await upload(owner, roomId, png(), { x: 600 })).json()) as {
        image: { id: string };
      }
    ).image;
    await replyOf(b, "image:added");
    await replyOf(b, "image:added");

    const placements = [
      { imageId: one.id, x: 0, y: 0, width: 300, height: 200 },
      { imageId: two.id, x: 340, y: 0, width: 150, height: 200 },
    ];
    send(b, { type: "image:place", placements });
    expect(await replyOf(a, "image:placed")).toEqual({
      type: "image:placed",
      placements,
    });

    send(a, { type: "image:delete", imageId: one.id });
    expect(await replyOf(b, "image:deleted")).toEqual({
      type: "image:deleted",
      imageId: one.id,
    });
    expect((await read(peer, roomId, one.id)).status).toBe(404);

    send(a, { type: "image:undelete", imageId: one.id });
    expect(await replyOf(b, "image:added")).toEqual({
      type: "image:added",
      image: {
        id: one.id,
        seq: 1,
        kind: "image",
        x: 0,
        y: 0,
        width: 300,
        height: 200,
      },
    });
    expect((await read(peer, roomId, one.id)).status).toBe(200);

    // 消した画面の番号は詰めない。
    send(a, { type: "image:delete", imageId: two.id });
    await replyOf(b, "image:deleted");
    const three = await (await upload(owner, roomId, png())).json();
    expect(three).toMatchObject({ ok: true, image: { seq: 3 } });
  });

  it("消した画面は上限に数えない", async () => {
    const { roomId, owner } = await setup("free");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 1; i <= BOARD_IMAGE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO board_images(id,seq,kind,x,y,width,height,content_type,body,created_by,created_at,deleted_at) VALUES(?,?,'image',0,0,100,100,'image/png',?,?,0,?)",
          crypto.randomUUID(),
          i,
          png(),
          owner.sub,
          Date.now(),
        );
    });
    expect(await (await upload(owner, roomId, png())).json()).toMatchObject({
      ok: true,
      image: { seq: BOARD_IMAGE_LIMIT + 1 },
    });
  });

  it("板に無い画面は動かせず、ルームを閉じると画面も消す", async () => {
    const { roomId, owner, a } = await setup("free");
    send(a, {
      type: "image:place",
      placements: [
        { imageId: crypto.randomUUID(), x: 0, y: 0, width: 100, height: 100 },
      ],
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    await upload(owner, roomId, png());
    await runInRoomDO(roomId, (room, state) => {
      (room as unknown as { closeRoom(): void }).closeRoom();
      expect(
        state.storage.sql.exec("SELECT COUNT(*) AS n FROM board_images").one()
          .n,
      ).toBe(0);
    });
  });

  it("外された人・閉じたルーム・元の成果に入れなくなった続きのルームでは、置けず読めない", async () => {
    const { roomId, owner, peer } = await setup("free");
    const placed = (
      (await (await upload(owner, roomId, png())).json()) as {
        image: { id: string };
      }
    ).image;
    // 外された人。
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec("DELETE FROM members WHERE user_id = ?", peer.sub);
    });
    expect((await read(peer, roomId, placed.id)).status).toBe(404);
    expect((await upload(peer, roomId, png())).status).toBe(404);
    // 元の成果が消えた続きのルーム（WS の接続と同じく、元の成果に確かめる）。
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO room_continuation(id, origin_room_id, origin_expires_at, cards_json) VALUES(1, ?, ?, '[]')",
        crypto.randomUUID(),
        Date.now() + 60_000,
      );
    });
    expect((await read(owner, roomId, placed.id)).status).toBe(404);
    expect((await upload(owner, roomId, png())).status).toBe(404);
  });

  it("閉じたルームには置けず、読めない", async () => {
    const { roomId, owner } = await setup("free");
    const placed = (
      (await (await upload(owner, roomId, png())).json()) as {
        image: { id: string };
      }
    ).image;
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec("UPDATE room_creation_marker SET closed = 1");
    });
    expect((await read(owner, roomId, placed.id)).status).toBe(404);
    expect((await upload(owner, roomId, png())).status).toBe(404);
  });

  it("消した控えも合わせて保存する数に上限があり、古い控えから片づける", async () => {
    const { roomId, owner } = await setup("free");
    const now = Date.now();
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 1; i <= BOARD_IMAGE_LIMIT * 2; i++)
        state.storage.sql.exec(
          "INSERT INTO board_images(id,seq,kind,x,y,width,height,content_type,body,created_by,created_at,deleted_at) VALUES(?,?,'image',0,0,100,100,'image/png',?,?,0,?)",
          `old-${i}`,
          i,
          png(),
          owner.sub,
          now - 60_000 + i,
        );
    });
    expect(await (await upload(owner, roomId, png())).json()).toMatchObject({
      ok: true,
    });
    await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      expect(
        Number(sql.exec("SELECT COUNT(*) AS n FROM board_images").one().n),
      ).toBeLessThanOrEqual(BOARD_IMAGE_LIMIT * 2);
      expect(
        sql.exec("SELECT id FROM board_images WHERE id = 'old-1'").toArray(),
      ).toHaveLength(0);
    });
  });

  it("最後の画面を消して控えが片づいても、番号を使い回さない", async () => {
    const { roomId, owner, a } = await setup("free");
    await upload(owner, roomId, png());
    const second = (
      (await (await upload(owner, roomId, png())).json()) as {
        image: { id: string; seq: number };
      }
    ).image;
    expect(second.seq).toBe(2);
    send(a, { type: "image:delete", imageId: second.id });
    await replyOf(a, "image:deleted");
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "UPDATE board_images SET deleted_at = 0 WHERE id = ?",
        second.id,
      );
    });
    expect(await (await upload(owner, roomId, png())).json()).toMatchObject({
      ok: true,
      image: { seq: 3 },
    });
  });

  it("戻すと上限を超えるときは戻さず、理由を返す", async () => {
    const { roomId, owner, a } = await setup("free");
    const removed = (
      (await (await upload(owner, roomId, png())).json()) as {
        image: { id: string };
      }
    ).image;
    send(a, { type: "image:delete", imageId: removed.id });
    await replyOf(a, "image:deleted");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 1; i <= BOARD_IMAGE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO board_images(id,seq,kind,x,y,width,height,content_type,body,created_by,created_at) VALUES(?,?,'image',0,0,100,100,'image/png',?,?,0)",
          crypto.randomUUID(),
          i + 10,
          png(),
          owner.sub,
        );
    });
    send(a, { type: "image:undelete", imageId: removed.id });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect((await read(owner, roomId, removed.id)).status).toBe(404);
  });
});
