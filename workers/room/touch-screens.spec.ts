// 触れる画面案（ADR 0074）。直しは部品 1 つずつ保存してその場で全員に届き、入り直しても残る。
// 直せるのは、閉じていない続きのルームの自由な盤面の在籍者だけ。ほかの人が書いている物は消せない。
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import type { TouchPage } from "../../contracts/touch-screen";
import {
  TOUCH_SCREEN_CARDS_MAX,
  type TouchOp,
} from "../../contracts/touch-screen-ops";
import worker from "../api-worker";
import {
  connectRoomAs,
  createRoomAs,
  endTimerForTest,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "../test-helpers";
import { createTouchScreen, readTouchScreen } from "./touch-screens";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});
function member(name: string): TestUser {
  const sub = crypto.randomUUID();
  return { sub, email: `${sub}@test.invalid`, name };
}
function send(socket: RoomSocket, message: Record<string, unknown>) {
  socket.ws.send(JSON.stringify(message));
}
async function nextOf(socket: RoomSocket, ...types: string[]) {
  for (let i = 0; i < 30; i++) {
    const message = await Promise.race([
      socket.next(),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`${types.join("・")} が届きませんでした。`)),
          2000,
        ),
      ),
    ]);
    if (types.includes(message.type)) return message as Record<string, unknown>;
  }
  throw new Error(`${types.join("・")} が届きませんでした。`);
}
async function join(user: TestUser, roomId: string) {
  const socket = await connectRoomAs(user, roomId);
  sockets.push(socket);
  const snapshot = (await socket.next()) as Record<string, unknown>;
  return { socket, snapshot };
}

const cardId = "61111111-1111-4111-8111-111111111111";
const pages: TouchPage[] = [
  {
    id: "s1",
    title: "気分",
    parts: [
      { id: "h1", kind: "heading", text: "今日の気分は？" },
      {
        id: "c1",
        kind: "choice",
        label: "",
        options: [
          { id: "o1", text: "がっつり" },
          { id: "o2", text: "軽め" },
        ],
      },
    ],
  },
];

/** 完了した成果から、本物の道で続きのルームを開く（入るたびに元の成果を確かめるため、表だけでは作れない）。 */
async function openContinuation(owner: TestUser, peer: TestUser) {
  const origin = await createRoomAs(owner);
  await joinRoomAs(peer, origin.inviteCode);
  await runInRoomDO(origin.roomId, async (room, state) => {
    await room.setPhase({ kind: "step", phase: 3, step: 5 }, owner.sub);
    for (const phase of [1, 2, 3])
      state.storage.sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?,?,?,?,?)",
        phase,
        crypto.randomUUID(),
        `決定${phase}`,
        owner.sub,
        new Date().toISOString(),
      );
  });
  await endTimerForTest(origin.roomId);
  const { socket } = await join(owner, origin.roomId);
  send(socket, { type: "outcome:publish" });
  await nextOf(socket, "outcome:published");
  let roomId = "";
  for (const user of [owner, peer]) {
    const response = await worker.fetch(
      new Request(
        `https://api.test/api/completed-rooms/${origin.roomId}/continue`,
        {
          method: "POST",
          headers: {
            Cookie: await sessionCookieFor(user),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ expectedPrincipal: user.sub }),
        },
      ),
      env,
    );
    expect(response.status).toBe(200);
    roomId = ((await response.json()) as { roomId: string }).roomId;
  }
  return roomId;
}
async function openPlainRoom(owner: TestUser, peer: TestUser, free: boolean) {
  const { roomId, inviteCode } = await createRoomAs(owner);
  await joinRoomAs(peer, inviteCode);
  const { socket } = await join(owner, roomId);
  if (free) {
    send(socket, {
      type: "room:board-mode",
      boardMode: "free",
      operationId: crypto.randomUUID(),
    });
    await nextOf(socket, "room:board-mode-changed");
  }
  send(socket, { type: "start_phase" });
  await nextOf(socket, "phase:updated");
  return roomId;
}

async function setup(room: "continuation" | "free" | "flow" = "continuation") {
  const owner = member("はな");
  const peer = member("たろう");
  const roomId =
    room === "continuation"
      ? await openContinuation(owner, peer)
      : await openPlainRoom(owner, peer, room === "free");
  await runInRoomDO(roomId, (_room, state) => {
    // 作れない部屋でも、残った行を直せないことを確かめるため、行はじかに入れる。
    if (!createTouchScreen(state.storage.sql, cardId, pages))
      state.storage.sql.exec(
        "INSERT INTO touch_screens(card_id, pages_json, revision, created_at, updated_at) VALUES(?, ?, 0, 0, 0)",
        cardId,
        JSON.stringify(pages),
      );
  });
  const a = await join(owner, roomId);
  const b = await join(peer, roomId);
  return { roomId, owner, peer, a, b };
}
function edit(socket: RoomSocket, ...ops: TouchOp[]): string {
  const operationId = crypto.randomUUID();
  send(socket, { type: "touch-screen:edit", operationId, cardId, ops });
  return operationId;
}
function stored(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    readTouchScreen(state.storage.sql, cardId),
  );
}

