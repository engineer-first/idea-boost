import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import {
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  elapseAdvanceNoticeForTest,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  startTimerForTest,
} from "../test-helpers";
import { getSharingState } from "./sharing-state";

// 接続中が 1 人のルームの共有（ADR 0037 の 1 人の例外）。発表なしで書いた付箋を盤面へ出す。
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
const DELIVER = { notices: "deliver" } as const;
const PERSONAL: RoomPhase = { kind: "step", phase: 1, step: 1 } as RoomPhase;
const SHARING: RoomPhase = { kind: "step", phase: 1, step: 2 } as RoomPhase;

async function setup(withMember: boolean): Promise<string> {
  const room = await createRoomAs(host);
  if (withMember) await joinRoomAs(member, room.inviteCode);
  await env.ROOM_DO.get(env.ROOM_DO.idFromName(room.roomId)).setPhase(
    PERSONAL,
    host.sub,
  );
  await startTimerForTest(room.roomId);
  await runInRoomDO(room.roomId, (_room, state) => {
    for (const [author, content] of [
      [host.sub, "一つ目"],
      [host.sub, "二つ目"],
      [host.sub, "  "],
      ...(withMember ? [[member.sub, "参加者の案"]] : []),
    ])
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,?,'private','yellow',0,0,1,'now','now')",
        crypto.randomUUID(),
        author,
        content,
      );
  });
  return room.roomId;
}

async function advance(socket: RoomSocket, roomId: string): Promise<void> {
  socket.ws.send(
    JSON.stringify({
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    }),
  );
  await nextOfType(socket, "phase:notice");
  await elapseAdvanceNoticeForTest(roomId);
  expect((await nextOfType(socket, "phase:updated")).phase).toEqual(SHARING);
}

function notesOf(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    state.storage.sql
      .exec<{ content: string; visibility: string; x: number; y: number }>(
        "SELECT content, visibility, x, y FROM notes WHERE TRIM(content) <> '' ORDER BY content",
      )
      .toArray(),
  );
}

describe("接続中が 1 人のルームの共有", () => {
  it("共有に入ると、書いた付箋を発表なしで重ねずに盤面へ出し、すぐ次へ進める", async () => {
    const roomId = await setup(false);
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await advance(a, roomId);
      const notes = await notesOf(roomId);
      expect(notes.map((note) => note.visibility)).toEqual([
        "shared",
        "shared",
      ]);
      expect(new Set(notes.map((note) => `${note.x},${note.y}`)).size).toBe(2);
      const sharing = await runInRoomDO(roomId, (_room, state) =>
        getSharingState(state.storage.sql),
      );
      expect(sharing?.status).toBe("complete");
      a.ws.send(
        JSON.stringify({
          type: "phase:next",
          ...(await currentPhaseExpectation(roomId)),
        }),
      );
      expect((await nextOfType(a, "phase:notice")).notice).not.toBeNull();
    } finally {
      a.close();
    }
  });

  it("2 人が接続しているルームは今までどおり、発表の順番で出す", async () => {
    const roomId = await setup(true);
    const a = await connectRoomAs(host, roomId, DELIVER);
    await a.next();
    const b = await connectRoomAs(member, roomId, DELIVER);
    await b.next();
    try {
      await advance(a, roomId);
      const notes = await notesOf(roomId);
      expect(notes.every((note) => note.visibility === "private")).toBe(true);
      const sharing = await runInRoomDO(roomId, (_room, state) =>
        getSharingState(state.storage.sql),
      );
      expect(sharing?.status).toBe("active");
    } finally {
      a.close();
      b.close();
    }
  });

  it("参加者が 2 人いれば、接続が 1 人でも今までどおり発表の順番で出す", async () => {
    const roomId = await setup(true);
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await advance(a, roomId);
      const notes = await notesOf(roomId);
      expect(notes.every((note) => note.visibility === "private")).toBe(true);
    } finally {
      a.close();
    }
  });
});
