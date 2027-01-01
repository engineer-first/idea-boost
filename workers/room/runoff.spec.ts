import { describe, expect, it } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import type { ProtocolNote } from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  elapseAdvanceNoticeForTest,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  startTimerForTest,
} from "../test-helpers";
import { getPhase, getPhaseRevision } from "./phase-store";

// 決選投票（phase:runoff）。選んだ付箋だけで投票し直す前に、次のステップへ進むときと
// 同じ予告を出し、「まって！」で止められる。前の回の票の数は消さずに残す。

const host = {
  sub: "11111111-1111-4111-8111-111111111111",
  name: "ホスト",
  email: "host@example.test",
};
const member = {
  sub: "22222222-2222-4222-8222-222222222222",
  name: "参加者",
  email: "member@example.test",
};
const outsider = {
  sub: "99999999-9999-4999-8999-999999999999",
  name: "部外者",
  email: "outsider@example.test",
};

const RESULT: RoomPhase = { kind: "step", phase: 1, step: 5 };
const VOTING: RoomPhase = { kind: "step", phase: 1, step: 4 };
const DELIVER = { notices: "deliver" } as const;

const votedA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const votedB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const plain = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const excluded = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
const draft = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5";
const otherPhase = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6";

async function setup(): Promise<{
  roomId: string;
  a: RoomSocket;
  b: RoomSocket;
  close: () => void;
}> {
  const room = await createRoomAs(host);
  await joinRoomAs(member, room.inviteCode);
  await runInRoomDO(room.roomId, async (instance, state) => {
    await instance.setPhase(RESULT, host.sub);
    const sql = state.storage.sql;
    for (const [id, visibility, isExcluded, phase] of [
      [votedA, "shared", 0, 1],
      [votedB, "shared", 0, 1],
      [plain, "shared", 0, 1],
      [excluded, "shared", 1, 1],
      [draft, "private", 0, 1],
      [otherPhase, "shared", 0, 2],
    ] as const)
      sql.exec(
        "INSERT INTO notes (id, author_id, content, visibility, color, x, y, created_at, updated_at, phase, excluded) VALUES (?1, ?2, ?1, ?3, 'yellow', 0, 0, 'now', 'now', ?4, ?5)",
        id,
        host.sub,
        visibility,
        phase,
        isExcluded,
      );
    // 前の回の票：votedA に主観 2・客観 1、votedB に客観 3。
    for (const [noteId, kind, count] of [
      [votedA, "subjective", 2],
      [votedA, "objective", 1],
      [votedB, "objective", 3],
    ] as const)
      for (let i = 0; i < count; i++)
        sql.exec(
          "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,?,0.2,0.3,'now')",
          crypto.randomUUID(),
          noteId,
          i % 2 === 0 ? host.sub : member.sub,
          kind,
        );
  });
  await startTimerForTest(room.roomId);
  const a = await connectRoomAs(host, room.roomId, DELIVER);
  await a.next();
  const b = await connectRoomAs(member, room.roomId, DELIVER);
  await b.next();
  return {
    roomId: room.roomId,
    a,
    b,
    close: () => {
      a.close();
      b.close();
    },
  };
}

function revisionOf(roomId: string): Promise<number> {
  return runInRoomDO(roomId, (_room, state) =>
    getPhaseRevision(state.storage.sql),
  );
}

function phaseOf(roomId: string): Promise<RoomPhase> {
  return runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql));
}

async function sendRunoff(
  socket: RoomSocket,
  roomId: string,
  candidateNoteIds: string[],
  overrides: Record<string, unknown> = {},
): Promise<void> {
  socket.ws.send(
    JSON.stringify({
      type: "phase:runoff",
      expectedPhase: RESULT,
      expectedRevision: await revisionOf(roomId),
      candidateNoteIds,
      ...overrides,
    }),
  );
}

function excludedById(roomId: string): Promise<Record<string, boolean>> {
  return runInRoomDO(roomId, (_room, state) =>
    Object.fromEntries(
      state.storage.sql
        .exec("SELECT id, excluded FROM notes WHERE phase = 1")
        .toArray()
        .map((row) => [String(row.id), Number(row.excluded) === 1]),
    ),
  );
}

