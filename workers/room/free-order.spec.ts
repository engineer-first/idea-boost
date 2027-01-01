// 自由に並べた流れ（ADR 0045）で、RoomDO の進行が止まらないこと。並べ替えていないルームの
// 判定は変えない（80 分の本流と同じ）。並びの受け付けの制限より先に、進行の受け口をそろえる。
import { afterEach, describe, expect, it } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import {
  arrangeSharingPresenter,
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  startTimerForTest,
  type TestUser,
} from "../test-helpers";
import { getDecision, setDecision } from "./decisions";
import { getBoardMutationForbiddenMessage } from "./message-rules";
import { getPhase } from "./phase-store";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});
function guest(name: string): TestUser {
  return { sub: crypto.randomUUID(), kind: "guest", email: null, name };
}

type Step = { id: string; phase: 1 | 2 | 3; kind: string };

// 並びと今の位置を、受け付けの制限を通さずに直接置く（制限を外す前に受け口を確かめる）。
async function roomAt(steps: Step[], phase: string) {
  const owner = guest("はな");
  const { roomId, inviteCode } = await createRoomAs(owner);
  const socket = await connectRoomAs(owner, roomId);
  sockets.push(socket);
  await socket.next();
  await runInRoomDO(roomId, (_room, state) => {
    for (const [position, step] of steps.entries())
      state.storage.sql.exec(
        "INSERT INTO flow_steps(position, step_id, phase, kind) VALUES(?, ?, ?, ?)",
        position,
        step.id,
        step.phase,
        step.kind,
      );
  });
  send(socket, { type: "start_phase" });
  await replyOf(socket, ["phase:updated"]);
  const revision = await runInRoomDO(roomId, (_room, state) => {
    const sql = state.storage.sql;
    sql.exec("UPDATE room_state SET phase = ? WHERE id = 1", phase);
    return Number(
      sql.exec("SELECT phase_revision FROM room_state WHERE id = 1").one()
        .phase_revision,
    );
  });
  return { roomId, inviteCode, owner, socket, revision };
}

function send(socket: RoomSocket, message: Record<string, unknown>) {
  socket.ws.send(JSON.stringify(message));
}

async function replyOf(socket: RoomSocket, types: string[]) {
  for (let i = 0; i < 30; i++) {
    const message = await Promise.race([
      socket.next(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("届きませんでした")), 2000),
      ),
    ]);
    if (types.includes(message.type)) return message;
  }
  throw new Error(`${types.join(",")} が届きませんでした。`);
}

async function next(
  socket: RoomSocket,
  expectedPhase: RoomPhase,
  expectedRevision: number,
) {
  send(socket, { type: "phase:next", expectedPhase, expectedRevision });
  // 接続中の人がいれば予告が出て、いなければそのまま進む。どちらも「進める」。
  const reply = await replyOf(socket, [
    "phase:notice",
    "phase:updated",
    "error",
  ]);
  return { ...reply, type: reply.type === "error" ? "error" : "advanced" };
}

const phaseOf = (roomId: string) =>
  runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql));

const rest: Step[] = [
  { id: "2-1", phase: 2, kind: "write" },
  { id: "2-2", phase: 2, kind: "share" },
  { id: "2-4", phase: 2, kind: "decide" },
  { id: "3-1", phase: 3, kind: "write" },
  { id: "3-2", phase: 3, kind: "share" },
  { id: "3-5", phase: 3, kind: "decide" },
];

describe("材料のないステップは空のまま進める（並べ替えたルーム）", () => {
  it("付箋のない決定から、決定なしで次のフェーズへ進める", async () => {
    const { roomId, socket, revision } = await roomAt(
      [{ id: "1-5", phase: 1, kind: "decide" }, ...rest],
      // 既定の順のまま外しただけの並びは、今の保存と同じく既定の番号で数える。
      "phase1-step5",
    );
    const reply = await next(
      socket,
      { kind: "step", phase: 1, step: 5, stepKind: "decide", stepId: "1-5" },
      revision,
    );
    expect(reply.type).toBe("advanced");
    expect(await phaseOf(roomId)).toMatchObject({
      phase: 2,
      step: 1,
      stepId: "2-1",
    });
  });

  it("書くより前の投票は、付箋が無くても全員の投票を待たずに進める", async () => {
    const { roomId, socket, revision } = await roomAt(
      [
        { id: "1-4", phase: 1, kind: "vote" },
        { id: "1-1", phase: 1, kind: "write" },
        { id: "1-2", phase: 1, kind: "share" },
        { id: "1-5", phase: 1, kind: "decide" },
        ...rest,
      ],
      "phase1-step1",
    );
    const reply = await next(
      socket,
      { kind: "step", phase: 1, step: 1, stepKind: "vote", stepId: "1-4" },
      revision,
    );
    expect(reply.type).toBe("advanced");
    expect(await phaseOf(roomId)).toMatchObject({ stepId: "1-1" });
  });
});

