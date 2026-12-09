// 待機室で変える、ステップごとの目安の時間（分）。ホストのいないルーム（ADR 0025）なので、
// 開始待ちの間は中の参加者なら誰でも変えられ、変えた時間は全員と共有ステップの発表時間に届く。
import { afterEach, describe, expect, it } from "vitest";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { getSharingState, resetSharingForPhase } from "./sharing-state";
import { getStepMinutes } from "./step-minutes";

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

function change(socket: RoomSocket, step: string, minutes: unknown) {
  const operationId = crypto.randomUUID();
  socket.ws.send(
    JSON.stringify({ type: "room:step-minutes", step, minutes, operationId }),
  );
  return operationId;
}

function storedMinutes(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    getStepMinutes(state.storage.sql),
  );
}

describe("ステップの時間の変更", () => {
  it("作ったばかりのルームは、どのステップも既定の時間", async () => {
    const { snapshot } = await setup();
    expect(snapshot).toMatchObject({ type: "snapshot", stepMinutes: {} });
  });

  it("作った人でなくても変えられ、全員に伝わり、入り直しても残る", async () => {
    const { roomId, peer, a, b } = await setup();
    const operationId = change(b, "1-2", 8);
    for (const socket of [a, b])
      expect(await nextOfType(socket, "room:step-minutes-changed")).toEqual({
        type: "room:step-minutes-changed",
        stepMinutes: { "1-2": 8 },
        operationId,
      });
    change(a, "3-1", 1);
    expect(await nextOfType(b, "room:step-minutes-changed")).toMatchObject({
      stepMinutes: { "1-2": 8, "3-1": 1 },
    });
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      stepMinutes: { "1-2": 8, "3-1": 1 },
    });
  });

  it("範囲外・存在しないステップは受け付けず、時間を変えない", async () => {
    const { roomId, a } = await setup();
    for (const [step, minutes] of [
      ["1-2", 0],
      ["1-2", 31],
      ["1-2", 2.5],
      ["2-5", 5],
    ] as const) {
      change(a, step, minutes);
      expect(await a.next()).toMatchObject({
        type: "error",
        code: "invalid-message",
      });
    }
    expect(await storedMinutes(roomId)).toEqual({});
  });

  it("始まった後は変えられない", async () => {
    const { roomId, owner, a } = await setup();
    await runInRoomDO(roomId, (room) =>
      room.setPhase({ kind: "step", phase: 1, step: 1 }, owner.sub),
    );
    const operationId = change(a, "1-2", 8);
    expect(await nextOfType(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect(await storedMinutes(roomId)).toEqual({});
  });

  it("在籍していない接続からは変えられない", async () => {
    const { roomId, owner, a } = await setup();
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", owner.sub),
    );
    const operationId = change(a, "1-2", 8);
    expect(await nextOfType(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect(await storedMinutes(roomId)).toEqual({});
  });

  it("共有ステップの時間は、発表1人分の時間（半分）として使う", async () => {
    const { roomId, a } = await setup();
    change(a, "2-2", 8);
    await nextOfType(a, "room:step-minutes-changed");
    const durations = await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      resetSharingForPhase(sql, { kind: "step", phase: 1, step: 2 });
      const first = getSharingState(sql)?.durationMs;
      resetSharingForPhase(sql, { kind: "step", phase: 2, step: 2 });
      const second = getSharingState(sql)?.durationMs;
      resetSharingForPhase(sql, { kind: "step", phase: 3, step: 2 });
      return [first, second, getSharingState(sql)?.durationMs];
    });
    expect(durations).toEqual([180_000, 240_000, 180_000]);
  });
});

describe("足したステップの時間（ADR 0045）", () => {
  const added = [
    { id: "1-1", phase: 1, kind: "write" },
    { id: "1-4", phase: 1, kind: "vote" },
    { id: "xa1", phase: 1, kind: "vote" },
    { id: "1-5", phase: 1, kind: "decide" },
  ];

  async function arranged() {
    const room = await setup();
    room.a.ws.send(
      JSON.stringify({
        type: "room:flow-steps",
        steps: added,
        operationId: crypto.randomUUID(),
      }),
    );
    await nextOfType(room.b, "room:flow-steps-changed");
    return room;
  }

  it("並びにある足したステップは、ほかのステップと同じく時間を変えられ、全員に伝わる", async () => {
    const { roomId, a, b } = await arranged();
    const operationId = change(a, "xa1", 7);
    expect(await nextOfType(b, "room:step-minutes-changed")).toEqual({
      type: "room:step-minutes-changed",
      stepMinutes: { xa1: 7 },
      operationId,
    });
    expect(await storedMinutes(roomId)).toEqual({ xa1: 7 });
  });

  it("並びに無い足したステップの時間は受け付けない", async () => {
    const { roomId, a } = await arranged();
    const operationId = change(a, "xzz", 7);
    expect(await nextOfType(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect(await storedMinutes(roomId)).toEqual({});
  });

  it("並びから外した足したステップの時間は、次に時間を変えたときに残さない", async () => {
    const { roomId, a, b } = await arranged();
    change(a, "xa1", 7);
    await nextOfType(b, "room:step-minutes-changed");
    a.ws.send(
      JSON.stringify({
        type: "room:flow-steps",
        steps: added.filter((item) => item.id !== "xa1"),
        operationId: crypto.randomUUID(),
      }),
    );
    await nextOfType(b, "room:flow-steps-changed");
    change(a, "1-4", 5);
    expect(await nextOfType(b, "room:step-minutes-changed")).toMatchObject({
      stepMinutes: { "1-4": 5 },
    });
    expect(await storedMinutes(roomId)).toEqual({ "1-4": 5 });
  });

  it("識別子の形でないものは受け付けない", async () => {
    const { a } = await arranged();
    change(a, "x", 7);
    expect(await nextOfType(a, "error")).toMatchObject({
      code: "invalid-message",
    });
  });
});
