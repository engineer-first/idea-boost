// 流れの見本「課題からアイデアまで」の並び（問いのフェーズにもグループ化を持つ）で、2 人のルームが
// 問いのフェーズを通る。共有の次がグループ化、その次が投票・決定で、番号は 1 つずつずれる。
// 並びを送っていないルームは、今の並び（共有の次が投票）のまま進む。
import { afterEach, describe, expect, it } from "vitest";
import { QUESTION_GROUP_STEP } from "../../contracts/flow-steps";
import type { ServerMessage } from "../../contracts/room-protocol";
import {
  getRoomRecipe,
  roomRecipeFlowSteps,
} from "../../contracts/room-recipes";
import {
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  startTimerForTest,
  type TestUser,
} from "../test-helpers";
import { getDecision } from "./decisions";
import { listBoardGroups } from "./groups";
import { insertNote } from "./notes";
import { getPhase } from "./phase-store";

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

async function waitFor<T extends ServerMessage["type"]>(
  socket: RoomSocket,
  type: T,
  matches: (message: Extract<ServerMessage, { type: T }>) => boolean = () =>
    true,
): Promise<Extract<ServerMessage, { type: T }>> {
  for (let i = 0; i < 60; i++) {
    const message = await Promise.race([
      socket.next(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`${type} が届きませんでした`)), 3000),
      ),
    ]);
    if (message.type === "error")
      throw new Error(`error: ${message.code} ${message.message}`);
    if (
      message.type === type &&
      matches(message as Extract<ServerMessage, { type: T }>)
    )
      return message as Extract<ServerMessage, { type: T }>;
  }
  throw new Error(`${type} が届きませんでした`);
}

const noteId = (n: number) =>
  `${String(n).repeat(8)}-0000-4000-8000-000000000000`;

// 問いのフェーズの共有（2-2）を終えた所まで進めた 2 人のルーム。問いは 1 人 2 枚ずつ出ている。
async function roomAfterQuestionSharing(arrange: boolean) {
  const owner = guest("はな");
  const member = guest("そら");
  const { roomId, inviteCode } = await createRoomAs(owner);
  await joinRoomAs(member, inviteCode);
  const a = await connectRoomAs(owner, roomId);
  const b = await connectRoomAs(member, roomId);
  sockets.push(a, b);
  await waitFor(a, "snapshot");
  await waitFor(b, "snapshot");
  if (arrange) {
    // 作った本人の開始待ちが、見本の並びを送る（features/room/logic/room-recipe.ts）。
    send(a, {
      type: "room:flow-steps",
      steps: roomRecipeFlowSteps(getRoomRecipe("thorough")),
      operationId: crypto.randomUUID(),
    });
    await waitFor(a, "room:flow-steps-changed");
    await waitFor(b, "room:flow-steps-changed");
  }
  send(a, { type: "start_phase" });
  await waitFor(a, "phase:updated");
  await waitFor(b, "phase:updated");
  await runInRoomDO(roomId, (_room, state) => {
    const sql = state.storage.sql;
    for (const [index, author] of [owner, member, owner, member].entries())
      insertNote(sql, {
        id: noteId(index + 1),
        author_id: author.sub,
        content: `問い${index + 1}`,
        visibility: "shared",
        color: "yellow",
        font_size: 14,
        // 1・2 枚目は寄せてあり（まとまりになる近さ）、3・4 枚目は離れている。
        x: index < 2 ? 100 + index * 40 : 100 + index * 900,
        y: 100,
        stack_order: index,
        phase: 2,
        excluded: false,
        created_at: "now",
        updated_at: "now",
      });
    sql.exec("UPDATE room_state SET phase = 'phase2-step2' WHERE id = 1");
  });
  return { roomId, owner, member, a, b };
}

async function advance(roomId: string, from: RoomSocket, peer: RoomSocket) {
  send(from, {
    type: "phase:next",
    ...(await currentPhaseExpectation(roomId)),
  });
  const [updated] = await Promise.all([
    waitFor(from, "phase:updated"),
    waitFor(peer, "phase:updated"),
  ]);
  // 進め方の案内を閉じてタイマーが動き出した所から、盤面を操作する。
  await startTimerForTest(roomId);
  return updated.phase;
}

