// ルームごとのステップの並び（ADR 0045）。開始待ちの間は中の参加者なら誰でも並べ替えられ
// （ADR 0025）、全員に届き、入り直しても残る。始めると並びの順に進み、判定は今のステップの種類で行う。
import { afterEach, describe, expect, it } from "vitest";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { getFlowSteps } from "./flow-steps";
import { getPhase } from "./phase-store";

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

function arrange(socket: RoomSocket, steps: unknown) {
  const operationId = crypto.randomUUID();
  send(socket, { type: "room:flow-steps", steps, operationId });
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
  return runInRoomDO(roomId, (_room, state) => getFlowSteps(state.storage.sql));
}

// 課題は投票のあとにまとめ、問いは投票せずに決め、アイデアは2軸と投票を外す並び。
const CUSTOM = [
  { id: "1-1", phase: 1, kind: "write" },
  { id: "1-2", phase: 1, kind: "share" },
  { id: "1-4", phase: 1, kind: "vote" },
  { id: "1-3", phase: 1, kind: "group" },
  { id: "1-5", phase: 1, kind: "decide" },
  { id: "2-1", phase: 2, kind: "write" },
  { id: "2-2", phase: 2, kind: "share" },
  { id: "2-4", phase: 2, kind: "decide" },
  { id: "x1", phase: 3, kind: "write" },
  { id: "3-2", phase: 3, kind: "share" },
  { id: "3-5", phase: 3, kind: "decide" },
];

describe("ステップの並びを並べ替える", () => {
  it("並べ替えていないルームは、今と同じ並び（既定の14ステップ）を持つ", async () => {
    const { roomId, snapshot } = await setup();
    const steps = await stored(roomId);
    expect(steps.map((step) => step.id)).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-4",
      "1-5",
      "2-1",
      "2-2",
      "2-3",
      "2-4",
      "3-1",
      "3-2",
      "3-3",
      "3-4",
      "3-5",
    ]);
    expect(snapshot).toMatchObject({ type: "snapshot", flowSteps: steps });
  });

  it("作った人でなくても並べ替えられ、全員に伝わり、入り直しても残る", async () => {
    const { roomId, peer, a, b } = await setup();
    const operationId = arrange(b, CUSTOM);
    for (const socket of [a, b])
      expect(await replyOf(socket, "room:flow-steps-changed")).toEqual({
        type: "room:flow-steps-changed",
        steps: CUSTOM,
        operationId,
      });
    expect(await stored(roomId)).toEqual(CUSTOM);
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      flowSteps: CUSTOM,
    });
  });

  it("壊れた並びは受け付けない", async () => {
    const { roomId, a } = await setup();
    for (const steps of [
      [],
      [{ id: "1-1", phase: 1, kind: "dance" }],
      [
        { id: "x1", phase: 2, kind: "write" },
        { id: "x2", phase: 1, kind: "write" },
      ],
      [{ id: "1-3", phase: 1, kind: "vote" }],
    ]) {
      arrange(a, steps);
      expect(await a.next()).toMatchObject({
        type: "error",
        code: "invalid-message",
      });
    }
    expect((await stored(roomId)).length).toBe(14);
  });

  it("始まった後は変えられない", async () => {
    const { roomId, a } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    const operationId = arrange(a, CUSTOM);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect((await stored(roomId)).length).toBe(14);
  });

  it("開始待ちでも、在籍していない接続からは変えられない", async () => {
    const { roomId, owner, a } = await setup();
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", owner.sub),
    );
    const operationId = arrange(a, CUSTOM);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect((await stored(roomId)).length).toBe(14);
  });

  it("外すステップや始めるフェーズを選び直すと、並べ替えをやめて今と同じ並びに戻る", async () => {
    const { roomId, a } = await setup();
    arrange(a, CUSTOM);
    await replyOf(a, "room:flow-steps-changed");
    send(a, {
      type: "room:skipped-steps",
      skippedSteps: ["1-3"],
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "room:flow-steps-changed")).toMatchObject({
      steps: expect.arrayContaining([{ id: "1-4", phase: 1, kind: "vote" }]),
    });
    expect((await stored(roomId)).map((step) => step.id)).not.toContain("1-3");
  });

  it("並べ替えていないルームでも、外すステップや始めるフェーズを変えると、全員に新しい並びが届く", async () => {
    const { a, b } = await setup();
    send(a, {
      type: "room:skipped-steps",
      skippedSteps: ["1-3"],
      operationId: crypto.randomUUID(),
    });
    const skipped = await replyOf(b, "room:flow-steps-changed");
    expect(
      skipped.type === "room:flow-steps-changed" &&
        skipped.steps.map((step) => step.id),
    ).not.toContain("1-3");
    send(a, {
      type: "room:start-phase",
      startPhase: 3,
      operationId: crypto.randomUUID(),
    });
    const started = await replyOf(b, "room:flow-steps-changed");
    expect(
      started.type === "room:flow-steps-changed" &&
        started.steps.map((step) => step.phase),
    ).toEqual([3, 3, 3, 3, 3]);
  });
});

