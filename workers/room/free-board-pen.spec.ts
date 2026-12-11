// フリーボードのペン。描き終えた線はすぐ全員の板に出て、入り直しても残る。
// 線は誰でも消せる（消しゴム）。流れに沿って進めるときは描けない。
import { afterEach, describe, expect, it } from "vitest";
import {
  BOARD_STROKE_LIMIT,
  BOARD_STROKE_TOTAL_POINTS,
} from "../../contracts/board-stroke";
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

function stroke(overrides: Record<string, unknown> = {}) {
  return {
    id: crypto.randomUUID(),
    color: "blue",
    width: 4,
    points: [10, 10, 40, 60, 90, 80],
    ...overrides,
  };
}

describe("フリーボードのペン", () => {
  it("描き終えた線は描いた人つきで全員に届き、入り直しても残る", async () => {
    const { roomId, owner, peer, a, b } = await setup("free");
    // ペンの線は種類を付けずに届ける。前の版の画面は線の欄を厳しく検査するので、
    // 種類が付くと線も snapshot も読めなくなる。
    const sent = stroke();
    const line = { ...sent, kind: "pen" };
    send(b, { type: "stroke:add", stroke: line });
    for (const socket of [a, b])
      expect(await replyOf(socket, "stroke:added")).toEqual({
        type: "stroke:added",
        stroke: { ...sent, authorId: peer.sub },
      });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    const snapshot = await again.next();
    expect(snapshot).toMatchObject({
      type: "snapshot",
      strokes: [{ ...sent, authorId: peer.sub }],
    });
    expect(
      (snapshot as { strokes: Record<string, unknown>[] }).strokes[0],
    ).not.toHaveProperty("kind");
  });

  it("蛍光ペンの線は、種類と色を保ったまま全員に届き、入り直しても残る", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const line = stroke({ kind: "highlighter", color: "yellow", width: 8 });
    send(a, { type: "stroke:add", stroke: line });
    expect(await replyOf(b, "stroke:added")).toEqual({
      type: "stroke:added",
      stroke: { ...line, authorId: owner.sub },
    });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      strokes: [{ ...line, authorId: owner.sub }],
    });
  });

  it("ほかの人の線も消しゴムで消せ、全員の板から消える", async () => {
    const { a, b } = await setup("free");
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(b, "stroke:added");
    send(b, { type: "stroke:delete", strokeId: line.id });
    expect(await replyOf(a, "stroke:deleted")).toEqual({
      type: "stroke:deleted",
      strokeId: line.id,
    });
  });

  it("同じ id の線は二重に残さない", async () => {
    const { roomId, a } = await setup("free");
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(a, "stroke:added");
    send(a, { type: "stroke:add", stroke: line });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    const count = await runInRoomDO(roomId, (_room, state) =>
      Number(
        state.storage.sql.exec("SELECT COUNT(*) AS n FROM board_strokes").one()
          .n,
      ),
    );
    expect(count).toBe(1);
  });

  it(`線は板に ${BOARD_STROKE_LIMIT} 本まで`, async () => {
    const { roomId, owner, a } = await setup("free");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < BOARD_STROKE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO board_strokes(id,author_id,color,width,points_json,point_count,created_at) VALUES(?,?,'black',2,'[0,0,1,1]',2,?)",
          crypto.randomUUID(),
          owner.sub,
          i,
        );
    });
    send(a, { type: "stroke:add", stroke: stroke() });
    // 上限は本人が線を消せば直る失敗なので、画面に出し続けられるよう失敗の印を付ける。
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      kind: "failure",
    });
  });

  it("流れに沿って進めるときは描けない（行き違いなので失敗の印は付けない）", async () => {
    const { a } = await setup("flow");
    send(a, { type: "stroke:add", stroke: stroke() });
    const error = await replyOf(a, "error");
    expect(error).toMatchObject({ code: "forbidden" });
    expect(error).not.toHaveProperty("kind");
  });

  it(`板の線の点は合わせて ${BOARD_STROKE_TOTAL_POINTS} 点まで`, async () => {
    const { roomId, owner, a } = await setup("free");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "INSERT INTO board_strokes(id,author_id,color,width,points_json,point_count,created_at) VALUES(?,?,'black',2,'[0,0,1,1]',?,0)",
        crypto.randomUUID(),
        owner.sub,
        BOARD_STROKE_TOTAL_POINTS - 2,
      ),
    );
    send(a, { type: "stroke:add", stroke: stroke() });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      kind: "failure",
    });
  });

  it("外された人の接続からは描けず、ほかの人の線も届かない", async () => {
    const { roomId, peer, a, b } = await setup("free");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", peer.sub),
    );
    send(b, { type: "stroke:add", stroke: stroke() });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "stroke:add", stroke: stroke() });
    await replyOf(a, "stroke:added");
    await expect(replyOf(b, "stroke:added")).rejects.toThrow();
  });

  it("流れに沿って進めるときの入室には線を載せない", async () => {
    const { roomId, owner } = await setup("flow");
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    const snapshot = (await again.next()) as { strokes?: unknown };
    expect(snapshot.strokes).toBeUndefined();
  });

  it("消しゴムの 1 なぞりで消す線は 1 回で送り、全員の板から消え、入り直しても戻らない", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const lines = [stroke(), stroke(), stroke()];
    for (const line of lines) {
      send(a, { type: "stroke:add", stroke: line });
      await replyOf(b, "stroke:added");
    }
    // 消えていない線と、もう無い線が混ざっていても、あるものだけ消す。
    const gone = crypto.randomUUID();
    send(b, {
      type: "stroke:erase",
      strokeIds: [lines[0].id, gone, lines[2].id],
    });
    const deleted = [
      await replyOf(a, "stroke:deleted"),
      await replyOf(a, "stroke:deleted"),
    ].map((message) => (message as { strokeId: string }).strokeId);
    expect(deleted.sort()).toEqual([lines[0].id, lines[2].id].sort());
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      strokes: [{ id: lines[1].id }],
    });
  });

  it("消した線は取り消しで、描いた人と並びを保って全員の板に戻る", async () => {
    const { roomId, owner, peer, a, b } = await setup("free");
    const first = stroke();
    const second = stroke({ color: "red" });
    send(a, { type: "stroke:add", stroke: first });
    await replyOf(b, "stroke:added");
    send(a, { type: "stroke:add", stroke: second });
    await replyOf(b, "stroke:added");
    send(b, { type: "stroke:erase", strokeIds: [first.id, second.id] });
    await replyOf(a, "stroke:deleted");
    await replyOf(a, "stroke:deleted");
    send(b, { type: "stroke:restore", strokeIds: [first.id, second.id] });
    const restored = [
      await replyOf(a, "stroke:added"),
      await replyOf(a, "stroke:added"),
    ];
    expect(restored).toEqual([
      { type: "stroke:added", stroke: { ...first, authorId: owner.sub } },
      { type: "stroke:added", stroke: { ...second, authorId: owner.sub } },
    ]);
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      strokes: [{ id: first.id }, { id: second.id }],
    });
  });

  it("消えていない線・知らない線を戻そうとしても、何もしない", async () => {
    const { a, b } = await setup("free");
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(a, "stroke:added");
    await replyOf(b, "stroke:added");
    send(b, {
      type: "stroke:restore",
      strokeIds: [line.id, crypto.randomUUID()],
    });
    await expect(replyOf(a, "stroke:added")).rejects.toThrow();
  });

  it("二人が同じ線を同時に消しても、消えるのは 1 回だけ", async () => {
    const { a, b } = await setup("free");
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(b, "stroke:added");
    send(a, { type: "stroke:erase", strokeIds: [line.id] });
    send(b, { type: "stroke:erase", strokeIds: [line.id] });
    await replyOf(a, "stroke:deleted");
    await expect(replyOf(a, "stroke:deleted")).rejects.toThrow();
  });

  it("流れに沿って進めるときは、消すのも戻すのも受けない", async () => {
    const { a } = await setup("flow");
    for (const type of ["stroke:erase", "stroke:restore"]) {
      send(a, { type, strokeIds: [crypto.randomUUID()] });
      expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    }
  });

  it("1 なぞりで 100 本を超える線を消しても、1 回の取り消しで全部戻る", async () => {
    const { roomId, owner, a } = await setup("free");
    const ids = Array.from({ length: 150 }, () => crypto.randomUUID());
    await runInRoomDO(roomId, (_room, state) => {
      ids.forEach((id, i) => {
        state.storage.sql.exec(
          "INSERT INTO board_strokes(id,author_id,color,width,points_json,point_count,created_at,deleted_at) VALUES(?,?,'black',2,'[0,0,1,1]',2,?,?)",
          id,
          owner.sub,
          i,
          Date.now(),
        );
      });
    });
    send(a, { type: "stroke:restore", strokeIds: ids });
    for (let i = 0; i < ids.length; i++) await replyOf(a, "stroke:added");
    const live = await runInRoomDO(roomId, (_room, state) =>
      Number(
        state.storage.sql
          .exec(
            "SELECT COUNT(*) AS n FROM board_strokes WHERE deleted_at IS NULL",
          )
          .one().n,
      ),
    );
    expect(live).toBe(ids.length);
  });

  it("外された人の接続からは、消すのも戻すのも受けず、ほかの人の板も変えない", async () => {
    const { roomId, peer, a, b } = await setup("free");
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(a, "stroke:added");
    await replyOf(b, "stroke:added");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", peer.sub),
    );
    for (const type of ["stroke:erase", "stroke:restore"]) {
      send(b, { type, strokeIds: [line.id] });
      expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    }
    await expect(replyOf(a, "stroke:deleted")).rejects.toThrow();
  });

  it("ペンを切ったフリーボードでは、消すのも戻すのも受けない", async () => {
    const { roomId, a } = await setup("free");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "INSERT INTO board_features(id, pen) VALUES(1, 0) ON CONFLICT(id) DO UPDATE SET pen = 0",
      ),
    );
    for (const type of ["stroke:erase", "stroke:restore"]) {
      send(a, { type, strokeIds: [crypto.randomUUID()] });
      expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    }
  });

  it("消した線の控えの点は、板の点の上限までで、古い控えから片づける", async () => {
    const { roomId, owner, a } = await setup("free");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < 3; i++)
        state.storage.sql.exec(
          "INSERT INTO board_strokes(id,author_id,color,width,points_json,point_count,created_at,deleted_at) VALUES(?,?,'black',2,'[0,0,1,1]',?,?,?)",
          crypto.randomUUID(),
          owner.sub,
          BOARD_STROKE_TOTAL_POINTS / 2,
          i,
          Date.now() - 1000 + i,
        );
    });
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(a, "stroke:added");
    send(a, { type: "stroke:erase", strokeIds: [line.id] });
    await replyOf(a, "stroke:deleted");
    const points = await runInRoomDO(roomId, (_room, state) =>
      Number(
        state.storage.sql
          .exec(
            "SELECT COALESCE(SUM(point_count), 0) AS n FROM board_strokes WHERE deleted_at IS NOT NULL",
          )
          .one().n,
      ),
    );
    expect(points).toBeLessThanOrEqual(BOARD_STROKE_TOTAL_POINTS);
  });

  it("消した線を戻すと板の上限を超えるときは、戻さずに知らせる", async () => {
    const { roomId, owner, a } = await setup("free");
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(a, "stroke:added");
    send(a, { type: "stroke:erase", strokeIds: [line.id] });
    await replyOf(a, "stroke:deleted");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < BOARD_STROKE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO board_strokes(id,author_id,color,width,points_json,point_count,created_at) VALUES(?,?,'black',2,'[0,0,1,1]',2,?)",
          crypto.randomUUID(),
          owner.sub,
          i,
        );
    });
    send(a, { type: "stroke:restore", strokeIds: [line.id] });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      kind: "failure",
    });
  });

  it("消した線の控えは上限までで、古いものから片づける", async () => {
    const { roomId, owner, a } = await setup("free");
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < BOARD_STROKE_LIMIT * 2; i++)
        state.storage.sql.exec(
          "INSERT INTO board_strokes(id,author_id,color,width,points_json,point_count,created_at,deleted_at) VALUES(?,?,'black',2,'[0,0,1,1]',2,?,?)",
          crypto.randomUUID(),
          owner.sub,
          i,
          Date.now() - 1000 + i,
        );
    });
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(a, "stroke:added");
    send(a, { type: "stroke:erase", strokeIds: [line.id] });
    await replyOf(a, "stroke:deleted");
    const count = await runInRoomDO(roomId, (_room, state) =>
      Number(
        state.storage.sql.exec("SELECT COUNT(*) AS n FROM board_strokes").one()
          .n,
      ),
    );
    expect(count).toBeLessThanOrEqual(BOARD_STROKE_LIMIT * 2);
  });

  it("同じ線を続けて消しても（取り消しの連打・二人が同時に消す）、2 回目は何もしない", async () => {
    const { a, b } = await setup("free");
    const line = stroke();
    send(a, { type: "stroke:add", stroke: line });
    await replyOf(b, "stroke:added");
    send(a, { type: "stroke:delete", strokeId: line.id });
    send(b, { type: "stroke:delete", strokeId: line.id });
    await replyOf(a, "stroke:deleted");
    await expect(replyOf(b, "error")).rejects.toThrow();
  });
});
