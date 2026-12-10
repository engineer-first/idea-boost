// フリーボードの発表（ADR 0048）。右上の欄から始め、順番はくじ。聞く人は発表者の視点をフォローし、
// 終えるのは発表者本人、ほかの人は次へ送れる。抜けた・入った人がいても止まらず、いつでもやめられる。
import { afterEach, describe, expect, it } from "vitest";
import {
  FREE_PRESENTATION_ORDER_MAX,
  type FreePresentationState,
} from "../../contracts/free-presentation";
import type { ServerMessage } from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";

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

// 待ちを打ち切った next() は、次のメッセージを受け取ってしまう。打ち切った待ちを取っておき、次に読むときに使う。
const pending = new WeakMap<RoomSocket, Promise<ServerMessage>>();
function nextOf(socket: RoomSocket): Promise<ServerMessage> {
  const waiting = pending.get(socket);
  if (waiting) {
    pending.delete(socket);
    return waiting;
  }
  return socket.next();
}

async function replyOf<T extends ServerMessage["type"]>(
  socket: RoomSocket,
  type: T,
): Promise<Extract<ServerMessage, { type: T }>> {
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    const message = await Promise.race([
      nextOf(socket),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`seen: ${seen.join(" | ")}`)), 2000),
      ),
    ]);
    seen.push(JSON.stringify(message).slice(0, 160));
    if (message.type === type)
      return message as Extract<ServerMessage, { type: T }>;
  }
  throw new Error(`${type} が届きませんでした。`);
}

// 届いていないことを確かめる。決めた時間の間に type が来たら失敗にする。
async function nothingOf(socket: RoomSocket, type: string, ms = 300) {
  const deadline = Date.now() + ms;
  for (;;) {
    const left = deadline - Date.now();
    if (left <= 0) return;
    const next = nextOf(socket);
    const message = await Promise.race([
      next,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), left)),
    ]);
    if (message === null) {
      pending.set(socket, next);
      return;
    }
    expect(message.type).not.toBe(type);
  }
}

async function setup(boardMode: "free" | "flow" = "free", count = 3) {
  const users = Array.from({ length: count }, (_, i) => guest(`人${i + 1}`));
  const { roomId, inviteCode } = await createRoomAs(users[0]);
  for (const user of users.slice(1)) await joinRoomAs(user, inviteCode);
  const byUser = new Map<string, RoomSocket>();
  for (const user of users) {
    const socket = await connectRoomAs(user, roomId);
    sockets.push(socket);
    await socket.next();
    byUser.set(user.sub, socket);
  }
  const all = [...byUser.values()];
  const first = all[0];
  if (boardMode === "free") {
    send(first, {
      type: "room:board-mode",
      boardMode: "free",
      operationId: crypto.randomUUID(),
    });
    for (const socket of all) await replyOf(socket, "room:board-mode-changed");
  }
  send(first, { type: "start_phase" });
  for (const socket of all) await replyOf(socket, "phase:updated");
  return { roomId, inviteCode, users, byUser, all };
}

async function start(room: Awaited<ReturnType<typeof setup>>) {
  send(room.all[0], { type: "free-presentation:start" });
  const updates = await Promise.all(
    room.all.map((socket) => replyOf(socket, "free-presentation:updated")),
  );
  const presentation = updates[0].presentation;
  if (!presentation) throw new Error("発表が始まりませんでした。");
  return presentation;
}

function socketOf(
  room: Awaited<ReturnType<typeof setup>>,
  presentation: FreePresentationState,
  index: number,
) {
  const socket = room.byUser.get(presentation.order[index].userId);
  if (!socket) throw new Error("順番の人の接続がありません。");
  return socket;
}

