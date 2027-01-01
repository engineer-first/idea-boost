// 票は匿名で、投票中はほかの人の票が届かないことを、配信の中身で確かめる。
// 付箋と工程だけを直接用意し（共有を終えた盤面と同じ形）、投票・コメント・移動・進行は実際の WebSocket で行う。
import { afterEach, describe, expect, it } from "vitest";
import type { ServerMessage } from "../../contracts/room-protocol";
import { parseServerMessage } from "../../contracts/server-messages";
import {
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  startTimerForTest,
  type TestUser,
} from "../test-helpers";
import { insertNote } from "./notes";

type Received = { at: number; message: ServerMessage };
type Client = { socket: RoomSocket; received: Received[] };

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const noteId = (n: number) =>
  `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const guest = (name: string): TestUser => ({
  sub: crypto.randomUUID(),
  kind: "guest",
  email: null,
  name,
});

async function connect(user: TestUser, roomId: string): Promise<Client> {
  const socket = await connectRoomAs(user, roomId);
  const received: Received[] = [];
  socket.ws.addEventListener("message", (event) => {
    const message = parseServerMessage(event.data);
    if (message) received.push({ at: Date.now(), message });
  });
  sockets.push(socket);
  return { socket, received };
}

async function until<T extends ServerMessage["type"]>(
  client: Client,
  type: T,
  matches: (message: Extract<ServerMessage, { type: T }>) => boolean = () =>
    true,
): Promise<{ at: number; message: Extract<ServerMessage, { type: T }> }> {
  for (let i = 0; i < 300; i++) {
    const found = client.received.find(
      ({ message }) =>
        message.type === type &&
        matches(message as Extract<ServerMessage, { type: T }>),
    );
    if (found)
      return found as {
        at: number;
        message: Extract<ServerMessage, { type: T }>;
      };
    await sleep(10);
  }
  throw new Error(
    `${type} が届きませんでした: ${client.received.map((r) => r.message.type).join()}`,
  );
}

const send = (client: Client, message: Record<string, unknown>) =>
  client.socket.ws.send(JSON.stringify(message));

// つなぎ直した人が受け取る snapshot（接続の直後に届くので、待ち行列から読む）。
async function snapshotOnReconnect(user: TestUser, roomId: string) {
  const socket = await connectRoomAs(user, roomId);
  sockets.push(socket);
  return nextOfType(socket, "snapshot");
}

const BEFORE = "2026-12-01T00:00:00.000Z";

// 3 人のルームを、フェーズの投票の 1 つ前に置き、実際の「次のステップへ」で投票に入る。
async function votingRoom(phase: 1 | 2) {
  const [a, b, c] = [guest("見る人"), guest("はな"), guest("そら")];
  const { roomId, inviteCode } = await createRoomAs(a);
  await joinRoomAs(b, inviteCode);
  await joinRoomAs(c, inviteCode);
  const [ca, cb, cc] = [
    await connect(a, roomId),
    await connect(b, roomId),
    await connect(c, roomId),
  ];
  send(ca, { type: "start_phase" });
  await until(ca, "phase:updated");
  await runInRoomDO(roomId, (_room, state) => {
    for (let n = 1; n <= 5; n++)
      insertNote(state.storage.sql, {
        id: noteId(n),
        author_id: a.sub,
        content: `付箋${n}`,
        visibility: "shared",
        color: "yellow",
        font_size: 14,
        x: n * 400,
        y: 100,
        stack_order: n,
        phase,
        excluded: false,
        created_at: BEFORE,
        updated_at: BEFORE,
      });
    state.storage.sql.exec(
      "UPDATE room_state SET phase = ? WHERE id = 1",
      phase === 1 ? "phase1-step3" : "phase2-step2",
    );
  });
  for (const client of [ca, cb, cc]) client.received.length = 0;
  send(ca, { type: "phase:next", ...(await currentPhaseExpectation(roomId)) });
  for (const client of [ca, cb, cc]) await until(client, "phase:updated");
  await startTimerForTest(roomId);
  await sleep(50);
  for (const client of [ca, cb, cc]) client.received.length = 0;
  return { roomId, a, b, c, ca, cb, cc };
}

async function castVote(
  client: Client,
  n: number,
  kind: "subjective" | "objective",
) {
  const operationId = crypto.randomUUID();
  const stickerId = crypto.randomUUID();
  send(client, {
    type: "note:vote-sticker:add",
    noteId: noteId(n),
    stickerId,
    kind,
    x: 0.5,
    y: 0.5,
    operationId,
  });
  await until(client, "note:updated", (m) => m.operationId === operationId);
  await sleep(80);
  return stickerId;
}

const updatedAtOf = (notes: readonly { id: string; updatedAt: string }[]) =>
  notes.map((note) => note.updatedAt);

describe("投票は匿名のまま届く", () => {
  it("投票しても付箋の更新時刻は変わらず、投票中のつなぎ直し・コメント・結果のどれにも表れない", async () => {
    const { roomId, a, ca, cb } = await votingRoom(1);
    await castVote(cb, 1, "subjective");
    await castVote(cb, 2, "objective");
    await castVote(cb, 2, "objective");
    await castVote(cb, 4, "objective");
    await until(ca, "member_vote_status");
    expect(ca.received.some((r) => r.message.type === "note:updated")).toBe(
      false,
    );
    const during = await snapshotOnReconnect(a, roomId);
    expect(updatedAtOf(during.notes)).toEqual(Array(5).fill(BEFORE));

    send(ca, {
      type: "note:comment:add",
      noteId: noteId(4),
      commentId: crypto.randomUUID(),
      body: "補足",
    });
    const commented = await until(ca, "note:updated");
    expect(commented.message.note.updatedAt).toBe(BEFORE);

    await sleep(5);
    const advancedAt = new Date().toISOString();
    send(ca, {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    });
    const { message: result } = await until(
      ca,
      "snapshot",
      (m) => m.phase.kind === "step" && m.phase.step === 5,
    );
    expect(
      result.notes.find((n) => n.id === noteId(2))?.dotVotes.objective.count,
    ).toBe(2);
    // 結果へ進むときの並べ直しは進めた時刻になる。投票した時刻は残らない。
    expect(
      updatedAtOf(result.notes).filter(
        (updatedAt) => updatedAt !== BEFORE && updatedAt < advancedAt,
      ),
    ).toEqual([]);
  });

  it("結果のシールは、貼った順と関係のない決まった順で届く", async () => {
    const { roomId, ca, cb, cc } = await votingRoom(1);
    const placed: string[] = [];
    for (const client of [cb, ca, cc])
      for (let i = 0; i < 3; i++)
        placed.push(await castVote(client, 1, "objective"));
    send(ca, {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    });
    const { message: result } = await until(
      ca,
      "snapshot",
      (m) => m.phase.kind === "step" && m.phase.step === 5,
    );
    expect(
      result.notes
        .find((n) => n.id === noteId(1))
        ?.dotVoteStickers.map((sticker) => sticker.id),
    ).toEqual([...placed].sort());
  });

  it("投票を終えた人の数が変わらない票では、ほかの人に何も届かない", async () => {
    const { ca, cb } = await votingRoom(1);
    await castVote(cb, 1, "objective");
    await castVote(cb, 2, "objective");
    expect(ca.received.map((r) => r.message.type)).toEqual([]);
  });

  it.each(["離す", "取り消す", "カーソルを外す", "切断する"])(
    "問いの投票中に付箋を動かして%sまで、動かしている人は届かない",
    async (ending) => {
      const { roomId, b, ca, cb } = await votingRoom(2);
      const operationId = crypto.randomUUID();
      send(cb, {
        type: "note:move:start",
        operationId,
        expectedPhaseRevision: (await currentPhaseExpectation(roomId))
          .expectedRevision,
        expectedGroupRevision: 0,
        expectedMapRevision: 0,
        coordinateSpace: "canvas",
        targets: [
          { noteId: noteId(1), positionRevision: 0, visibilityRevision: 0 },
        ],
      });
      await until(cb, "note:move:result", (m) => m.status === "active");
      send(cb, {
        type: "note:move:preview",
        operationId,
        delta: { x: 30, y: 0 },
      });
      const preview = await until(ca, "notes:move-preview");
      expect(preview.message.positions[0]?.noteId).toBe(noteId(1));
      if (ending === "離す")
        send(cb, {
          type: "note:move:commit",
          operationId,
          delta: { x: 30, y: 0 },
        });
      else if (ending === "取り消す")
        send(cb, { type: "note:move:cancel", operationId });
      else if (ending === "カーソルを外す") send(cb, { type: "cursor:leave" });
      else cb.socket.close();
      await until(ca, "notes:move-ended");
      await sleep(100);
      // 在室の一覧は、だれが動かしたかを表さない。
      const told = ca.received.filter(
        ({ message }) => message.type !== "phase:progress",
      );
      expect(JSON.stringify(told)).not.toContain(b.sub);
    },
  );

  it("付箋を動かしている間に決定へ進んでも、動かしていた人は届かない", async () => {
    const { roomId, b, ca, cb } = await votingRoom(2);
    const operationId = crypto.randomUUID();
    send(cb, {
      type: "note:move:start",
      operationId,
      expectedPhaseRevision: (await currentPhaseExpectation(roomId))
        .expectedRevision,
      expectedGroupRevision: 0,
      expectedMapRevision: 0,
      coordinateSpace: "canvas",
      targets: [
        { noteId: noteId(1), positionRevision: 0, visibilityRevision: 0 },
      ],
    });
    await until(cb, "note:move:result", (m) => m.status === "active");
    send(cb, {
      type: "note:move:preview",
      operationId,
      delta: { x: 30, y: 0 },
    });
    await until(ca, "notes:move-preview");
    send(ca, {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    });
    await until(ca, "notes:move-ended");
    await sleep(100);
    const told = ca.received.filter(({ message }) =>
      [
        "notes:move-preview",
        "notes:move-ended",
        "cursor:drag-ended",
        "cursor:left",
      ].includes(message.type),
    );
    expect(JSON.stringify(told)).not.toContain(b.sub);
    expect(told.map(({ message }) => message.type)).toContain(
      "notes:move-ended",
    );
  });
});
