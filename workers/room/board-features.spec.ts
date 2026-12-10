// フリーボードで使う機能のオン・オフ。開始待ちでもその場でも、中の参加者なら誰でも切り替えられ、
// 切った機能はサーバーでも受けない。
import { afterEach, describe, expect, it } from "vitest";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { captureSharedOutcome } from "./shared-outcomes";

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

async function setup() {
  const owner = guest("はな");
  const peer = guest("たろう");
  const { roomId, inviteCode } = await createRoomAs(owner);
  await joinRoomAs(peer, inviteCode);
  const a = await connectRoomAs(owner, roomId);
  const b = await connectRoomAs(peer, roomId);
  sockets.push(a, b);
  const snapshot = await a.next();
  await b.next();
  return { roomId, owner, peer, a, b, snapshot };
}

function setFeatures(socket: RoomSocket, features: Record<string, boolean>) {
  const operationId = crypto.randomUUID();
  send(socket, { type: "room:board-features", features, operationId });
  return operationId;
}

async function startFree(a: RoomSocket, b: RoomSocket) {
  send(a, {
    type: "room:board-mode",
    boardMode: "free",
    operationId: crypto.randomUUID(),
  });
  await replyOf(b, "room:board-mode-changed");
  send(a, { type: "start_phase" });
  await replyOf(a, "phase:updated");
  await replyOf(b, "phase:updated");
}

