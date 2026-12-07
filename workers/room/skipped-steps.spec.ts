// 開始待ちで外すステップ。ホストのいないルーム（ADR 0025）なので、開始待ちの間は
// 中の参加者なら誰でも変えられ、全員に届き、入り直しても残る。始まった後は外したステップを飛ばして進む。
import { afterEach, describe, expect, it } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import {
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { getCarryovers, setDecision } from "./decisions";
import { getPhase } from "./phase";
import { captureSharedOutcome } from "./shared-outcomes";
import { getSkippedSteps } from "./skipped-steps";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});
function guest(name: string): TestUser {
  return { sub: crypto.randomUUID(), kind: "guest", email: null, name };
}
const step = (phase: 1 | 2 | 3, s: number): RoomPhase =>
  ({ kind: "step", phase, step: s }) as RoomPhase;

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

function change(socket: RoomSocket, skippedSteps: unknown) {
  const operationId = crypto.randomUUID();
  socket.ws.send(
    JSON.stringify({ type: "room:skipped-steps", skippedSteps, operationId }),
  );
  return operationId;
}

async function replyOf(socket: RoomSocket, type: string) {
  for (let i = 0; i < 20; i++) {
    const message = await socket.next();
    if (message.type === type) return message;
  }
  throw new Error(`${type} が届きませんでした。`);
}

function stored(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    getSkippedSteps(state.storage.sql),
  );
}

describe("開始待ちで外すステップ", () => {
  it("作ったばかりのルームは何も外さない", async () => {
    const { snapshot } = await setup();
    expect(snapshot).toMatchObject({ type: "snapshot", skippedSteps: [] });
  });

  it("作った人でなくても外せ、全員に伝わり、入り直しても残る。並びはステップ順にそろえる", async () => {
    const { roomId, peer, a, b } = await setup();
    const operationId = change(b, ["3-4", "1-3"]);
    for (const socket of [a, b])
      expect(await replyOf(socket, "room:skipped-steps-changed")).toEqual({
        type: "room:skipped-steps-changed",
        skippedSteps: ["1-3", "3-4"],
        operationId,
      });
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      skippedSteps: ["1-3", "3-4"],
    });
  });

  it("外したステップを戻せる", async () => {
    const { roomId, a } = await setup();
    change(a, ["3-3"]);
    await replyOf(a, "room:skipped-steps-changed");
    change(a, []);
    expect(await replyOf(a, "room:skipped-steps-changed")).toMatchObject({
      skippedSteps: [],
    });
    expect(await stored(roomId)).toEqual([]);
  });

  it("書く・共有・決定は外せない", async () => {
    const { roomId, a } = await setup();
    for (const skippedSteps of [["1-1"], ["1-2"], ["3-5"], ["1-3", "1-3"]]) {
      change(a, skippedSteps);
      expect(await a.next()).toMatchObject({
        type: "error",
        code: "invalid-message",
      });
    }
    expect(await stored(roomId)).toEqual([]);
  });

  it("始まった後は変えられない", async () => {
    const { roomId, owner, a } = await setup();
    await runInRoomDO(roomId, (room) => room.setPhase(step(1, 1), owner.sub));
    const operationId = change(a, ["1-3"]);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect(await stored(roomId)).toEqual([]);
  });

  it("在籍していない接続からは変えられない", async () => {
    const { roomId, owner, a } = await setup();
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", owner.sub),
    );
    const operationId = change(a, ["1-3"]);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect(await stored(roomId)).toEqual([]);
  });
});

