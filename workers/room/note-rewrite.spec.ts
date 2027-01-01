// 板に出した付箋・吹き出しの中身の書き換え。誰が・どの段階まで直せるかと、AI の文の履歴。
// フリーボードは板にいる人なら誰の付箋でも直せ、後から確定したほうが勝つ。票が入った付箋・
// 決めた付箋は直せない。本流は書いた本人だけが、評価（投票・2 軸・決定）が始まる前まで直せる。
import { afterEach, describe, expect, it } from "vitest";
import { buildPhaseStep } from "../../contracts/phase.fixture";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  startTimerForTest,
  type TestUser,
} from "../test-helpers";
import { setDecision } from "./decisions";
import { deleteNote } from "./notes";
import { savePhase } from "./phase-store";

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
type Message = { type: string } & Record<string, unknown>;
type WireNote = {
  id: string;
  content: string;
  contentRevision: number;
  contentLocked?: true;
};
async function replyOf(socket: RoomSocket, type: string): Promise<Message> {
  for (let i = 0; i < 30; i++) {
    const message = (await Promise.race([
      socket.next(),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`${type} が届きませんでした。`)),
          2000,
        ),
      ),
    ])) as Message;
    if (message.type === type) return message;
  }
  throw new Error(`${type} が届きませんでした。`);
}

async function setup(mode: "flow" | "free") {
  const owner = guest("はな");
  const peer = guest("たろう");
  const { roomId, inviteCode } = await createRoomAs(owner);
  await joinRoomAs(peer, inviteCode);
  const a = await connectRoomAs(owner, roomId);
  const b = await connectRoomAs(peer, roomId);
  sockets.push(a, b);
  await a.next();
  await b.next();
  if (mode === "free") {
    send(a, {
      type: "room:board-mode",
      boardMode: "free",
      operationId: crypto.randomUUID(),
    });
    await replyOf(b, "room:board-mode-changed");
  }
  send(a, { type: "start_phase" });
  await replyOf(a, "phase:updated");
  await replyOf(b, "phase:updated");
  return { roomId, owner, peer, a, b };
}

async function writeNote(
  socket: RoomSocket,
  others: RoomSocket[],
  content: string,
): Promise<WireNote> {
  send(socket, {
    type: "note:create",
    content,
    operationId: crypto.randomUUID(),
  });
  const created = await replyOf(socket, "note:inserted");
  for (const other of others) await replyOf(other, "note:inserted");
  return created.note as WireNote;
}

async function phaseRevisionOf(roomId: string): Promise<number> {
  return runInRoomDO(roomId, (_room, state) =>
    Number(
      state.storage.sql
        .exec("SELECT phase_revision FROM room_state WHERE id = 1")
        .one().phase_revision,
    ),
  );
}

async function rewrite(
  socket: RoomSocket,
  roomId: string,
  note: WireNote,
  content: string,
  expectedContentRevision = note.contentRevision,
): Promise<string> {
  const operationId = crypto.randomUUID();
  send(socket, {
    type: "note:update-content",
    noteId: note.id,
    content,
    operationId,
    expectedContentRevision,
    expectedPhaseRevision: await phaseRevisionOf(roomId),
  });
  return operationId;
}

async function makeAiAuthored(roomId: string, noteId: string) {
  await runInRoomDO(roomId, (_room, state) => {
    const sql = state.storage.sql;
    const seatId = crypto.randomUUID();
    sql.exec(
      "INSERT INTO ai_seats (seat_id, owner_user_id, via, created_at) VALUES (?1, ?2, 'member', ?3)",
      seatId,
      crypto.randomUUID(),
      Date.now(),
    );
    sql.exec("UPDATE notes SET author_id = ?1 WHERE id = ?2", seatId, noteId);
  });
}

async function historyCount(roomId: string): Promise<number> {
  return runInRoomDO(roomId, (_room, state) =>
    Number(
      state.storage.sql
        .exec("SELECT COUNT(*) AS n FROM note_content_history")
        .one().n,
    ),
  );
}

