// 始めるフェーズ。「アイデアだけ出す」ルームは、課題と問いのフェーズを通らず、テーマに対する
// アイデアのフェーズ（3-1）から始める。ホストのいないルーム（ADR 0025）なので、開始待ちの間は
// 中の参加者なら誰でも変えられ、全員に届き、入り直しても残る。
import { afterEach, describe, expect, it } from "vitest";
import {
  connectRoomAs,
  createRoomAs,
  endTimerForTest,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { getPhase } from "./phase-store";
import { getStartPhase } from "./start-phase-store";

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

function send(socket: RoomSocket, message: Record<string, unknown>) {
  socket.ws.send(JSON.stringify(message));
}

function choose(socket: RoomSocket, startPhase: unknown) {
  const operationId = crypto.randomUUID();
  send(socket, { type: "room:start-phase", startPhase, operationId });
  return operationId;
}

async function replyOf(socket: RoomSocket, type: string) {
  const seen: string[] = [];
  for (let i = 0; i < 30; i++) {
    const message = await Promise.race([
      socket.next(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`seen: ${seen.join(" | ")}`)), 2000),
      ),
    ]);
    seen.push(JSON.stringify(message).slice(0, 160));
    if (message.type === type) return message;
  }
  throw new Error(`${type} が届きませんでした。`);
}

function stored(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    getStartPhase(state.storage.sql),
  );
}

describe("始めるフェーズを選ぶ", () => {
  it("作ったばかりのルームは課題のフェーズから始める", async () => {
    const { snapshot } = await setup();
    expect(snapshot).toMatchObject({ type: "snapshot", startPhase: 1 });
  });

  it("作った人でなくてもアイデアから始めるにでき、全員に伝わり、入り直しても残る", async () => {
    const { roomId, peer, a, b } = await setup();
    const operationId = choose(b, 3);
    for (const socket of [a, b])
      expect(await replyOf(socket, "room:start-phase-changed")).toEqual({
        type: "room:start-phase-changed",
        startPhase: 3,
        operationId,
      });
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      startPhase: 3,
    });
  });

  it("課題からに戻せる", async () => {
    const { roomId, a } = await setup();
    choose(a, 3);
    await replyOf(a, "room:start-phase-changed");
    choose(a, 1);
    expect(await replyOf(a, "room:start-phase-changed")).toMatchObject({
      startPhase: 1,
    });
    expect(await stored(roomId)).toBe(1);
  });

  it("課題・アイデア以外からは始められない", async () => {
    const { roomId, a } = await setup();
    for (const startPhase of [2, 0, 4, "3", null]) {
      choose(a, startPhase);
      expect(await a.next()).toMatchObject({
        type: "error",
        code: "invalid-message",
      });
    }
    expect(await stored(roomId)).toBe(1);
  });

  it("始まった後は変えられない", async () => {
    const { roomId, a } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    const started = choose(a, 3);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: started,
    });
    expect(await stored(roomId)).toBe(1);
  });

  it("開始待ちでも、在籍していない接続からは変えられない", async () => {
    const { roomId, owner, a } = await setup();
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", owner.sub),
    );
    const outsider = choose(a, 3);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: outsider,
    });
    expect(await stored(roomId)).toBe(1);
  });
});

describe("アイデアから始める", () => {
  async function startIdeas() {
    const room = await setup();
    choose(room.b, 3);
    await replyOf(room.a, "room:start-phase-changed");
    send(room.a, { type: "start_phase" });
    for (const socket of [room.a, room.b])
      expect(await replyOf(socket, "phase:updated")).toMatchObject({
        phase: { kind: "step", phase: 3, step: 1 },
      });
    return room;
  }

  it("始めると 1-1 ではなく 3-1 に入り、入り直しても残る", async () => {
    const { roomId, owner } = await startIdeas();
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual({ kind: "step", phase: 3, step: 1 });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      phase: { kind: "step", phase: 3, step: 1 },
      startPhase: 3,
    });
  });

  it("フリーボードを選んだルームは、始めるフェーズに関わらずフリーボードに入る", async () => {
    const { a, b } = await setup();
    choose(a, 3);
    await replyOf(b, "room:start-phase-changed");
    send(a, {
      type: "room:board-mode",
      boardMode: "free",
      operationId: crypto.randomUUID(),
    });
    await replyOf(b, "room:board-mode-changed");
    send(a, { type: "start_phase" });
    expect(await replyOf(b, "phase:updated")).toMatchObject({
      phase: { kind: "free" },
    });
  });

  it("最初のステップでは、タイマーの前でも自分の付箋を書ける", async () => {
    const { a } = await startIdeas();
    send(a, {
      type: "note:create",
      content: "古着の交換会",
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "note:inserted")).toMatchObject({
      note: { content: "古着の交換会" },
    });
  });

  it("アイデアを決めれば、課題・問いが無くても完了し、アイデアのフェーズの場面だけを残す", async () => {
    const { roomId, owner, a } = await startIdeas();
    send(a, {
      type: "note:create",
      content: "古着の交換会",
      operationId: crypto.randomUUID(),
    });
    const inserted = await replyOf(a, "note:inserted");
    const noteId = (inserted as { note: { id: string } }).note.id;
    // 共有して決定へ進んだところ（共有・投票の進み方はほかの検査で確かめる）。
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "UPDATE notes SET visibility='shared' WHERE id=?",
        noteId,
      ),
    );
    await runInRoomDO(roomId, (room) =>
      room.setPhase({ kind: "step", phase: 3, step: 5 }, owner.sub),
    );
    await endTimerForTest(roomId);
    send(a, { type: "note:decide", noteId });
    await replyOf(a, "decision:updated");
    send(a, { type: "outcome:publish" });
    expect(await replyOf(a, "outcome:published")).toMatchObject({
      published: true,
    });
    const completion = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql
        .exec<{ decisions_json: string; scenes_json: string }>(
          "SELECT decisions_json, scenes_json FROM completed_room WHERE id=1",
        )
        .one(),
    );
    expect(JSON.parse(completion.decisions_json)).toEqual([
      { phase: 3, noteId, content: "古着の交換会" },
    ]);
    const kinds = JSON.parse(completion.scenes_json).map(
      (scene: { kind: string }) => scene.kind,
    );
    expect(kinds).toContain("idea-decision");
    expect(kinds.filter((kind: string) => !kind.startsWith("idea-"))).toEqual(
      [],
    );
  });
});