describe("決定の後にステップがあるフェーズ（並べ替えたルーム）", () => {
  it("決めた後の投票では、決定の固定で板を止めない", async () => {
    const { roomId, owner } = await roomAt(
      [
        { id: "1-1", phase: 1, kind: "write" },
        { id: "1-2", phase: 1, kind: "share" },
        { id: "1-5", phase: 1, kind: "decide" },
        { id: "1-4", phase: 1, kind: "vote" },
        ...rest,
      ],
      "phase1-step4",
    );
    const noteId = crypto.randomUUID();
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'候補','shared','yellow',0,0,1,'now','now')",
        noteId,
        owner.sub,
      );
      setDecision(state.storage.sql, 1, noteId, owner.sub, "候補");
    });
    const socket = sockets[0];
    send(socket, { type: "timer:start", durationMs: 60_000 });
    await replyOf(socket, ["timer:updated"]);
    send(socket, { type: "note:vote", noteId, kind: "objective" });
    const reply = await replyOf(socket, [
      "note:updated",
      "error",
      "vote:updated",
    ]);
    expect(reply).not.toHaveProperty("message");
  });

  it("同じフェーズの2つ目の決定へ入ると、前の決定を外して決め直す", async () => {
    const steps: Step[] = [
      { id: "1-1", phase: 1, kind: "write" },
      { id: "1-2", phase: 1, kind: "share" },
      { id: "1-5", phase: 1, kind: "decide" },
      { id: "1-3", phase: 1, kind: "group" },
      { id: "xd2", phase: 1, kind: "decide" },
      ...rest,
    ];
    const { roomId, owner, socket, revision } = await roomAt(
      steps,
      "phase1-step4",
    );
    await runInRoomDO(roomId, (_room, state) => {
      const noteId = crypto.randomUUID();
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'候補','shared','yellow',0,0,1,'now','now')",
        noteId,
        owner.sub,
      );
      setDecision(state.storage.sql, 1, noteId, owner.sub, "候補");
    });
    const reply = await next(
      socket,
      { kind: "step", phase: 1, step: 4, stepKind: "group", stepId: "1-3" },
      revision,
    );
    expect(reply.type).toBe("advanced");
    expect(
      await runInRoomDO(roomId, (_room, state) =>
        getDecision(state.storage.sql, 1),
      ),
    ).toBeNull();
  });
});

describe("決定の後に続くステップで、決定を持ち越す（並べ替えたルーム）", () => {
  // 書く・共有を終えて 1 枚を決め、次のステップへ進んだところまで。
  async function decidedThenAdvance(following: Step[]) {
    const { roomId, inviteCode, owner, socket, revision } = await roomAt(
      [
        { id: "1-1", phase: 1, kind: "write" },
        { id: "1-5", phase: 1, kind: "decide" },
        ...following,
        ...rest,
      ],
      "phase1-step2",
    );
    // 1 人のルームは発表なしで出すので、2 人にする。
    const peer = guest("そら");
    await joinRoomAs(peer, inviteCode);
    sockets.push(await connectRoomAs(peer, roomId));
    const [decided, draft] = [crypto.randomUUID(), crypto.randomUUID()];
    await runInRoomDO(roomId, (_room, state) => {
      for (const [id, visibility] of [
        [decided, "shared"],
        [draft, "private"],
      ])
        state.storage.sql.exec(
          "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'候補',?,'yellow',0,0,1,'now','now')",
          id,
          owner.sub,
          visibility,
        );
      setDecision(state.storage.sql, 1, decided, owner.sub, "候補");
    });
    send(socket, {
      type: "phase:next",
      expectedPhase: {
        kind: "step",
        phase: 1,
        step: 2,
        stepKind: "decide",
        stepId: "1-5",
      },
      expectedRevision: revision,
    });
    const updated = await nextOfType(socket, "phase:updated", 30);
    return { roomId, owner, socket, updated, decided, draft };
  }

  it("グループへ進んでも、つながったままの人と入り直した人が同じ決定を見る", async () => {
    const { roomId, owner, updated, decided } = await decidedThenAdvance([
      { id: "xg1", phase: 1, kind: "group" },
    ]);
    expect(updated.decision).toMatchObject({ phase: 1, noteId: decided });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    const { decision } = await nextOfType(again, "snapshot");
    expect(decision).toEqual(updated.decision);
  });

  it("2 つ目の決定へ進んだら、未決定から始める", async () => {
    const { updated } = await decidedThenAdvance([
      { id: "xd1", phase: 1, kind: "decide" },
    ]);
    expect(updated).not.toHaveProperty("decision");
  });

  it("続く共有では、決定が残っていても自分の番に付箋を出せる", async () => {
    const { roomId, owner, socket, updated, draft } = await decidedThenAdvance([
      { id: "xs1", phase: 1, kind: "share" },
    ]);
    expect(updated.phase).toMatchObject({ stepKind: "share" });
    await startTimerForTest(roomId);
    await arrangeSharingPresenter(roomId, owner.sub);
    send(socket, {
      type: "note:publish",
      noteId: draft,
      x: 300,
      y: 300,
      operationId: crypto.randomUUID(),
      expectedPhaseRevision: updated.phaseRevision,
      expectedPositionRevision: 0,
      expectedVisibilityRevision: 0,
    });
    expect(await nextOfType(socket, "note:share:result")).toMatchObject({
      status: "committed",
    });
  });

  it.each(["今の画面の形", "前の画面の形"])(
    "続く共有でも、決めた付箋は個人へ戻せない（%s）",
    async (shape) => {
      const { roomId, owner, socket, updated, decided } =
        await decidedThenAdvance([{ id: "xs1", phase: 1, kind: "share" }]);
      await startTimerForTest(roomId);
      await arrangeSharingPresenter(roomId, owner.sub);
      send(socket, {
        type: "note:unpublish",
        noteId: decided,
        ...(shape === "今の画面の形"
          ? {
              operationId: crypto.randomUUID(),
              expectedPhaseRevision: updated.phaseRevision,
              expectedPositionRevision: 0,
              expectedVisibilityRevision: 0,
            }
          : {}),
      });
      const reply = await replyOf(socket, ["note:share:result", "error"]);
      expect(reply).not.toMatchObject({ status: "committed" });
      expect(
        await runInRoomDO(
          roomId,
          (_room, state) =>
            state.storage.sql
              .exec("SELECT visibility FROM notes WHERE id = ?", decided)
              .one().visibility,
        ),
      ).toBe("shared");
    },
  );
});