describe("フリーボードの書き換え", () => {
  it("板にいる人なら、ほかの人が書いた付箋も直せて、全員の板に届く", async () => {
    const { roomId, a, b } = await setup("free");
    const note = await writeNote(a, [b], "文化祭");
    const operationId = await rewrite(b, roomId, note, "文化祭の出し物");
    expect(await replyOf(b, "note:content-saved")).toMatchObject({
      operationId,
      noteId: note.id,
    });
    expect((await replyOf(a, "note:updated")).note).toMatchObject({
      id: note.id,
      content: "文化祭の出し物",
    });
  });

  it("二人がほぼ同時に確定したら、後から確定したほうが勝つ", async () => {
    const { roomId, a, b } = await setup("free");
    const note = await writeNote(a, [b], "最初");
    await rewrite(a, roomId, note, "はなの案");
    await replyOf(a, "note:content-saved");
    // たろうはまだ「最初」の版を見ていたが、後から確定した。
    await rewrite(b, roomId, note, "たろうの案", note.contentRevision);
    expect(await replyOf(b, "note:content-saved")).toMatchObject({
      noteId: note.id,
    });
    const content = await runInRoomDO(roomId, (_room, state) =>
      String(
        state.storage.sql
          .exec("SELECT content FROM notes WHERE id = ?1", note.id)
          .one().content,
      ),
    );
    expect(content).toBe("たろうの案");
  });

  it("票が入った付箋は直せず、付箋に直せない印が付く", async () => {
    const { roomId, a, b } = await setup("free");
    const note = await writeNote(a, [b], "焼きそば");
    send(b, {
      type: "note:vote-sticker:add",
      noteId: note.id,
      stickerId: crypto.randomUUID(),
      kind: "subjective",
      x: 0.5,
      y: 0.5,
    });
    const voted = (await replyOf(b, "note:updated")).note as WireNote;
    expect(voted.contentLocked).toBe(true);
    const operationId = await rewrite(a, roomId, note, "たこ焼き");
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
  });

  it("AI が書いた付箋を人が直すと、直す前の本文を履歴に残す", async () => {
    const { roomId, a, b } = await setup("free");
    const note = await writeNote(a, [b], "AI の案");
    const seatId = crypto.randomUUID();
    await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      sql.exec(
        "INSERT INTO ai_seats (seat_id, owner_user_id, via, created_at) VALUES (?1, ?2, 'member', ?3)",
        seatId,
        crypto.randomUUID(),
        Date.now(),
      );
      sql.exec(
        "UPDATE notes SET author_id = ?1 WHERE id = ?2",
        seatId,
        note.id,
      );
    });
    await rewrite(b, roomId, note, "人が直した案");
    await replyOf(b, "note:content-saved");
    await rewrite(b, roomId, { ...note, contentRevision: 1 }, "もう一度直した");
    await replyOf(b, "note:content-saved");
    const history = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql
        .exec(
          "SELECT content, replaced_at FROM note_content_history WHERE note_id = ?1 ORDER BY replaced_at, rowid",
          note.id,
        )
        .toArray(),
    );
    expect(history.map((row) => row.content)).toEqual([
      "AI の案",
      "人が直した案",
    ]);
    expect(Number(history[0]?.replaced_at)).toBeGreaterThan(0);
  });

  it("決めた付箋は直せない", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const note = await writeNote(a, [b], "焼きそば");
    await runInRoomDO(roomId, (_room, state) => {
      setDecision(state.storage.sql, 3, note.id, owner.sub, note.content);
    });
    const operationId = await rewrite(b, roomId, note, "たこ焼き");
    expect(await replyOf(b, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
  });

  it("付箋を消すと、AI の文の履歴も一緒に消える", async () => {
    const { roomId, a, b } = await setup("free");
    const note = await writeNote(a, [b], "AI の案");
    await makeAiAuthored(roomId, note.id);
    await rewrite(b, roomId, note, "人が直した案");
    await replyOf(b, "note:content-saved");
    expect(await historyCount(roomId)).toBe(1);
    await runInRoomDO(roomId, (_room, state) => {
      deleteNote(state.storage.sql, note.id);
    });
    expect(await historyCount(roomId)).toBe(0);
  });

  it("人が書いた付箋の書き換えは履歴に残さない", async () => {
    const { roomId, a, b } = await setup("free");
    const note = await writeNote(a, [b], "人の案");
    await rewrite(b, roomId, note, "直した");
    await replyOf(b, "note:content-saved");
    const count = await runInRoomDO(roomId, (_room, state) =>
      Number(
        state.storage.sql
          .exec("SELECT COUNT(*) AS n FROM note_content_history")
          .one().n,
      ),
    );
    expect(count).toBe(0);
  });
});

