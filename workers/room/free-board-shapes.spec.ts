// フリーボードの図形・線・矢印・文字（ADR 0060）。置いた物はすぐ全員の板に出て、入り直しても残る。
// 誰でも動かし・直し・消せ、消した物は取り消しで戻る。流れに沿って進めるときは置けない。
import { afterEach, describe, expect, it } from "vitest";
import {
  BOARD_SHAPE_LIMIT,
  BOARD_SHAPE_Z_LIMIT,
} from "../../contracts/board-shape";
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
async function replyOf(socket: RoomSocket, type: string, waitMs = 2000) {
  for (let i = 0; i < 30; i++) {
    const message = await Promise.race([
      socket.next(),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`${type} が届きませんでした。`)),
          waitMs,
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

function rect(overrides: Record<string, unknown> = {}) {
  return {
    id: crypto.randomUUID(),
    kind: "rect",
    color: "blue",
    opacity: 100,
    x: 10,
    y: 20,
    width: 200,
    height: 120,
    fill: "none",
    ...overrides,
  };
}
function text(overrides: Record<string, unknown> = {}) {
  return {
    id: crypto.randomUUID(),
    kind: "text",
    color: "black",
    opacity: 100,
    x: 0,
    y: 0,
    text: "ログイン画面",
    size: "m",
    ...overrides,
  };
}

async function liveCount(roomId: string): Promise<number> {
  return runInRoomDO(roomId, (_room, state) =>
    Number(
      state.storage.sql
        .exec("SELECT COUNT(*) AS n FROM board_shapes WHERE deleted_at IS NULL")
        .one().n,
    ),
  );
}

describe("フリーボードの図形と文字", () => {
  it("置いた物は置いた人といちばん前の順つきで全員に届き、入り直しても残る", async () => {
    const { roomId, owner, peer, a, b } = await setup("free");
    const first = rect();
    send(b, { type: "shape:add", shape: first });
    for (const socket of [a, b])
      expect(await replyOf(socket, "shape:added")).toEqual({
        type: "shape:added",
        shape: { ...first, authorId: peer.sub, z: 1 },
      });
    const second = text();
    send(a, { type: "shape:add", shape: second });
    expect(await replyOf(b, "shape:added")).toEqual({
      type: "shape:added",
      shape: { ...second, authorId: owner.sub, z: 2 },
    });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      shapes: [
        { ...first, authorId: peer.sub, z: 1 },
        { ...second, authorId: owner.sub, z: 2 },
      ],
    });
  });

  it("ほかの人が置いた物も動かし・色や順を変えられ、全員の板に同じ形で届く", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const shape = rect();
    send(a, { type: "shape:add", shape });
    await replyOf(b, "shape:added");
    const moved = { ...shape, x: 300, color: "red", opacity: 50, z: -4 };
    send(b, { type: "shape:update", shapes: [moved] });
    for (const socket of [a, b])
      expect(await replyOf(socket, "shape:updated")).toEqual({
        type: "shape:updated",
        shapes: [{ ...moved, authorId: owner.sub }],
      });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      shapes: [{ ...moved, authorId: owner.sub }],
    });
  });

  it("重なり順は今ある物の前後の近くまでにとどめ、極端な順で後から置く物を隠させない", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const shape = rect();
    send(a, { type: "shape:add", shape });
    await replyOf(b, "shape:added");
    send(b, { type: "shape:update", shapes: [{ ...shape, z: 1_000_000_000 }] });
    const updated = await replyOf(a, "shape:updated");
    expect(updated).toEqual({
      type: "shape:updated",
      shapes: [{ ...shape, authorId: owner.sub, z: 1 + BOARD_SHAPE_LIMIT }],
    });
    const next = text();
    send(b, { type: "shape:add", shape: next });
    await replyOf(a, "shape:added");
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    const snapshot = await again.next();
    expect(
      (snapshot as { shapes: { id: string }[] }).shapes.map((item) => item.id),
    ).toEqual([shape.id, next.id]);
  });

  it("前の順が上限に届いていたら、並びを保って順を詰め直してから置く", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const back = rect();
    send(a, { type: "shape:add", shape: back });
    await replyOf(b, "shape:added");
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "UPDATE board_shapes SET z = ? WHERE id = ?",
        BOARD_SHAPE_Z_LIMIT,
        back.id,
      );
    });
    const front = text();
    send(b, { type: "shape:add", shape: front });
    expect(await replyOf(a, "shape:updated")).toEqual({
      type: "shape:updated",
      shapes: [{ ...back, authorId: owner.sub, z: 1 }],
    });
    expect(await replyOf(a, "shape:added")).toMatchObject({
      shape: { id: front.id, z: 2 },
    });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      shapes: [
        { id: back.id, z: 1 },
        { id: front.id, z: 2 },
      ],
    });
  });

  it("文字を書き換えられ、種類を変える書き換えは受けない", async () => {
    const { a, b } = await setup("free");
    const label = text();
    send(a, { type: "shape:add", shape: label });
    await replyOf(a, "shape:added");
    send(a, {
      type: "shape:update",
      shapes: [{ ...label, text: "設定画面", size: "l", z: 1 }],
    });
    expect(await replyOf(b, "shape:updated")).toMatchObject({
      shapes: [{ id: label.id, text: "設定画面", size: "l" }],
    });
    send(a, {
      type: "shape:update",
      shapes: [{ ...rect({ id: label.id }), z: 1 }],
    });
    await expect(replyOf(b, "shape:updated", 300)).rejects.toThrow();
  });

  it("ほかの人が消した物を動かしても落ちず、何も届かない", async () => {
    const { a, b } = await setup("free");
    const shape = rect();
    send(a, { type: "shape:add", shape });
    await replyOf(b, "shape:added");
    send(a, { type: "shape:delete", shapeIds: [shape.id] });
    await replyOf(b, "shape:deleted");
    send(b, { type: "shape:update", shapes: [{ ...shape, x: 99, z: 1 }] });
    await expect(replyOf(a, "shape:updated", 300)).rejects.toThrow();
    // 消えた物を混ぜた書き換えでも、残っている物は書き換わる。
    const other = rect();
    send(a, { type: "shape:add", shape: other });
    await replyOf(b, "shape:added");
    send(b, {
      type: "shape:update",
      shapes: [
        { ...shape, x: 5, z: 1 },
        { ...other, x: 7, z: 3 },
      ],
    });
    expect(await replyOf(a, "shape:updated")).toMatchObject({
      shapes: [{ id: other.id, x: 7 }],
    });
  });

  it("消した物は全員の板から消え、取り消しで置いた人と順を保って戻る", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const shape = rect();
    send(a, { type: "shape:add", shape });
    await replyOf(b, "shape:added");
    send(b, { type: "shape:delete", shapeIds: [shape.id] });
    for (const socket of [a, b])
      expect(await replyOf(socket, "shape:deleted")).toEqual({
        type: "shape:deleted",
        shapeIds: [shape.id],
      });
    expect(await liveCount(roomId)).toBe(0);
    send(b, { type: "shape:restore", shapeIds: [shape.id] });
    expect(await replyOf(a, "shape:added")).toEqual({
      type: "shape:added",
      shape: { ...shape, authorId: owner.sub, z: 1 },
    });
  });

  it("二人が同じ物を同時に消しても、消えるのは 1 回だけ", async () => {
    const { a, b } = await setup("free");
    const shape = rect();
    send(a, { type: "shape:add", shape });
    await replyOf(b, "shape:added");
    send(a, { type: "shape:delete", shapeIds: [shape.id] });
    send(b, { type: "shape:delete", shapeIds: [shape.id] });
    await replyOf(a, "shape:deleted");
    await expect(replyOf(a, "shape:deleted", 300)).rejects.toThrow();
  });

  it("同じ id の物は二重に置かない", async () => {
    const { roomId, a } = await setup("free");
    const shape = rect();
    send(a, { type: "shape:add", shape });
    await replyOf(a, "shape:added");
    send(a, { type: "shape:add", shape });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect(await liveCount(roomId)).toBe(1);
  });

  it(`物は板に ${BOARD_SHAPE_LIMIT} 個まで`, async () => {
    const { roomId, owner, a } = await setup("free");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < BOARD_SHAPE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO board_shapes(id, author_id, kind, shape_json, z, created_at) VALUES(?, ?, 'rect', ?, ?, ?)",
          crypto.randomUUID(),
          owner.sub,
          JSON.stringify(rect()),
          i,
          i,
        );
    });
    send(a, { type: "shape:add", shape: rect() });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect(await liveCount(roomId)).toBe(BOARD_SHAPE_LIMIT);
  });

  it("流れに沿って進めるときは置けず、入室にも物を載せない", async () => {
    const { roomId, owner, a } = await setup("flow");
    send(a, { type: "shape:add", shape: rect() });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect(await liveCount(roomId)).toBe(0);
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).not.toHaveProperty("shapes");
  });

  it("外された人の接続からは置く・直す・消す・戻すを受けず、ほかの人の板も変えない", async () => {
    const { roomId, peer, a, b } = await setup("free");
    const shape = rect();
    send(a, { type: "shape:add", shape });
    await replyOf(a, "shape:added");
    await replyOf(b, "shape:added");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", peer.sub),
    );
    for (const message of [
      { type: "shape:add", shape: rect() },
      { type: "shape:update", shapes: [{ ...shape, x: 1, z: 1 }] },
      { type: "shape:delete", shapeIds: [shape.id] },
      { type: "shape:restore", shapeIds: [shape.id] },
    ]) {
      send(b, message);
      expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    }
    await expect(replyOf(a, "shape:deleted", 300)).rejects.toThrow();
    expect(await liveCount(roomId)).toBe(1);
  });

  it("ペンを切ったフリーボードでは、置く・直す・消す・戻すを受けない", async () => {
    const { roomId, a } = await setup("free");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "INSERT INTO board_features(id, pen) VALUES(1, 0) ON CONFLICT(id) DO UPDATE SET pen = 0",
      ),
    );
    const shape = rect();
    for (const message of [
      { type: "shape:add", shape },
      { type: "shape:update", shapes: [{ ...shape, z: 1 }] },
      { type: "shape:delete", shapeIds: [shape.id] },
      { type: "shape:restore", shapeIds: [shape.id] },
    ]) {
      send(a, message);
      expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    }
  });

  it("消した物を戻すと板の上限を超えるときは、戻さずに知らせる", async () => {
    const { roomId, owner, a } = await setup("free");
    const shape = rect();
    send(a, { type: "shape:add", shape });
    await replyOf(a, "shape:added");
    send(a, { type: "shape:delete", shapeIds: [shape.id] });
    await replyOf(a, "shape:deleted");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < BOARD_SHAPE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO board_shapes(id, author_id, kind, shape_json, z, created_at) VALUES(?, ?, 'rect', ?, ?, ?)",
          crypto.randomUUID(),
          owner.sub,
          JSON.stringify(rect()),
          i,
          i,
        );
    });
    send(a, { type: "shape:restore", shapeIds: [shape.id] });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect(await liveCount(roomId)).toBe(BOARD_SHAPE_LIMIT);
  });

  it("消した物の控えは上限までで、古いものから片づける", async () => {
    const { roomId, owner, a } = await setup("free");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < BOARD_SHAPE_LIMIT * 2; i++)
        state.storage.sql.exec(
          "INSERT INTO board_shapes(id, author_id, kind, shape_json, z, created_at, deleted_at) VALUES(?, ?, 'rect', ?, ?, ?, ?)",
          crypto.randomUUID(),
          owner.sub,
          JSON.stringify(rect()),
          i,
          i,
          Date.now() - 1000 + i,
        );
    });
    send(a, { type: "shape:add", shape: rect() });
    await replyOf(a, "shape:added");
    const stored = await runInRoomDO(roomId, (_room, state) =>
      Number(
        state.storage.sql.exec("SELECT COUNT(*) AS n FROM board_shapes").one()
          .n,
      ),
    );
    expect(stored).toBeLessThanOrEqual(BOARD_SHAPE_LIMIT * 2);
  });
});
