// 開始待ちで変える、2軸マップの軸の名前と背景の型。ホストのいないルーム（ADR 0025）なので、
// 開始待ちの間は中の参加者なら誰でも変えられ、変えた設定は全員に届き、入り直しても残る。
import { afterEach, describe, expect, it } from "vitest";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { getIdeaMapSettings } from "./idea-map-settings";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});
function guest(name: string): TestUser {
  return { sub: crypto.randomUUID(), kind: "guest", email: null, name };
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

function change(socket: RoomSocket, settings: unknown) {
  const operationId = crypto.randomUUID();
  socket.ws.send(
    JSON.stringify({
      type: "room:idea-map-settings",
      settings,
      operationId,
    }),
  );
  return operationId;
}

async function replyOf(socket: RoomSocket, type: string) {
  for (let i = 0; i < 10; i++) {
    const message = await socket.next();
    if (message.type === type) return message;
  }
  throw new Error(`${type} が届きませんでした。`);
}

function stored(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    getIdeaMapSettings(state.storage.sql),
  );
}

const DEFAULT = { axisLabels: null, background: "grid" };
const CUSTOM = { axisLabels: { y: "効果", x: "手軽さ" }, background: "cross" };

describe("2軸マップの設定の変更", () => {
  it("作ったばかりのルームは、いまの軸と方眼の背景", async () => {
    const { snapshot } = await setup();
    expect(snapshot).toMatchObject({
      type: "snapshot",
      ideaMapSettings: DEFAULT,
    });
  });

  it("作った人でなくても変えられ、全員に伝わり、入り直しても残る", async () => {
    const { roomId, peer, a, b } = await setup();
    const operationId = change(b, CUSTOM);
    for (const socket of [a, b])
      expect(await replyOf(socket, "room:idea-map-settings-changed")).toEqual({
        type: "room:idea-map-settings-changed",
        ideaMapSettings: CUSTOM,
        operationId,
      });
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      ideaMapSettings: CUSTOM,
    });
  });

  it("既定の軸へ戻せる", async () => {
    const { roomId, a } = await setup();
    change(a, CUSTOM);
    await replyOf(a, "room:idea-map-settings-changed");
    change(a, DEFAULT);
    expect(await replyOf(a, "room:idea-map-settings-changed")).toMatchObject({
      ideaMapSettings: DEFAULT,
    });
    expect(await stored(roomId)).toEqual(DEFAULT);
  });

  it("長すぎる名前・知らない背景は受け付けず、設定を変えない", async () => {
    const { roomId, a } = await setup();
    for (const settings of [
      { axisLabels: { y: "あ".repeat(13), x: "手軽さ" }, background: "grid" },
      { axisLabels: { y: "効果", x: "" }, background: "grid" },
      { axisLabels: null, background: "gradient" },
    ]) {
      change(a, settings);
      expect(await a.next()).toMatchObject({
        type: "error",
        code: "invalid-message",
      });
    }
    expect(await stored(roomId)).toEqual(DEFAULT);
  });

  it("始まった後は変えられない", async () => {
    const { roomId, owner, a } = await setup();
    await runInRoomDO(roomId, (room) =>
      room.setPhase({ kind: "step", phase: 1, step: 1 }, owner.sub),
    );
    const operationId = change(a, CUSTOM);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect(await stored(roomId)).toEqual(DEFAULT);
  });

  it("在籍していない接続からは変えられない", async () => {
    const { roomId, owner, a } = await setup();
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", owner.sub),
    );
    const operationId = change(a, CUSTOM);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect(await stored(roomId)).toEqual(DEFAULT);
  });
});