describe("決選投票", () => {
  it("押すと工程を変えずに、決選投票の印のある予告を全員へ配る", async () => {
    const room = await setup();
    try {
      await sendRunoff(room.a, room.roomId, [votedA, votedB]);
      for (const socket of [room.a, room.b])
        expect((await nextOfType(socket, "phase:notice")).notice).toMatchObject(
          {
            trigger: "member",
            initiatorUserId: host.sub,
            runoff: true,
          },
        );
      expect(await phaseOf(room.roomId)).toEqual(RESULT);
    } finally {
      room.close();
    }
  });

  it("予告の時間が過ぎると、選んだ付箋だけを候補にして投票へ戻り、前の票の数を残す", async () => {
    const room = await setup();
    try {
      await sendRunoff(room.a, room.roomId, [votedA, excluded]);
      await nextOfType(room.a, "phase:notice");
      await elapseAdvanceNoticeForTest(room.roomId);
      for (const socket of [room.a, room.b])
        expect(await nextOfType(socket, "phase:updated")).toMatchObject({
          phase: VOTING,
        });
      // 選んだ除外済みの付箋は戻り、選ばなかった付箋は除外される。下書きとほかのフェーズは触らない。
      expect(await excludedById(room.roomId)).toEqual({
        [votedA]: false,
        [votedB]: true,
        [plain]: true,
        [excluded]: false,
        [draft]: false,
      });
      const reconnect = await connectRoomAs(member, room.roomId);
      const snapshot = await reconnect.next();
      reconnect.close();
      if (snapshot.type !== "snapshot") throw new Error("snapshot ではない");
      const byId = new Map<string, ProtocolNote>(
        snapshot.notes.map((note) => [note.id, note]),
      );
      // 前の回の票の数は、決選投票の投票中も全員に見える。今回の票は空から始まる。
      expect(byId.get(votedA)?.previousVotes).toEqual({
        subjective: 2,
        objective: 1,
      });
      expect(byId.get(votedB)?.previousVotes).toEqual({
        subjective: 0,
        objective: 3,
      });
      expect(byId.get(plain)?.previousVotes).toBeUndefined();
      expect(byId.get(votedA)?.dotVoteStickers).toEqual([]);
      expect(byId.get(votedA)?.dotVotes.subjective.ownCount).toBe(0);
    } finally {
      room.close();
    }
  });

  it("「まって！」で止めると工程も付箋も票も変えない", async () => {
    const room = await setup();
    try {
      await sendRunoff(room.a, room.roomId, [votedA, votedB]);
      const started = await nextOfType(room.b, "phase:notice");
      await nextOfType(room.a, "phase:notice");
      room.b.ws.send(
        JSON.stringify({
          type: "phase:hold",
          noticeId: started.notice?.noticeId,
        }),
      );
      for (const socket of [room.a, room.b])
        expect(await nextOfType(socket, "phase:notice")).toMatchObject({
          notice: null,
          reason: "held",
        });
      await elapseAdvanceNoticeForTest(room.roomId);
      expect(await phaseOf(room.roomId)).toEqual(RESULT);
      expect((await excludedById(room.roomId))[plain]).toBe(false);
      expect(
        await runInRoomDO(room.roomId, (_room, state) => [
          state.storage.sql
            .exec("SELECT COUNT(*) AS count FROM note_vote_stickers")
            .one().count,
          state.storage.sql
            .exec("SELECT COUNT(*) AS count FROM runoff_candidates")
            .one().count,
        ]),
      ).toEqual([6, 0]);
    } finally {
      room.close();
    }
  });

  it("予告の間に決定が確定したら、決選投票の予告を取り消す", async () => {
    const room = await setup();
    try {
      await sendRunoff(room.a, room.roomId, [votedA, votedB]);
      await nextOfType(room.a, "phase:notice");
      await nextOfType(room.b, "phase:notice");
      room.b.ws.send(JSON.stringify({ type: "note:decide", noteId: votedA }));
      expect(await nextOfType(room.a, "phase:notice")).toMatchObject({
        notice: null,
        reason: "unmet",
      });
      await elapseAdvanceNoticeForTest(room.roomId);
      expect(await phaseOf(room.roomId)).toEqual(RESULT);
    } finally {
      room.close();
    }
  });

  it("予告の間に候補の付箋が共有でなくなったら、時間が過ぎても投票へ戻らず何も変えない", async () => {
    const room = await setup();
    try {
      await sendRunoff(room.a, room.roomId, [votedA, votedB]);
      await nextOfType(room.a, "phase:notice");
      await runInRoomDO(room.roomId, (_room, state) => {
        state.storage.sql.exec(
          "UPDATE notes SET visibility = 'private' WHERE id = ?1",
          votedB,
        );
      });
      await elapseAdvanceNoticeForTest(room.roomId);
      expect(await phaseOf(room.roomId)).toEqual(RESULT);
      expect((await excludedById(room.roomId))[plain]).toBe(false);
      expect(
        await runInRoomDO(room.roomId, (_room, state) => [
          state.storage.sql
            .exec("SELECT COUNT(*) AS count FROM note_vote_stickers")
            .one().count,
          state.storage.sql
            .exec("SELECT COUNT(*) AS count FROM note_previous_votes")
            .one().count,
        ]),
      ).toEqual([6, 0]);
    } finally {
      room.close();
    }
  });

  it("前の票は共有の付箋の分だけ残し、共有していない付箋の票の数は残さない", async () => {
    const room = await setup();
    try {
      await runInRoomDO(room.roomId, (_room, state) => {
        state.storage.sql.exec(
          "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,'objective',0.2,0.3,'now')",
          crypto.randomUUID(),
          draft,
          host.sub,
        );
      });
      await sendRunoff(room.a, room.roomId, [votedA, votedB]);
      await nextOfType(room.a, "phase:notice");
      await elapseAdvanceNoticeForTest(room.roomId);
      await nextOfType(room.a, "phase:updated");
      expect(
        await runInRoomDO(room.roomId, (_room, state) =>
          state.storage.sql
            .exec("SELECT note_id FROM note_previous_votes ORDER BY note_id")
            .toArray()
            .map((row) => String(row.note_id)),
        ),
      ).toEqual([votedA, votedB]);
    } finally {
      room.close();
    }
  });

  it.each([
    { name: "ほかのフェーズの付箋", ids: [votedA, otherPhase] },
    { name: "共有していない付箋", ids: [votedA, draft] },
    {
      name: "ない付箋",
      ids: [votedA, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
    },
  ])("$name を候補に入れた要求は拒否する", async ({ ids }) => {
    const room = await setup();
    try {
      await sendRunoff(room.a, room.roomId, ids);
      expect(await nextOfType(room.a, "error")).toMatchObject({
        code: "forbidden",
      });
      expect(
        await runInRoomDO(
          room.roomId,
          (_room, state) =>
            state.storage.sql
              .exec("SELECT COUNT(*) AS count FROM advance_notice")
              .one().count,
        ),
      ).toBe(0);
    } finally {
      room.close();
    }
  });

  it("決定の後・古い revision・予告の最中の要求は拒否する", async () => {
    const room = await setup();
    try {
      await sendRunoff(room.a, room.roomId, [votedA, votedB], {
        expectedRevision: 0,
      });
      expect(await nextOfType(room.a, "error")).toMatchObject({
        code: "forbidden",
      });
      await sendRunoff(room.a, room.roomId, [votedA, votedB]);
      await nextOfType(room.a, "phase:notice");
      await sendRunoff(room.b, room.roomId, [votedA, plain]);
      expect(await nextOfType(room.b, "error")).toMatchObject({
        code: "forbidden",
      });
      room.a.ws.send(JSON.stringify({ type: "note:decide", noteId: votedB }));
      await nextOfType(room.a, "decision:updated");
      await sendRunoff(room.a, room.roomId, [votedA, votedB]);
      expect(await nextOfType(room.a, "error")).toMatchObject({
        code: "forbidden",
      });
    } finally {
      room.close();
    }
  });

  it("投票のステップでは決選投票を始められない", async () => {
    const room = await setup();
    try {
      await runInRoomDO(room.roomId, async (instance) => {
        await instance.setPhase(VOTING, host.sub);
      });
      room.a.ws.send(
        JSON.stringify({
          type: "phase:runoff",
          expectedPhase: VOTING,
          expectedRevision: await revisionOf(room.roomId),
          candidateNoteIds: [votedA, votedB],
        }),
      );
      expect(await nextOfType(room.a, "error")).toMatchObject({
        code: "forbidden",
      });
    } finally {
      room.close();
    }
  });

  it("ルームの外の人は決選投票の WebSocket に入れない", async () => {
    const room = await setup();
    try {
      await expect(connectRoomAs(outsider, room.roomId)).rejects.toThrow();
    } finally {
      room.close();
    }
  });
});