describe("発表を始める", () => {
  it("全員がくじの順番に入り、最初の人の番になる。全員に同じ形で届き、入り直しても残る", async () => {
    const room = await setup();
    send(room.all[1], { type: "free-presentation:start" });
    const updates = await Promise.all(
      room.all.map((socket) => replyOf(socket, "free-presentation:updated")),
    );
    const presentation = updates[0].presentation;
    expect(presentation).toMatchObject({
      status: "active",
      currentIndex: 0,
      results: [],
    });
    expect(updates.map((u) => u.presentation)).toEqual(
      Array(room.all.length).fill(presentation),
    );
    expect(presentation?.order.map((entry) => entry.userId).sort()).toEqual(
      room.users.map((user) => user.sub).sort(),
    );
    const again = await connectRoomAs(room.users[2], room.roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      freePresentation: presentation,
    });
  });

  it("発表中にもう一度始めても、今の発表はそのまま", async () => {
    const room = await setup();
    const presentation = await start(room);
    send(room.all[2], { type: "free-presentation:start" });
    await nothingOf(room.all[0], "free-presentation:updated");
    const stored = await runInRoomDO(room.roomId, (_r, state) =>
      String(
        state.storage.sql
          .exec("SELECT state_json FROM free_presentation WHERE id=1")
          .one().state_json,
      ),
    );
    expect(JSON.parse(stored)).toEqual(presentation);
  });

  it("流れに沿って進めるルームのステップや、抜けた人からは始められない", async () => {
    const flow = await setup("flow", 2);
    send(flow.all[0], { type: "free-presentation:start" });
    expect(await replyOf(flow.all[0], "error")).toMatchObject({
      code: "forbidden",
    });

    const free = await setup("free", 2);
    await runInRoomDO(free.roomId, (_r, state) =>
      state.storage.sql.exec(
        "DELETE FROM members WHERE user_id=?",
        free.users[0].sub,
      ),
    );
    send(free.all[0], { type: "free-presentation:start" });
    expect(await replyOf(free.all[0], "error")).toMatchObject({
      code: "forbidden",
    });
  });

  it("フリーボードの間だけスナップショットに載り、発表していなければ null", async () => {
    const room = await setup("free", 2);
    const again = await connectRoomAs(room.users[0], room.roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      freePresentation: null,
    });
    const flow = await setup("flow", 2);
    const inFlow = await connectRoomAs(flow.users[0], flow.roomId);
    sockets.push(inFlow);
    const snapshot = await inFlow.next();
    expect(snapshot.type).toBe("snapshot");
    expect(snapshot).not.toHaveProperty("freePresentation");
  });
});

describe("番を送る", () => {
  it("発表者本人が終えると次の人へ。最後の人が終えると全員の番が終わる", async () => {
    const room = await setup("free", 2);
    let presentation = await start(room);
    send(socketOf(room, presentation, 0), {
      type: "free-presentation:advance",
      revision: presentation.revision,
      outcome: "done",
    });
    presentation = (await replyOf(room.all[0], "free-presentation:updated"))
      .presentation as FreePresentationState;
    expect(presentation).toMatchObject({
      status: "active",
      currentIndex: 1,
      results: ["done"],
    });
    send(socketOf(room, presentation, 1), {
      type: "free-presentation:advance",
      revision: presentation.revision,
      outcome: "done",
    });
    expect(
      (await replyOf(room.all[0], "free-presentation:updated")).presentation,
    ).toMatchObject({
      status: "finished",
      currentIndex: null,
      results: ["done", "done"],
    });
  });

  it("ほかの人は「終える」を押せず、次へ送ると送られた番として残る", async () => {
    const room = await setup();
    const presentation = await start(room);
    const other = socketOf(room, presentation, 1);
    send(other, {
      type: "free-presentation:advance",
      revision: presentation.revision,
      outcome: "done",
    });
    expect(await replyOf(other, "error")).toMatchObject({ code: "forbidden" });
    send(other, {
      type: "free-presentation:advance",
      revision: presentation.revision,
      outcome: "passed",
    });
    expect(
      (await replyOf(room.all[0], "free-presentation:updated")).presentation,
    ).toMatchObject({ currentIndex: 1, results: ["passed"] });
  });

  it("古い版からの操作は動かさず、今の状態を送り返す", async () => {
    const room = await setup();
    const presentation = await start(room);
    const presenter = socketOf(room, presentation, 0);
    send(presenter, {
      type: "free-presentation:advance",
      revision: crypto.randomUUID(),
      outcome: "done",
    });
    expect(
      (await replyOf(presenter, "free-presentation:updated")).presentation,
    ).toEqual(presentation);
    await nothingOf(
      socketOf(room, presentation, 1),
      "free-presentation:updated",
    );
  });

  it("タイマーを使っていたら、次の人の番で同じ長さで計り直す。使っていなければ触らない", async () => {
    const room = await setup("free", 3);
    let presentation = await start(room);
    send(socketOf(room, presentation, 0), {
      type: "free-presentation:advance",
      revision: presentation.revision,
      outcome: "done",
    });
    presentation = (await replyOf(room.all[0], "free-presentation:updated"))
      .presentation as FreePresentationState;
    await nothingOf(room.all[0], "timer:updated");

    send(room.all[0], { type: "timer:start", durationMs: 180_000 });
    await replyOf(room.all[0], "timer:updated");
    send(room.all[0], { type: "timer:pause" });
    await replyOf(room.all[0], "timer:updated");
    send(socketOf(room, presentation, 1), {
      type: "free-presentation:advance",
      revision: presentation.revision,
      outcome: "done",
    });
    const timer = await replyOf(room.all[0], "timer:updated");
    expect(timer.timer).toMatchObject({
      status: "running",
      durationMs: 180_000,
    });
    if (timer.timer.status !== "running") throw new Error("not running");
    expect(timer.timer.endsAt - timer.serverNow).toBeGreaterThan(179_000);
  });
});