describe("外したステップを飛ばして進む", () => {
  async function single() {
    const owner = guest("はな");
    const { roomId } = await createRoomAs(owner);
    const a = await connectRoomAs(owner, roomId);
    sockets.push(a);
    await a.next();
    return { roomId, owner, a };
  }

  it("投票を外すと、グループ化から決定へ進む", async () => {
    const { roomId, owner, a } = await single();
    change(a, ["1-4"]);
    await replyOf(a, "room:skipped-steps-changed");
    await runInRoomDO(roomId, (room, state) => {
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'課題','shared','yellow',0,0,1,'now','now')",
        crypto.randomUUID(),
        owner.sub,
      );
      return room.setPhase(step(1, 3), owner.sub);
    });
    a.ws.send(
      JSON.stringify({
        type: "phase:next",
        ...(await currentPhaseExpectation(roomId)),
      }),
    );
    expect(await replyOf(a, "phase:updated")).toMatchObject({
      phase: step(1, 5),
    });
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual(step(1, 5));
  });

  it("投票を外したフェーズでは、決定から投票のやり直しへ戻れない", async () => {
    const { roomId, owner, a } = await single();
    change(a, ["2-3"]);
    await replyOf(a, "room:skipped-steps-changed");
    await runInRoomDO(roomId, (room, state) => {
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'問い','shared','yellow',0,0,2,'now','now')",
        crypto.randomUUID(),
        owner.sub,
      );
      return room.setPhase(step(2, 4), owner.sub);
    });
    a.ws.send(
      JSON.stringify({
        type: "phase:revote",
        ...(await currentPhaseExpectation(roomId)),
      }),
    );
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual(step(2, 4));
  });
});

describe("飛ばした先に候補がないとき", () => {
  it("共有した付箋がないまま、グループ化と投票を飛ばして決定へは進めない", async () => {
    const owner = guest("はな");
    const { roomId } = await createRoomAs(owner);
    const a = await connectRoomAs(owner, roomId);
    sockets.push(a);
    await a.next();
    change(a, ["1-3", "1-4"]);
    await replyOf(a, "room:skipped-steps-changed");
    await runInRoomDO(roomId, (room) => room.setPhase(step(1, 2), owner.sub));
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM sharing_state"),
    );
    a.ws.send(
      JSON.stringify({
        type: "phase:next",
        ...(await currentPhaseExpectation(roomId)),
      }),
    );
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual(step(1, 2));
  });
});

describe("投票を外したフェーズの決定の記録", () => {
  it("票を数えず、引き継ぎの記録にも票を載せない。外していないフェーズは票を載せる", async () => {
    const owner = guest("はな");
    const { roomId } = await createRoomAs(owner);
    const carryovers = await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      sql.exec("INSERT INTO skipped_steps(step_key) VALUES('1-4')");
      const first = crypto.randomUUID();
      const second = crypto.randomUUID();
      for (const [id, phase] of [
        [first, 1],
        [second, 2],
      ] as const)
        sql.exec(
          "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'案','shared','yellow',0,0,?,'now','now')",
          id,
          owner.sub,
          phase,
        );
      setDecision(sql, 1, first, owner.sub, "案");
      setDecision(sql, 2, second, owner.sub, "案");
      return getCarryovers(sql, 3);
    });
    const byPhase = new Map(carryovers.map((item) => [item.phase, item]));
    expect(byPhase.get(1)?.dotVotes).toBeNull();
    expect(byPhase.get(2)?.dotVotes).toEqual({ subjective: 0, objective: 0 });
  });
});

describe("投票を外したフェーズの成果の記録", () => {
  it("共有した成果に、そのフェーズの票を載せない", async () => {
    const owner = guest("はな");
    const { roomId } = await createRoomAs(owner);
    const snapshot = await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      sql.exec("INSERT INTO skipped_steps(step_key) VALUES('1-4')");
      const noteId = crypto.randomUUID();
      sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'案','shared','yellow',0,0,1,'now','now')",
        noteId,
        owner.sub,
      );
      setDecision(sql, 1, noteId, owner.sub, "案");
      return captureSharedOutcome(sql, 0);
    });
    expect(snapshot.decisions[0]?.votes).toBeNull();
    expect(snapshot.notes.find((note) => note.phase === 1)?.votes).toBeNull();
  });
});
