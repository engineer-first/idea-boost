// 盤面の付箋の形（付箋型・ふきだし型）。開始待ちの間、中の参加者なら誰でも選べる。
import { afterEach, describe, expect, it } from "vitest";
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

function setStyle(socket: RoomSocket, noteStyle: string) {
  const operationId = crypto.randomUUID();
  send(socket, { type: "room:note-style", noteStyle, operationId });
  return operationId;
}

describe("盤面の付箋の形", () => {
  it("作ったばかりのルームは付箋型。開始待ちで誰でもふきだし型に変えられ、入り直しても残る", async () => {
    const { roomId, owner, a, b, snapshot } = await setup();
    expect(snapshot).toMatchObject({ noteStyle: "sticky" });
    const operationId = setStyle(b, "bubble");
    for (const socket of [a, b])
      expect(await replyOf(socket, "room:note-style-changed")).toEqual({
        type: "room:note-style-changed",
        noteStyle: "bubble",
        operationId,
      });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({ noteStyle: "bubble" });
  });

  it("始まった後や、在籍していない接続からは変えられない", async () => {
    const { roomId, owner, a } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    const started = setStyle(a, "bubble");
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: started,
    });
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", owner.sub),
    );
    const outsider = setStyle(a, "bubble");
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: outsider,
    });
  });
});