describe("並べ替えた並びで進む", () => {
  it("始めると並びの先頭へ入り、次へ進むと並びの次のステップへ進む", async () => {
    const { roomId, a, b } = await setup();
    arrange(a, CUSTOM);
    await replyOf(b, "room:flow-steps-changed");
    send(a, { type: "start_phase" });
    for (const socket of [a, b])
      expect(await replyOf(socket, "phase:updated")).toMatchObject({
        phase: {
          kind: "step",
          phase: 1,
          step: 1,
          stepKind: "write",
          stepId: "1-1",
        },
      });
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual({
      kind: "step",
      phase: 1,
      step: 1,
      stepKind: "write",
      stepId: "1-1",
    });
  });

  it("保存した並びでは、進行状態にその位置のステップの種類を添える", async () => {
    const { roomId, a } = await setup();
    arrange(a, CUSTOM);
    await replyOf(a, "room:flow-steps-changed");
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "UPDATE room_state SET phase = 'phase1-step3' WHERE id = 1",
      ),
    );
    // 既定の並びでは 1-3 は整理だが、この並びでは投票。
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual({
      kind: "step",
      phase: 1,
      step: 3,
      stepKind: "vote",
      stepId: "1-4",
    });
  });

  it("足したステップ（x の識別子）の共有へ進んでも、時間は既定の目安で数え、進行は止まらない", async () => {
    const { roomId, a } = await setup();
    const added = CUSTOM.map((step) =>
      step.id === "3-2" ? { ...step, id: "x2" } : step,
    );
    arrange(a, added);
    await replyOf(a, "room:flow-steps-changed");
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    const revision = await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "UPDATE room_state SET phase = 'phase3-step1' WHERE id = 1",
      );
      return Number(
        state.storage.sql
          .exec("SELECT phase_revision FROM room_state WHERE id = 1")
          .one().phase_revision,
      );
    });
    send(a, {
      type: "phase:next",
      expectedPhase: { kind: "step", phase: 3, step: 1 },
      expectedRevision: revision,
    });
    expect(await replyOf(a, "phase:updated")).toMatchObject({
      phase: {
        kind: "step",
        phase: 3,
        step: 2,
        stepKind: "share",
        stepId: "x2",
      },
    });
  });

  it("並びに無い位置の保存は、進行を勝手に進めないよう開始待ちとして読む", async () => {
    const { roomId, a } = await setup();
    arrange(a, CUSTOM);
    await replyOf(a, "room:flow-steps-changed");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "UPDATE room_state SET phase = 'phase2-step4' WHERE id = 1",
      ),
    );
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual({ kind: "lobby" });
  });

  it("並べ替えた3番目の投票では、候補に誰も投票していなくても phase:next で次の位置（4番目）へ進む", async () => {
    const { roomId, owner, a } = await setup();
    arrange(a, CUSTOM);
    await replyOf(a, "room:flow-steps-changed");
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    const revision = await runInRoomDO(roomId, (_room, state) => {
      // 候補の付箋がある投票も、票を待たずに進められる。
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'候補','shared','yellow',0,0,1,'now','now')",
        crypto.randomUUID(),
        owner.sub,
      );
      state.storage.sql.exec(
        "UPDATE room_state SET phase = 'phase1-step3' WHERE id = 1",
      );
      return Number(
        state.storage.sql
          .exec("SELECT phase_revision FROM room_state WHERE id = 1")
          .one().phase_revision,
      );
    });
    send(a, {
      type: "phase:next",
      expectedPhase: { kind: "step", phase: 1, step: 3 },
      expectedRevision: revision,
    });
    expect(await replyOf(a, "phase:updated")).toMatchObject({
      phase: { kind: "step", phase: 1, step: 4 },
    });
  });

  // 成り立ちにくい並びも拒まない（ADR 0045）。画面でやさしく知らせ、RoomDO は空のまま進める。
  it.each([
    [
      "同じフェーズに同じ種類を重ねる",
      [
        { id: "1-1", phase: 1, kind: "write" },
        { id: "x1", phase: 1, kind: "write" },
        { id: "1-5", phase: 1, kind: "decide" },
      ],
    ],
    [
      "書くが無い",
      [
        { id: "1-2", phase: 1, kind: "share" },
        { id: "1-5", phase: 1, kind: "decide" },
        { id: "2-1", phase: 2, kind: "write" },
        { id: "2-2", phase: 2, kind: "share" },
        { id: "2-4", phase: 2, kind: "decide" },
        { id: "3-1", phase: 3, kind: "write" },
        { id: "3-2", phase: 3, kind: "share" },
        { id: "3-5", phase: 3, kind: "decide" },
      ],
    ],
    [
      "アイデアのフェーズが無い",
      [
        { id: "1-1", phase: 1, kind: "write" },
        { id: "1-5", phase: 1, kind: "decide" },
      ],
    ],
    [
      "問いのフェーズを飛ばす",
      [
        { id: "1-5", phase: 1, kind: "decide" },
        { id: "3-5", phase: 3, kind: "decide" },
      ],
    ],
    [
      "決定のあとに別のステップがある",
      [
        { id: "3-5", phase: 3, kind: "decide" },
        { id: "3-1", phase: 3, kind: "write" },
      ],
    ],
    [
      "そのフェーズに無い種類を置く（問いのフェーズの2軸評価）",
      [
        { id: "1-1", phase: 1, kind: "write" },
        { id: "1-2", phase: 1, kind: "share" },
        { id: "1-5", phase: 1, kind: "decide" },
        { id: "2-1", phase: 2, kind: "write" },
        { id: "2-2", phase: 2, kind: "share" },
        { id: "x1", phase: 2, kind: "map" },
        { id: "2-4", phase: 2, kind: "decide" },
        { id: "3-1", phase: 3, kind: "write" },
        { id: "3-2", phase: 3, kind: "share" },
        { id: "3-5", phase: 3, kind: "decide" },
      ],
    ],
    [
      "決定の無いフェーズがある",
      [
        { id: "1-1", phase: 1, kind: "write" },
        { id: "1-2", phase: 1, kind: "share" },
      ],
    ],
  ])("成り立ちにくい並び（%s）も受け付けて残す", async (_, steps) => {
    const { roomId, a } = await setup();
    const operationId = arrange(a, steps);
    expect(await replyOf(a, "room:flow-steps-changed")).toMatchObject({
      operationId,
      steps,
    });
    expect(await stored(roomId)).toEqual(steps);
  });

  it("始めるフェーズより前のフェーズのステップは断る（アイデアから始めるルームの課題のステップ）", async () => {
    const { roomId, a } = await setup();
    send(a, {
      type: "room:start-phase",
      startPhase: 3,
      operationId: crypto.randomUUID(),
    });
    await replyOf(a, "room:start-phase-changed");
    const operationId = arrange(a, [
      { id: "1-1", phase: 1, kind: "write" },
      { id: "3-5", phase: 3, kind: "decide" },
    ]);
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    expect((await stored(roomId)).every((step) => step.phase === 3)).toBe(true);
  });
});