describe("触れる画面案", () => {
  it("2 人が同時に別の文を直しても両方が残り、入り直した人にも届く", async () => {
    const { roomId, peer, a, b } = await setup();
    expect(a.snapshot.touchScreens).toEqual([{ cardId, revision: 0, pages }]);
    const first = edit(a.socket, { op: "set", key: "h1", text: "いまの気分" });
    edit(b.socket, { op: "set", key: "c1.o1", text: "肉" });
    let latest: Record<string, unknown> = {};
    const operations: unknown[] = [];
    for (const _ of [1, 2]) {
      latest = await nextOf(b.socket, "touch-screen:updated", "error");
      operations.push(latest.operationId);
    }
    expect(operations).toContain(first);
    expect(latest.screen).toMatchObject({
      revision: 2,
      pages: [
        {
          parts: [
            { text: "いまの気分" },
            { options: [{ text: "肉" }, { text: "軽め" }] },
          ],
        },
      ],
    });
    // だれが直したかは配らない。
    expect(JSON.stringify(latest)).not.toContain(peer.sub);
    const again = await join(peer, roomId);
    expect(again.snapshot.touchScreens).toEqual([latest.screen]);
  });

  it("ほかの人が書いている文は書き換えられず、その部品も消せない。書き終えると消せる", async () => {
    const { roomId, owner, a, b } = await setup();
    send(a.socket, {
      type: "touch-screen:writing",
      writing: { cardId, key: "c1.o1" },
    });
    const writings = await nextOf(b.socket, "touch-screen:writings");
    expect(writings.writings).toEqual([{ cardId, key: "c1.o1" }]);
    expect(JSON.stringify(writings)).not.toContain(owner.sub);
    for (const op of [
      { op: "remove", partId: "c1" },
      { op: "remove-item", partId: "c1", itemId: "o1" },
      { op: "set", key: "c1.o1", text: "上書き" },
    ] satisfies TouchOp[]) {
      const operationId = edit(b.socket, op);
      expect(
        await nextOf(b.socket, "error", "touch-screen:updated"),
      ).toMatchObject({ code: "content-conflict", operationId });
    }
    expect(await stored(roomId)).toMatchObject({ revision: 0, pages });
    send(a.socket, { type: "touch-screen:writing", writing: null });
    expect(await nextOf(b.socket, "touch-screen:writings")).toMatchObject({
      writings: [],
    });
    edit(b.socket, { op: "remove", partId: "c1" });
    expect(
      await nextOf(b.socket, "error", "touch-screen:updated"),
    ).toMatchObject({ screen: { revision: 1 } });
  });

  it("書いている人の接続が切れたら、書いている印を外す", async () => {
    const { a, b } = await setup();
    send(a.socket, {
      type: "touch-screen:writing",
      writing: { cardId, key: "h1" },
    });
    await nextOf(b.socket, "touch-screen:writings");
    a.socket.close();
    expect(await nextOf(b.socket, "touch-screen:writings")).toMatchObject({
      writings: [],
    });
  });

  it("書いている人が外されたら、残った人の画面から書いている印を外す", async () => {
    const { owner, a, b } = await setup();
    send(a.socket, {
      type: "touch-screen:writing",
      writing: { cardId, key: "h1" },
    });
    await nextOf(b.socket, "touch-screen:writings");
    send(b.socket, {
      type: "member:remove",
      targetUserId: owner.sub,
      operationId: crypto.randomUUID(),
    });
    expect(await nextOf(b.socket, "touch-screen:writings")).toMatchObject({
      writings: [],
    });
  });

  it("画面案に無い文には、書いている印を付けられない", async () => {
    const { a, b } = await setup();
    send(a.socket, {
      type: "touch-screen:writing",
      writing: { cardId, key: "zzz" },
    });
    expect(await nextOf(b.socket, "touch-screen:writings")).toMatchObject({
      writings: [],
    });
  });

  it("盤面から決定の工程へ進んだ後でも、自分の書いている印は外せるが、新しい印は付けられない", async () => {
    const { roomId, owner, a, b } = await setup();
    const writing = { cardId, key: "h1" };
    send(a.socket, { type: "touch-screen:writing", writing });
    await nextOf(b.socket, "touch-screen:writings");
    await runInRoomDO(roomId, (room) =>
      room.setPhase({ kind: "step", phase: 3, step: 5 }, owner.sub),
    );
    send(a.socket, { type: "touch-screen:writing", writing: null });
    expect(await nextOf(b.socket, "touch-screen:writings")).toMatchObject({
      writings: [],
    });
    send(b.socket, { type: "touch-screen:writing", writing });
    expect(
      await nextOf(b.socket, "error", "touch-screen:writings"),
    ).toMatchObject({ code: "forbidden" });
  });

  it("先に書いている人がいる文には、後から書いている印を付けられない", async () => {
    const { a, b } = await setup();
    const writing = { cardId, key: "h1" };
    send(a.socket, { type: "touch-screen:writing", writing });
    await nextOf(b.socket, "touch-screen:writings");
    send(b.socket, { type: "touch-screen:writing", writing });
    edit(a.socket, { op: "set", key: "h1", text: "先に書いた人" });
    expect(
      await nextOf(a.socket, "error", "touch-screen:updated"),
    ).toMatchObject({ screen: { revision: 1 } });
  });

  it("当てられない操作は何も変えずに断り、同じ接続の次の操作は通る", async () => {
    const { roomId, a } = await setup();
    const operationId = edit(
      a.socket,
      { op: "set", key: "h1", text: "変えない" },
      { op: "remove", partId: "zzz" },
    );
    expect(
      await nextOf(a.socket, "error", "touch-screen:updated"),
    ).toMatchObject({ code: "content-conflict", operationId });
    expect(await stored(roomId)).toMatchObject({ revision: 0 });
    edit(a.socket, { op: "set", key: "s1.title", text: "選ぶ" });
    expect(
      await nextOf(a.socket, "error", "touch-screen:updated"),
    ).toMatchObject({ screen: { revision: 1, pages: [{ title: "選ぶ" }] } });
  });

  it.each([
    ["続きのルームでない自由な盤面", "free"],
    ["ステップで進めるルーム", "flow"],
  ] as const)("%s では、画面案を配らず、直せない", async (_name, room) => {
    const { roomId, a } = await setup(room);
    expect(a.snapshot.touchScreens).toBeUndefined();
    expect(a.snapshot.touchWritings).toBeUndefined();
    edit(a.socket, { op: "set", key: "h1", text: "変えない" });
    expect(
      await nextOf(a.socket, "error", "touch-screen:updated"),
    ).toMatchObject({ code: "forbidden" });
    expect(await stored(roomId)).toMatchObject({ revision: 0, pages });
  });

  it("閉じた続きのルームでは直せない", async () => {
    const { roomId, a } = await setup();
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "UPDATE room_creation_marker SET closed = 1 WHERE id = 1",
      );
    });
    edit(a.socket, { op: "set", key: "h1", text: "変えない" });
    expect(
      await nextOf(a.socket, "error", "touch-screen:updated"),
    ).toMatchObject({ code: "forbidden" });
    expect(await stored(roomId)).toMatchObject({ revision: 0, pages });
  });

  it("在籍しなくなった人は、つながったままの接続からも直せず、直した知らせも届かない", async () => {
    const { roomId, peer, a, b } = await setup();
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec("DELETE FROM members WHERE user_id = ?", peer.sub);
    });
    edit(b.socket, { op: "set", key: "h1", text: "外の人" });
    edit(a.socket, { op: "set", key: "h1", text: "中の人" });
    expect(
      await nextOf(a.socket, "error", "touch-screen:updated"),
    ).toMatchObject({ screen: { revision: 1 } });
    await expect(nextOf(b.socket, "touch-screen:updated")).rejects.toThrow();
    expect((await stored(roomId))?.pages[0]?.parts[0]).toMatchObject({
      text: "中の人",
    });
  });

  it("読めなくなった行は、ほかの画面案を巻き込まずに落とす", async () => {
    const { roomId, owner } = await setup();
    const broken = crypto.randomUUID();
    await runInRoomDO(roomId, (_room, state) => {
      createTouchScreen(state.storage.sql, broken, pages);
      state.storage.sql.exec(
        "UPDATE touch_screens SET pages_json = '[{' WHERE card_id = ?",
        broken,
      );
    });
    const again = await join(owner, roomId);
    expect(again.snapshot.touchScreens).toEqual([
      { cardId, revision: 0, pages },
    ]);
  });

  it("同じカードには 1 度だけ作り、上限を超えたら作らない", async () => {
    const { roomId } = await setup();
    await runInRoomDO(roomId, (_room, state) => {
      const { sql } = state.storage;
      expect(createTouchScreen(sql, cardId, pages)).toBeNull();
      // 空の画面と、盤面の id でないカードは保存しない（読めない行を作らない）。
      expect(createTouchScreen(sql, crypto.randomUUID(), [])).toBeNull();
      expect(createTouchScreen(sql, "card-1", pages)).toBeNull();
      for (let count = 1; count < TOUCH_SCREEN_CARDS_MAX; count += 1)
        expect(
          createTouchScreen(sql, crypto.randomUUID(), pages),
        ).not.toBeNull();
      expect(createTouchScreen(sql, crypto.randomUUID(), pages)).toBeNull();
    });
  });

  it("閉じたルームには、遅れて届いた返事から作らない", async () => {
    const { roomId } = await setup();
    await runInRoomDO(roomId, (_room, state) => {
      const { sql } = state.storage;
      sql.exec("UPDATE room_creation_marker SET closed = 1 WHERE id = 1");
      expect(createTouchScreen(sql, crypto.randomUUID(), pages)).toBeNull();
    });
  });
});