describe("順番を並べ替える", () => {
  it("まだの人だけ並べ替えられ、全員に届く", async () => {
    const room = await setup("free", 4);
    const presentation = await start(room);
    const rest = presentation.order.slice(1).map((entry) => entry.userId);
    const reordered = [...rest].reverse();
    send(room.all[0], {
      type: "free-presentation:reorder",
      revision: presentation.revision,
      order: reordered,
    });
    const updated = (await replyOf(room.all[3], "free-presentation:updated"))
      .presentation as FreePresentationState;
    expect(updated.order.map((entry) => entry.userId)).toEqual([
      presentation.order[0].userId,
      ...reordered,
    ]);
    expect(updated.currentIndex).toBe(0);
  });

  it("今の発表者や終わった人を混ぜた並び、足りない・余分な並びは受けない", async () => {
    const room = await setup("free", 3);
    const presentation = await start(room);
    const ids = presentation.order.map((entry) => entry.userId);
    for (const order of [
      [ids[2], ids[0]],
      [ids[2]],
      [ids[2], ids[1], ids[1]],
      [ids[2], ids[1], crypto.randomUUID()],
    ]) {
      send(room.all[0], {
        type: "free-presentation:reorder",
        revision: presentation.revision,
        order,
      });
      expect(await replyOf(room.all[0], "error")).toMatchObject({
        code: "invalid-message",
      });
    }
  });
});

describe("やめる", () => {
  it("誰でもいつでもやめられ、全員から消える。始め直すと別の発表になる", async () => {
    const room = await setup();
    const presentation = await start(room);
    send(room.all[2], {
      type: "free-presentation:stop",
      presentationId: presentation.id,
    });
    for (const socket of room.all)
      expect(
        (await replyOf(socket, "free-presentation:updated")).presentation,
      ).toBeNull();
    const next = await start(room);
    expect(next.id).not.toBe(presentation.id);
  });

  it("前の発表の id では、始め直した発表を消さない", async () => {
    const room = await setup("free", 2);
    const first = await start(room);
    send(room.all[0], {
      type: "free-presentation:stop",
      presentationId: first.id,
    });
    await replyOf(room.all[1], "free-presentation:updated");
    await replyOf(room.all[0], "free-presentation:updated");
    await start(room);
    send(room.all[0], {
      type: "free-presentation:stop",
      presentationId: first.id,
    });
    await nothingOf(room.all[1], "free-presentation:updated");
  });
});