describe("フリーボードの機能のオン・オフ", () => {
  it("作ったばかりのルームはペンを使え、誰でも切り替えられ、入り直しても残る", async () => {
    const { roomId, owner, a, b, snapshot } = await setup();
    expect(snapshot).toMatchObject({ boardFeatures: { pen: true } });
    const operationId = setFeatures(b, { pen: false });
    for (const socket of [a, b])
      expect(await replyOf(socket, "room:board-features-changed")).toEqual({
        type: "room:board-features-changed",
        features: { pen: false },
        operationId,
      });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({ boardFeatures: { pen: false } });
  });

  it("書いた付箋を手元に置く動きは既定で使い、切ると入り直しても切れたまま。ペンだけを送る古い画面が変えても残る", async () => {
    const { roomId, owner, a, b, snapshot } = await setup();
    // 使っている間は送らない（ペンしか知らない古い画面が、知らない名前で止まらないように）。
    expect(snapshot).toMatchObject({ boardFeatures: { pen: true } });
    expect(
      (snapshot as { boardFeatures: Record<string, boolean> }).boardFeatures,
    ).not.toHaveProperty("hold");
    setFeatures(b, { pen: true, hold: false });
    for (const socket of [a, b])
      expect(
        await replyOf(socket, "room:board-features-changed"),
      ).toMatchObject({ features: { pen: true, hold: false } });
    setFeatures(a, { pen: false });
    expect(await replyOf(b, "room:board-features-changed")).toMatchObject({
      features: { pen: false, hold: false },
    });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      boardFeatures: { pen: false, hold: false },
    });
    setFeatures(a, { pen: false, hold: true });
    expect(
      (
        (await replyOf(b, "room:board-features-changed")) as {
          features: Record<string, boolean>;
        }
      ).features,
    ).toEqual({ pen: false });
  });

  it("枝は既定で使い、切ると入り直しても切れたまま。枝を知らない古い画面が変えても残る", async () => {
    const { roomId, owner, a, b, snapshot } = await setup();
    expect(
      (snapshot as { boardFeatures: Record<string, boolean> }).boardFeatures,
    ).not.toHaveProperty("branch");
    setFeatures(b, { pen: true, branch: false });
    for (const socket of [a, b])
      expect(
        await replyOf(socket, "room:board-features-changed"),
      ).toMatchObject({ features: { pen: true, branch: false } });
    setFeatures(a, { pen: false });
    expect(await replyOf(b, "room:board-features-changed")).toMatchObject({
      features: { pen: false, branch: false },
    });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      boardFeatures: { pen: false, branch: false },
    });
  });

  it("枝の形で自動に並べるのは既定で使わず、入れると入り直しても残る。知らない古い画面が変えても残る", async () => {
    const { roomId, owner, a, b, snapshot } = await setup();
    expect(
      (snapshot as { boardFeatures: Record<string, boolean> }).boardFeatures,
    ).not.toHaveProperty("autoLayout");
    setFeatures(b, { pen: true, autoLayout: true });
    for (const socket of [a, b])
      expect(
        await replyOf(socket, "room:board-features-changed"),
      ).toMatchObject({ features: { pen: true, autoLayout: true } });
    setFeatures(a, { pen: false });
    expect(await replyOf(b, "room:board-features-changed")).toMatchObject({
      features: { pen: false, autoLayout: true },
    });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      boardFeatures: { pen: false, autoLayout: true },
    });
    setFeatures(a, { pen: false, autoLayout: false });
    expect(
      (
        (await replyOf(b, "room:board-features-changed")) as {
          features: Record<string, boolean>;
        }
      ).features,
    ).not.toHaveProperty("autoLayout");
  });

  it("流れに沿って進めている間は、自動に並べるのも変えられない", async () => {
    const { a, b } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    await replyOf(b, "phase:updated");
    setFeatures(a, { pen: true, autoLayout: true });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });

  it("始まった後のフリーボードでもその場で切り替えられ、切ったペンでは描けない", async () => {
    const { a, b } = await setup();
    await startFree(a, b);
    setFeatures(a, { pen: false });
    await replyOf(b, "room:board-features-changed");
    send(b, {
      type: "stroke:add",
      stroke: {
        id: crypto.randomUUID(),
        color: "black",
        width: 4,
        points: [0, 0, 10, 10],
      },
    });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    setFeatures(b, { pen: true });
    await replyOf(a, "room:board-features-changed");
    send(b, {
      type: "stroke:add",
      stroke: {
        id: crypto.randomUUID(),
        color: "black",
        width: 4,
        points: [0, 0, 10, 10],
      },
    });
    expect(await replyOf(a, "stroke:added")).toMatchObject({
      type: "stroke:added",
    });
  });

  it("ペンを切った板では、残っている線も消しゴムで消せない", async () => {
    const { a, b } = await setup();
    await startFree(a, b);
    const strokeId = crypto.randomUUID();
    send(a, {
      type: "stroke:add",
      stroke: {
        id: strokeId,
        color: "black",
        width: 4,
        points: [0, 0, 10, 10],
      },
    });
    await replyOf(b, "stroke:added");
    setFeatures(a, { pen: false });
    await replyOf(b, "room:board-features-changed");
    send(b, { type: "stroke:delete", strokeId });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    await expect(replyOf(a, "stroke:deleted")).rejects.toThrow();
  });

  it("グループ分けは既定で使い、切ってもグループは消えず、切っている間はグループを変えられない。入れ直すと同じ形で戻る", async () => {
    const { roomId, owner, a, b } = await setup();
    await startFree(a, b);
    const ids: string[] = [];
    for (const content of ["一", "二"]) {
      send(a, {
        type: "note:create",
        content,
        operationId: crypto.randomUUID(),
      });
      const inserted = (await replyOf(b, "note:inserted")) as {
        note: { id: string };
      };
      ids.push(inserted.note.id);
    }
    const now = new Date().toISOString();
    const groupId = crypto.randomUUID();
    const group = {
      id: groupId,
      name: "まとめ",
      noteIds: ids,
      createdAt: now,
      updatedAt: now,
    };
    send(a, { type: "group:create", group });
    await replyOf(b, "group:updated");

    setFeatures(b, { pen: true, grouping: false });
    expect(await replyOf(a, "room:board-features-changed")).toMatchObject({
      features: { pen: true, grouping: false },
    });
    await replyOf(b, "room:board-features-changed");
    send(a, { type: "group:update-name", groupId, name: "変える" });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "group:delete", groupId });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, {
      type: "group:create",
      group: { ...group, id: crypto.randomUUID() },
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    // ペンだけを送る古い画面が変えても、切ったまま残る。
    setFeatures(a, { pen: false });
    expect(await replyOf(b, "room:board-features-changed")).toMatchObject({
      features: { pen: false, grouping: false },
    });
    await replyOf(a, "room:board-features-changed");
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      boardFeatures: { grouping: false },
      groups: [{ id: groupId, name: "まとめ", noteIds: ids }],
    });
    // 切っている間に残す成果にも、板で見えていない枠を載せない。
    const outcome = await runInRoomDO(roomId, (_room, state) =>
      captureSharedOutcome(state.storage.sql, 0),
    );
    expect(outcome.groups).toEqual([]);

    setFeatures(b, { pen: true, grouping: true });
    const back = (await replyOf(a, "room:board-features-changed")) as {
      features: Record<string, unknown>;
    };
    expect(back.features).not.toHaveProperty("grouping");
    send(a, { type: "group:update-name", groupId, name: "戻った" });
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: { id: groupId, name: "戻った", noteIds: ids },
    });
  });

  it("流れに沿って進めている間や、在籍していない接続からは変えられない", async () => {
    const { roomId, owner, a } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    const started = setFeatures(a, { pen: false });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: started,
    });
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", owner.sub),
    );
    const outsider = setFeatures(a, { pen: true });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: outsider,
    });
  });
});