describe("本流の書き換え", () => {
  async function historyRows(
    roomId: string,
    rows: { step: number; action: string | null }[],
  ) {
    await runInRoomDO(roomId, (_room, state) => {
      let at = Date.now() - 10_000;
      for (const row of rows) {
        at += 1_000;
        state.storage.sql.exec(
          "INSERT INTO progress_history(id, phase_json, entered_at, exited_at, save_status, action) VALUES (?1, ?2, ?3, ?3, 'saved', ?4)",
          crypto.randomUUID(),
          JSON.stringify(buildPhaseStep(row.step, 1)),
          at,
          row.action,
        );
      }
    });
  }

  async function sharedNote(
    roomId: string,
    authorId: string,
    content: string,
    visibility: "shared" | "private" = "shared",
  ) {
    const id = crypto.randomUUID();
    await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      savePhase(sql, buildPhaseStep(2, 1));
      const now = new Date(Date.now() - 60_000).toISOString();
      sql.exec(
        "INSERT INTO notes (id, author_id, content, visibility, color, x, y, phase, created_at, updated_at) VALUES (?1, ?2, ?3, ?5, 'yellow', 0, 0, 1, ?4, ?4)",
        id,
        authorId,
        content,
        now,
        visibility,
      );
    });
    await startTimerForTest(roomId);
    return { id, content, contentRevision: 0 } satisfies WireNote;
  }

  it("共有した付箋は、書いた本人だけが直せる", async () => {
    const { roomId, owner, a, b } = await setup("flow");
    const note = await sharedNote(roomId, owner.sub, "通学が遠い");
    const refused = await rewrite(b, roomId, note, "ほかの人の書き換え");
    expect(await replyOf(b, "error")).toMatchObject({
      code: "forbidden",
      operationId: refused,
    });
    await rewrite(a, roomId, note, "通学に 1 時間かかる");
    expect(await replyOf(a, "note:content-saved")).toMatchObject({
      noteId: note.id,
    });
  });

  it("AI が書いた共有付箋は、ほかの人も直せる", async () => {
    const { roomId, b } = await setup("flow");
    const note = await sharedNote(roomId, crypto.randomUUID(), "AI の案");
    await makeAiAuthored(roomId, note.id);
    await rewrite(b, roomId, note, "人が直した案");
    expect(await replyOf(b, "note:content-saved")).toMatchObject({
      noteId: note.id,
    });
  });

  it("評価のステップを戻すで抜けた後は、また直せる", async () => {
    const { roomId, owner, a } = await setup("flow");
    const note = await sharedNote(roomId, owner.sub, "通学が遠い");
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO progress_history(id, phase_json, entered_at, exited_at, save_status, action) VALUES (?1, ?2, ?3, ?3, 'saved', 'rollback')",
        crypto.randomUUID(),
        JSON.stringify(buildPhaseStep(4, 1)),
        Date.now() - 1_000,
      );
    });
    await rewrite(a, roomId, note, "通学に 1 時間かかる");
    expect(await replyOf(a, "note:content-saved")).toMatchObject({
      noteId: note.id,
    });
  });

  it("そのフェーズの評価が始まった後は、共有に戻っても直せない", async () => {
    const { roomId, owner, a } = await setup("flow");
    const note = await sharedNote(roomId, owner.sub, "通学が遠い");
    // 投票のステップに入った記録を残してから、共有のステップへ戻す。
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO progress_history(id, phase_json, entered_at, exited_at, save_status) VALUES (?1, ?2, ?3, ?3, 'saved')",
        crypto.randomUUID(),
        JSON.stringify(buildPhaseStep(4, 1)),
        Date.now() - 1_000,
      );
    });
    const operationId = await rewrite(a, roomId, note, "直したい");
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
  });

  it("評価へ進んでから 2 回戻して評価より前へ帰ったら、また直せる", async () => {
    const { roomId, owner, a } = await setup("flow");
    const note = await sharedNote(roomId, owner.sub, "通学が遠い");
    // 2（共有）→ 4（投票）→ 5 と進み、5 から 4 へ、4 から 2 へ戻した記録。
    await historyRows(roomId, [
      { step: 2, action: "next" },
      { step: 4, action: "next" },
      { step: 5, action: "rollback" },
      { step: 4, action: "rollback" },
    ]);
    await rewrite(a, roomId, note, "通学に 1 時間かかる");
    expect(await replyOf(a, "note:content-saved")).toMatchObject({
      noteId: note.id,
    });
  });

  it("共有していないマイ付箋は、評価の後でも本人が直せる", async () => {
    const { roomId, owner, a } = await setup("flow");
    const note = await sharedNote(roomId, owner.sub, "まだ出さない", "private");
    await historyRows(roomId, [{ step: 4, action: "next" }]);
    await rewrite(a, roomId, note, "あとで出す");
    expect(await replyOf(a, "note:content-saved")).toMatchObject({
      noteId: note.id,
    });
  });
});