describe("入った人・抜けた人", () => {
  it("発表者が抜けると次へ送られ、まだの人が抜けても番が来たら飛ばす", async () => {
    const room = await setup("free", 3);
    const presentation = await start(room);
    const [first, second, third] = presentation.order.map(
      (entry) => entry.userId,
    );
    await runInRoomDO(room.roomId, async (instance) => {
      await instance.leave(third);
    });
    await runInRoomDO(room.roomId, async (instance) => {
      await instance.leave(first);
    });
    const watcher = room.byUser.get(second) as RoomSocket;
    let updated = (await replyOf(watcher, "free-presentation:updated"))
      .presentation as FreePresentationState;
    while (updated.currentIndex !== 1)
      updated = (await replyOf(watcher, "free-presentation:updated"))
        .presentation as FreePresentationState;
    expect(updated).toMatchObject({
      status: "active",
      currentIndex: 1,
      results: ["passed"],
    });
    send(watcher, {
      type: "free-presentation:advance",
      revision: updated.revision,
      outcome: "done",
    });
    expect(
      (await replyOf(watcher, "free-presentation:updated")).presentation,
    ).toMatchObject({
      status: "finished",
      results: ["passed", "done", "passed"],
    });
  });

  it("発表者が抜けて次の人へ渡ったときも、タイマーを同じ長さで計り直す", async () => {
    const room = await setup("free", 3);
    const presentation = await start(room);
    const [first, second] = presentation.order.map((entry) => entry.userId);
    const watcher = room.byUser.get(second) as RoomSocket;
    send(watcher, { type: "timer:start", durationMs: 180_000 });
    await replyOf(watcher, "timer:updated");
    await runInRoomDO(room.roomId, async (instance) => {
      await instance.leave(first);
    });
    const timer = await replyOf(watcher, "timer:updated");
    expect(timer.timer).toMatchObject({
      status: "running",
      durationMs: 180_000,
    });
  });

  it("抜けた人の名前は順番から消し、行と結果は残す", async () => {
    const room = await setup("free", 3);
    const presentation = await start(room);
    const [first, second, third] = presentation.order.map(
      (entry) => entry.userId,
    );
    await runInRoomDO(room.roomId, async (instance) => {
      await instance.leave(third);
    });
    const watcher = room.byUser.get(first) as RoomSocket;
    const updated = (await replyOf(watcher, "free-presentation:updated"))
      .presentation as FreePresentationState;
    expect(updated.order.map((entry) => entry.userId)).toEqual([
      first,
      second,
      third,
    ]);
    expect(updated.order[2].name).toBe("");
    expect(updated.currentIndex).toBe(0);
  });

  it("発表中に入った人は順番の最後に入る", async () => {
    const room = await setup("free", 2);
    await start(room);
    const late = guest("あとから");
    await joinRoomAs(late, room.inviteCode);
    const updated = (await replyOf(room.all[0], "free-presentation:updated"))
      .presentation as FreePresentationState;
    expect(updated.order.at(-1)).toEqual({
      userId: late.sub,
      name: "あとから",
    });
  });
});

describe("名前と後片付け", () => {
  it("退会した人の名前は順番から消え、全員に配り直す", async () => {
    const room = await setup("free", 3);
    const presentation = await start(room);
    const leaving = presentation.order[2].userId;
    await runInRoomDO(room.roomId, async (instance) => {
      await instance.forgetAccount(leaving);
    });
    const watcher = room.byUser.get(presentation.order[0].userId) as RoomSocket;
    let updated = (await replyOf(watcher, "free-presentation:updated"))
      .presentation as FreePresentationState;
    while (updated.order[2].name !== "")
      updated = (await replyOf(watcher, "free-presentation:updated"))
        .presentation as FreePresentationState;
    expect(updated.order[2]).toEqual({ userId: leaving, name: "" });
    expect(updated.order.slice(0, 2)).toEqual(presentation.order.slice(0, 2));
  });

  it("順番が上限まで埋まっていたら、入った人を足さない", async () => {
    const room = await setup("free", 2);
    const presentation = await start(room);
    const full: FreePresentationState = {
      ...presentation,
      order: [
        ...presentation.order,
        ...Array.from({ length: FREE_PRESENTATION_ORDER_MAX - 2 }, (_, i) => ({
          userId: crypto.randomUUID(),
          name: `前の人${i}`,
        })),
      ],
    };
    await runInRoomDO(room.roomId, (_room, state) => {
      state.storage.sql.exec(
        "UPDATE free_presentation SET state_json=? WHERE id=1",
        JSON.stringify(full),
      );
    });
    await joinRoomAs(guest("あとから"), room.inviteCode);
    await nothingOf(room.all[0], "free-presentation:updated");
    const again = await connectRoomAs(room.users[0], room.roomId);
    sockets.push(again);
    const snapshot = await again.next();
    expect(snapshot).toMatchObject({ type: "snapshot" });
    expect(
      (snapshot as { freePresentation: FreePresentationState }).freePresentation
        .order,
    ).toHaveLength(FREE_PRESENTATION_ORDER_MAX);
  });

  it("フリーボードから決定へ進むと、発表は消える", async () => {
    const room = await setup("free", 2);
    await start(room);
    send(room.all[0], {
      type: "note:create",
      content: "試験の案",
      operationId: crypto.randomUUID(),
    });
    await replyOf(room.all[1], "note:inserted");
    const revision = await runInRoomDO(room.roomId, (_room, state) =>
      Number(
        state.storage.sql
          .exec("SELECT phase_revision FROM room_state WHERE id=1")
          .one().phase_revision,
      ),
    );
    send(room.all[1], {
      type: "phase:next",
      expectedPhase: { kind: "free" },
      expectedRevision: revision,
    });
    await replyOf(room.all[0], "phase:updated");
    const rows = await runInRoomDO(room.roomId, (_room, state) =>
      state.storage.sql
        .exec("SELECT COUNT(*) AS n FROM free_presentation")
        .one(),
    );
    expect(Number(rows.n)).toBe(0);
  });
});

