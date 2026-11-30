// 入室の締め切り（ロック）。ホストのいないルーム（ADR 0025）なので、
// 中の参加者なら誰でも締め切り・解除ができ、締め切った後は新しい人が入れない。
import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  sessionCookieFor,
  type TestUser,
} from "../test-helpers";

const A: TestUser = {
  sub: "e1000000-0000-4000-8000-000000000001",
  email: "lock-a@test.example",
  name: "A",
};
const B: TestUser = {
  sub: "e1000000-0000-4000-8000-000000000002",
  email: "lock-b@test.example",
  name: "B",
};
const C: TestUser = {
  sub: "e1000000-0000-4000-8000-000000000003",
  email: "lock-c@test.example",
  name: "C",
};

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

async function connect(user: TestUser, roomId: string) {
  const socket = await connectRoomAs(user, roomId);
  sockets.push(socket);
  return { socket, snapshot: await socket.next() };
}

function setLock(socket: RoomSocket, locked: boolean) {
  const operationId = crypto.randomUUID();
  socket.ws.send(
    JSON.stringify({ type: "room:entry-lock", locked, operationId }),
  );
  return operationId;
}

async function lookup(code: string, user: TestUser) {
  return exports.default.fetch(
    `https://api.test/api/rooms/lookup?code=${code}`,
    { headers: { Cookie: await sessionCookieFor(user) } },
  );
}

async function join(code: string, user: TestUser) {
  return exports.default.fetch("https://api.test/api/rooms/join", {
    method: "POST",
    headers: {
      Cookie: await sessionCookieFor(user),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ code }),
  });
}

describe("入室の締め切り", () => {
  it("作ったばかりのルームは締め切られていない", async () => {
    const room = await createRoomAs(A);
    const { snapshot } = await connect(A, room.roomId);
    expect(snapshot).toMatchObject({ type: "snapshot", entryLocked: false });
  });

  it("作った人でなくても締め切れて、全員に伝わり、新しい人は入れない", async () => {
    const room = await createRoomAs(A);
    await joinRoomAs(B, room.inviteCode);
    const a = (await connect(A, room.roomId)).socket;
    const b = (await connect(B, room.roomId)).socket;

    const operationId = setLock(b, true);
    for (const peer of [a, b])
      expect(await peer.next()).toMatchObject({
        type: "room:entry-lock-changed",
        locked: true,
        operationId,
      });

    const looked = await lookup(room.inviteCode, C);
    expect(looked.status).toBe(410);
    expect(await looked.json()).toMatchObject({ reason: "entry_locked" });

    const joined = await join(room.inviteCode, C);
    expect(joined.status).not.toBe(200);
    expect(await joined.json()).toMatchObject({
      reason: "destination_locked",
      error: expect.stringContaining("締め切"),
    });
    const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(room.roomId));
    expect(await stub.isMember(C.sub)).toBe(false);

    // 中にいる人は締め切った後も入り直せる。
    expect((await connect(A, room.roomId)).snapshot).toMatchObject({
      type: "snapshot",
      entryLocked: true,
    });
  });

  it("解除すると、また新しい人が入れる", async () => {
    const room = await createRoomAs(A);
    const a = (await connect(A, room.roomId)).socket;
    setLock(a, true);
    await a.next();
    setLock(a, false);
    expect(await a.next()).toMatchObject({
      type: "room:entry-lock-changed",
      locked: false,
    });
    expect((await lookup(room.inviteCode, C)).status).toBe(200);
    await joinRoomAs(C, room.inviteCode);
  });
});