// イチオシ！1 票と、いいね 3 票を使い切る。
async function castAllVotes(voter: RoomSocket, userId: string) {
  const votes = [
    { noteId: noteId(1), kind: "subjective" },
    { noteId: noteId(1), kind: "objective" },
    { noteId: noteId(2), kind: "objective" },
    { noteId: noteId(3), kind: "objective" },
  ];
  for (const [index, vote] of votes.entries())
    send(voter, {
      type: "note:vote-sticker:add",
      ...vote,
      stickerId: crypto.randomUUID(),
      x: 0.2 + index * 0.15,
      y: 0.5,
      operationId: crypto.randomUUID(),
    });
  await waitFor(
    voter,
    "member_vote_status",
    (message) => message.userId === userId && message.isComplete,
  );
}

describe("問いのフェーズにグループ化を持つ並びの進行", () => {
  it("2 人のルームで、共有 → グループ化（2-3）→ 投票（2-4）→ 決定（2-5）→ アイデアの順に進む", async () => {
    const { roomId, owner, member, a, b } =
      await roomAfterQuestionSharing(true);

    // 共有の次は、問いのグループ化。
    expect(await advance(roomId, a, b)).toEqual({
      kind: "step",
      phase: 2,
      step: 3,
      stepKind: "group",
      stepId: QUESTION_GROUP_STEP.id,
    });
    // 手でまとめたグループが、相手にも届く。
    const group = {
      id: crypto.randomUUID(),
      name: "似た問い",
      noteIds: [noteId(1), noteId(2)],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    send(b, { type: "group:create", group });
    const [created] = await Promise.all([
      waitFor(a, "group:updated", (message) => message.group.id === group.id),
      waitFor(b, "group:updated", (message) => message.group.id === group.id),
    ]);
    expect(created.group.noteIds).toEqual(group.noteIds);

    // グループ化の次は投票。グループはそのまま見える。
    expect(await advance(roomId, b, a)).toEqual({
      kind: "step",
      phase: 2,
      step: 4,
      stepKind: "vote",
      stepId: "2-3",
    });
    const groupsAtVote = await runInRoomDO(roomId, (_room, state) =>
      listBoardGroups(
        state.storage.sql,
        owner.sub,
        getPhase(state.storage.sql),
      ).map((item) => item.noteIds),
    );
    expect(groupsAtVote).toEqual([group.noteIds]);

    // 2 人とも票を使い切ると、予告を経て決定へ進む。
    await castAllVotes(a, owner.sub);
    await castAllVotes(b, member.sub);
    const decide = await waitFor(a, "phase:updated");
    expect(decide.phase).toEqual({
      kind: "step",
      phase: 2,
      step: 5,
      stepKind: "decide",
      stepId: "2-4",
    });
    await waitFor(b, "phase:updated");
    await startTimerForTest(roomId);

    // 問いを 1 つ決めて、アイデアのフェーズへ進む。
    send(b, { type: "note:decide", noteId: noteId(1) });
    await waitFor(a, "decision:updated");
    expect(await advance(roomId, a, b)).toMatchObject({
      phase: 3,
      step: 1,
      stepKind: "write",
      stepId: "3-1",
    });
    const decided = await runInRoomDO(roomId, (_room, state) =>
      getDecision(state.storage.sql, 2),
    );
    expect(decided).toMatchObject({ noteId: noteId(1) });
  });

  it("並びを送っていないルームは、今の並びのまま共有の次が投票（2-3）", async () => {
    const { roomId, a, b } = await roomAfterQuestionSharing(false);
    expect(await advance(roomId, a, b)).toEqual({
      kind: "step",
      phase: 2,
      step: 3,
    });
    // 位置の 2-3 は投票なので、AI のグループ分けの入口は答えない。
    const phase = await runInRoomDO(roomId, (room) => room.getPhase());
    expect(phase).toEqual({ kind: "step", phase: 2, step: 3 });
  });
});