describe("発表者の視点", () => {
  it("フリーボードの発表中は、発表者の視点だけをほかの人へ中継する", async () => {
    const room = await setup("free", 2);
    const view = {
      coordinateSpace: "canvas",
      centerX: 10,
      centerY: 20,
      zoom: 1,
    };
    send(room.all[0], { type: "view:update", view });
    send(room.all[1], { type: "view:update", view });
    await nothingOf(room.all[0], "view:updated");

    const presentation = await start(room);
    const presenter = socketOf(room, presentation, 0);
    const listener = socketOf(room, presentation, 1);
    send(listener, { type: "view:update", view });
    await nothingOf(presenter, "view:updated");
    send(presenter, { type: "view:update", view });
    expect(await replyOf(listener, "view:updated")).toMatchObject({
      userId: presentation.order[0].userId,
      view,
    });
  });

  it("聞く人がフォローすると、発表者に見られていることが届く", async () => {
    const room = await setup("free", 2);
    const presentation = await start(room);
    send(socketOf(room, presentation, 1), {
      type: "presenter-follow:update",
      isFollowing: true,
    });
    expect(
      await replyOf(socketOf(room, presentation, 0), "presenter-follow:status"),
    ).toMatchObject({
      presenterUserId: presentation.order[0].userId,
      isFollowed: true,
    });
  });

  it("聞く人が別のタブで入り直しても、発表者が動かすのを待たずに今の視点が届く", async () => {
    const room = await setup("free", 2);
    const presentation = await start(room);
    const view = {
      coordinateSpace: "canvas",
      centerX: 30,
      centerY: 40,
      zoom: 2,
    };
    send(socketOf(room, presentation, 0), { type: "view:update", view });
    await replyOf(socketOf(room, presentation, 1), "view:updated");
    const listener = room.users.find(
      (user) => user.sub === presentation.order[1].userId,
    );
    if (!listener) throw new Error("聞く人がいません。");
    const again = await connectRoomAs(listener, room.roomId);
    sockets.push(again);
    expect(await replyOf(again, "view:updated")).toMatchObject({
      userId: presentation.order[0].userId,
      view,
    });
  });

  it("発表者が入り直しても、フォローされていることが届き直す", async () => {
    const room = await setup("free", 2);
    const presentation = await start(room);
    const presenterId = presentation.order[0].userId;
    send(socketOf(room, presentation, 1), {
      type: "presenter-follow:update",
      isFollowing: true,
    });
    await replyOf(socketOf(room, presentation, 0), "presenter-follow:status");
    const presenter = room.users.find((user) => user.sub === presenterId);
    if (!presenter) throw new Error("発表者がいません。");
    const again = await connectRoomAs(presenter, room.roomId);
    sockets.push(again);
    expect(await replyOf(again, "presenter-follow:status")).toMatchObject({
      presenterUserId: presenterId,
      isFollowed: true,
    });
  });
});