describe("既定に無いフェーズと種類の組み合わせ", () => {
  it("問いのフェーズのグループ化でも、課題のグループ化と同じ操作を許す", () => {
    expect(
      getBoardMutationForbiddenMessage(
        { kind: "step", phase: 2, step: 3, stepKind: "group", stepId: "xg1" },
        { type: "group:update-name", groupId: crypto.randomUUID(), name: "a" },
      ),
    ).toBeNull();
  });

  it("課題のフェーズの2軸でも、アイデアの2軸と同じ操作を許す", () => {
    expect(
      getBoardMutationForbiddenMessage(
        { kind: "step", phase: 1, step: 3, stepKind: "map", stepId: "xm1" },
        { type: "note:bring-to-front", noteId: crypto.randomUUID() },
      ),
    ).toBeNull();
  });
});

describe("並べ替えたルームの完了", () => {
  const noIdeaDecision: Step[] = [
    { id: "1-1", phase: 1, kind: "write" },
    { id: "1-2", phase: 1, kind: "share" },
    { id: "1-5", phase: 1, kind: "decide" },
    { id: "3-1", phase: 3, kind: "write" },
    { id: "3-2", phase: 3, kind: "share" },
    { id: "3-4", phase: 3, kind: "vote" },
  ];

  it("アイデアの決定が無い流れでも、最後のステップで完了でき、完了の記録が残る", async () => {
    // 既定の順のまま外しただけの並びなので、既定の番号で数える（3-4 は 4 番目）。
    const { roomId, socket } = await roomAt(noIdeaDecision, "phase3-step4");
    send(socket, { type: "outcome:publish" });
    expect(await replyOf(socket, ["outcome:published", "error"])).toMatchObject(
      { type: "outcome:published" },
    );
    expect(
      await runInRoomDO(roomId, (_room, state) =>
        state.storage.sql
          .exec("SELECT COUNT(*) AS count FROM completed_room")
          .one(),
      ),
    ).toEqual({ count: 1 });
  });

  it("最後でないステップでは完了できない", async () => {
    const { socket } = await roomAt(noIdeaDecision, "phase3-step2");
    send(socket, { type: "outcome:publish" });
    expect(await replyOf(socket, ["outcome:published", "error"])).toMatchObject(
      { type: "error" },
    );
  });

  it("最後が候補のある決定なら、決めるまで完了できない", async () => {
    const { roomId, owner, socket } = await roomAt(
      [
        { id: "3-1", phase: 3, kind: "write" },
        { id: "3-5", phase: 3, kind: "decide" },
        { id: "3-2", phase: 3, kind: "share" },
        { id: "xd3", phase: 3, kind: "decide" },
      ],
      "phase3-step4",
    );
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'案','shared','yellow',0,0,3,'now','now')",
        crypto.randomUUID(),
        owner.sub,
      );
    });
    send(socket, { type: "outcome:publish" });
    expect(await replyOf(socket, ["outcome:published", "error"])).toMatchObject(
      { type: "error" },
    );
  });
});
