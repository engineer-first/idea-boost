// フリーボード。開始待ちで中の参加者なら誰でも「流れに沿って」と「フリーボード」を選べ、
// フリーボードで始めると、書いた付箋はすぐ全員の板に出て、置き場所はアプリが決める。
import { afterEach, describe, expect, it } from "vitest";
import { NOTE_HEIGHT, NOTE_WIDTH } from "../../contracts/board";
import { FREE_BOARD_NOTE_LIMIT } from "../../contracts/free-board-placement";
import {
  connectRoomAs,
  createRoomAs,
  endTimerForTest,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { findNote } from "./notes";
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

function chooseMode(socket: RoomSocket, boardMode: unknown) {
  const operationId = crypto.randomUUID();
  send(socket, { type: "room:board-mode", boardMode, operationId });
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

// 指定の付箋の note:updated が届くまで読み進める（貼り替えは元と先の両方が届く）。
async function updateOf(socket: RoomSocket, noteId: string) {
  for (let i = 0; i < 10; i++) {
    const message = (await replyOf(socket, "note:updated")) as {
      note: { id: string };
    };
    if (message.note.id === noteId) return message.note;
  }
  throw new Error(`${noteId} の note:updated が届きませんでした。`);
}

function phaseRevision(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    Number(
      state.storage.sql
        .exec("SELECT phase_revision FROM room_state WHERE id=1")
        .one().phase_revision,
    ),
  );
}

async function startFree() {
  const room = await setup();
  chooseMode(room.b, "free");
  await replyOf(room.a, "room:board-mode-changed");
  await replyOf(room.b, "room:board-mode-changed");
  send(room.a, { type: "start_phase" });
  await replyOf(room.a, "phase:updated");
  await replyOf(room.b, "phase:updated");
  return room;
}

describe("開始待ちで進め方を選ぶ", () => {
  it("作ったばかりのルームは流れに沿って進む", async () => {
    const { snapshot } = await setup();
    expect(snapshot).toMatchObject({ type: "snapshot", boardMode: "flow" });
  });

  it("作った人でなくても選べ、全員に伝わり、入り直しても残る", async () => {
    const { roomId, peer, a, b } = await setup();
    const operationId = chooseMode(b, "free");
    for (const socket of [a, b])
      expect(await replyOf(socket, "room:board-mode-changed")).toEqual({
        type: "room:board-mode-changed",
        boardMode: "free",
        operationId,
      });
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      boardMode: "free",
    });
  });

  it("知らない進め方は受けない", async () => {
    const { a } = await setup();
    chooseMode(a, "kanban");
    expect(await a.next()).toMatchObject({
      type: "error",
      code: "invalid-message",
    });
  });

  it("始まった後や、在籍していない接続からは変えられない", async () => {
    const { roomId, owner, a } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    const started = chooseMode(a, "free");
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: started,
    });
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", owner.sub),
    );
    const outsider = chooseMode(a, "flow");
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: outsider,
    });
  });
});

describe("フリーボードで進める", () => {
  it("フリーボードを選んで始めると、1-1 ではなくフリーボードに入り、入り直しても残る", async () => {
    const { roomId, owner } = await startFree();
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual({ kind: "free" });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      phase: { kind: "free" },
    });
  });

  it("書いた付箋は最初から全員の板に出て、2 枚目は 1 枚目と重ならない場所に置かれる", async () => {
    const { a, b } = await startFree();
    send(a, {
      type: "note:create",
      content: "駅前で朝市",
      operationId: crypto.randomUUID(),
    });
    const first = await replyOf(b, "note:inserted");
    expect(first).toMatchObject({
      note: { content: "駅前で朝市", visibility: "shared" },
    });
    send(b, {
      type: "note:create",
      content: "夜の図書館",
      operationId: crypto.randomUUID(),
    });
    const second = await replyOf(b, "note:inserted");
    const p = (first as { note: { x: number; y: number } }).note;
    const q = (second as { note: { x: number; y: number } }).note;
    expect(p.x !== q.x || p.y !== q.y).toBe(true);
    expect(Math.abs(p.x - q.x) >= 200 || Math.abs(p.y - q.y) >= 150).toBe(true);
  });

  it("書いた人の見えている所を送ると、その中の空いた所に散らして置き、全員に同じ所で届く", async () => {
    const { a, b } = await startFree();
    const area = { x: 5000, y: -3000, width: 1200, height: 640 };
    const placed: { x: number; y: number }[] = [];
    for (const content of ["古着の交換会", "駅前で朝市", "夜の図書室"]) {
      send(a, {
        type: "note:create",
        content,
        operationId: crypto.randomUUID(),
        placementArea: area,
      });
      const mine = (await replyOf(a, "note:inserted")) as {
        note: { x: number; y: number };
      };
      const theirs = (await replyOf(b, "note:inserted")) as {
        note: { x: number; y: number };
      };
      expect(theirs.note).toMatchObject({ x: mine.note.x, y: mine.note.y });
      expect(mine.note.x).toBeGreaterThanOrEqual(area.x);
      expect(mine.note.y).toBeGreaterThanOrEqual(area.y);
      expect(mine.note.x + NOTE_WIDTH).toBeLessThanOrEqual(area.x + area.width);
      expect(mine.note.y + NOTE_HEIGHT).toBeLessThanOrEqual(
        area.y + area.height,
      );
      for (const other of placed)
        expect(
          Math.abs(other.x - mine.note.x) >= NOTE_WIDTH ||
            Math.abs(other.y - mine.note.y) >= NOTE_HEIGHT,
        ).toBe(true);
      placed.push(mine.note);
    }
  });

  it("板の端に接した見えている所でも、板の座標の範囲に置く", async () => {
    const { a } = await startFree();
    const area = { x: 999_000, y: 999_400, width: 1000, height: 600 };
    send(a, {
      type: "note:create",
      content: "端の案",
      operationId: crypto.randomUUID(),
      placementArea: area,
    });
    const inserted = (await replyOf(a, "note:inserted")) as {
      note: { x: number; y: number };
    };
    expect(inserted.note.x + NOTE_WIDTH).toBeLessThanOrEqual(1_000_000);
    expect(inserted.note.y + NOTE_HEIGHT).toBeLessThanOrEqual(1_000_000);
  });

  it("ほかの人の付箋も書き直せ、動かせる", async () => {
    const { roomId, a, b } = await startFree();
    send(a, {
      type: "note:create",
      content: "下書き",
      operationId: crypto.randomUUID(),
    });
    const created = (await replyOf(b, "note:inserted")) as {
      note: { id: string; contentRevision: number };
    };
    send(b, {
      type: "note:update-content",
      noteId: created.note.id,
      content: "書き直した",
      expectedContentRevision: created.note.contentRevision,
      expectedPhaseRevision: await phaseRevision(roomId),
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "note:updated")).toMatchObject({
      note: { content: "書き直した" },
    });
    send(b, { type: "note:move", noteId: created.note.id, x: 900, y: 700 });
    expect(await replyOf(a, "note:updated")).toMatchObject({
      note: { id: created.note.id, x: 900, y: 700 },
    });
  });

  it("板の上でいつでもシールを貼って外せる。票の数は全員に届き、シールの位置は貼った本人にだけ返る", async () => {
    const { a, b } = await startFree();
    send(a, {
      type: "note:create",
      content: "古着の交換会",
      operationId: crypto.randomUUID(),
    });
    const created = (await replyOf(b, "note:inserted")) as {
      note: { id: string };
    };
    const stickerId = crypto.randomUUID();
    send(b, {
      type: "note:vote-sticker:add",
      noteId: created.note.id,
      stickerId,
      kind: "subjective",
      x: 0.5,
      y: 0.5,
    });
    expect(await replyOf(b, "note:updated")).toMatchObject({
      note: {
        id: created.note.id,
        dotVotes: { subjective: { count: 1, ownCount: 1 } },
        dotVoteStickers: [{ id: stickerId, kind: "subjective" }],
      },
    });
    expect(await replyOf(a, "note:updated")).toMatchObject({
      note: {
        id: created.note.id,
        dotVotes: { subjective: { count: 1, ownCount: 0 } },
        dotVoteStickers: [],
      },
    });
    // 上限（イチオシ！は 1 票）は板の上でも同じ。
    send(b, {
      type: "note:vote-sticker:add",
      noteId: created.note.id,
      stickerId: crypto.randomUUID(),
      kind: "subjective",
      x: 0.2,
      y: 0.2,
    });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    send(b, { type: "note:vote-sticker:remove", stickerId });
    expect(await replyOf(a, "note:updated")).toMatchObject({
      note: { dotVotes: { subjective: { count: 0 } } },
    });
  });

  it("貼ったシールは別の付箋へ貼り替え・種類ごとに外せ、ほかの人のシールは動かせない", async () => {
    const { a, b } = await startFree();
    const ids: string[] = [];
    for (const content of ["古着の交換会", "駅前で朝市"]) {
      send(a, {
        type: "note:create",
        content,
        operationId: crypto.randomUUID(),
      });
      const inserted = (await replyOf(b, "note:inserted")) as {
        note: { id: string };
      };
      ids.push(inserted.note.id);
    }
    const [first, second] = ids as [string, string];
    const stickerId = crypto.randomUUID();
    send(b, {
      type: "note:vote-sticker:add",
      noteId: first,
      stickerId,
      kind: "objective",
      x: 0.5,
      y: 0.5,
    });
    await replyOf(b, "note:updated");
    send(a, {
      type: "note:vote-sticker:move",
      noteId: second,
      stickerId,
      x: 0.4,
      y: 0.4,
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(b, {
      type: "note:vote-sticker:move",
      noteId: second,
      stickerId,
      x: 0.4,
      y: 0.4,
    });
    expect(await updateOf(b, second)).toMatchObject({
      dotVotes: { objective: { count: 1, ownCount: 1 } },
    });
    // 貼り替えの票の数は、貼っていない人にも届く。
    expect(await updateOf(a, second)).toMatchObject({
      dotVotes: { objective: { count: 1, ownCount: 0 } },
      dotVoteStickers: [],
    });
    send(b, { type: "note:vote-remove", noteId: second, kind: "objective" });
    expect(await updateOf(a, second)).toMatchObject({
      dotVotes: { objective: { count: 0 } },
    });
  });

  it("決定へ進むと、ほかの人のシールの位置も見え、票の無い付箋も候補に残る", async () => {
    const { roomId, a, b } = await startFree();
    const ids: string[] = [];
    for (const content of ["古着の交換会", "駅前で朝市"]) {
      send(a, {
        type: "note:create",
        content,
        operationId: crypto.randomUUID(),
      });
      const inserted = (await replyOf(b, "note:inserted")) as {
        note: { id: string };
      };
      ids.push(inserted.note.id);
    }
    const [voted, unvoted] = ids as [string, string];
    const stickerId = crypto.randomUUID();
    send(b, {
      type: "note:vote-sticker:add",
      noteId: voted,
      stickerId,
      kind: "subjective",
      x: 0.5,
      y: 0.5,
    });
    await replyOf(a, "note:updated");
    send(a, {
      type: "phase:next",
      expectedPhase: { kind: "free" },
      expectedRevision: await phaseRevision(roomId),
    });
    const snapshot = (await replyOf(a, "snapshot")) as {
      notes: Array<{
        id: string;
        excluded: boolean;
        dotVoteStickers: Array<{ id: string }>;
      }>;
    };
    expect(snapshot.notes.find((note) => note.id === voted)).toMatchObject({
      excluded: false,
      dotVoteStickers: [{ id: stickerId }],
    });
    // フリーボードは書いたものを全部残す板なので、票の無い付箋も外さない。
    expect(snapshot.notes.find((note) => note.id === unvoted)).toMatchObject({
      excluded: false,
    });
  });

  it("付箋が無いフリーボードからは、投票へ進まない", async () => {
    const { roomId, a } = await startFree();
    send(a, {
      type: "phase:next",
      expectedPhase: { kind: "free" },
      expectedRevision: await phaseRevision(roomId),
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual({ kind: "free" });
  });

  it("付箋があれば、誰でも次にすることで予告を出し、止められなければ全員が決定へ進む", async () => {
    const { roomId, a, b } = await startFree();
    send(a, {
      type: "note:create",
      content: "古着の交換会",
      operationId: crypto.randomUUID(),
    });
    await replyOf(b, "note:inserted");
    send(b, {
      type: "phase:next",
      expectedPhase: { kind: "free" },
      expectedRevision: await phaseRevision(roomId),
    });
    for (const socket of [a, b])
      expect(await replyOf(socket, "phase:updated")).toMatchObject({
        phase: { kind: "step", phase: 3, step: 5 },
      });
  });

  it("投票・決定へ進んでアイデアを決めれば、課題・問いが無くても完了して成果を残せる", async () => {
    const { roomId, owner, a, b } = await startFree();
    const operationId = crypto.randomUUID();
    send(a, { type: "note:create", content: "古着の交換会", operationId });
    const inserted = await replyOf(b, "note:inserted");
    const noteId = (inserted as { note: { id: string } }).note.id;
    send(b, {
      type: "phase:next",
      expectedPhase: { kind: "free" },
      expectedRevision: await phaseRevision(roomId),
    });
    await replyOf(a, "phase:updated");
    // 投票を終えて決定へ進んだところ（投票の進み方はほかの検査で確かめる）。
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
    expect(
      JSON.parse(completion.scenes_json).map(
        (scene: { kind: string }) => scene.kind,
      ),
    ).toEqual(["idea-decision"]);
  });

  it("フリーボードからの予告も、全員が「まって！」で止められる", async () => {
    const owner = guest("はな");
    const peer = guest("たろう");
    const { roomId, inviteCode } = await createRoomAs(owner);
    await joinRoomAs(peer, inviteCode);
    const a = await connectRoomAs(owner, roomId, { notices: "deliver" });
    const b = await connectRoomAs(peer, roomId, { notices: "deliver" });
    sockets.push(a, b);
    chooseMode(a, "free");
    await replyOf(b, "room:board-mode-changed");
    send(a, { type: "start_phase" });
    await replyOf(b, "phase:updated");
    send(a, {
      type: "note:create",
      content: "古着の交換会",
      operationId: crypto.randomUUID(),
    });
    await replyOf(b, "note:inserted");
    send(a, {
      type: "phase:next",
      expectedPhase: { kind: "free" },
      expectedRevision: await phaseRevision(roomId),
    });
    await replyOf(a, "phase:notice");
    const notice = (await replyOf(b, "phase:notice")) as {
      notice: { noticeId: string };
    };
    send(b, { type: "phase:hold", noticeId: notice.notice.noticeId });
    expect(await replyOf(a, "phase:notice")).toMatchObject({ notice: null });
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual({ kind: "free" });
  });

  it("ほかの人の付箋もつまんで動かせ、動かしている間は全員に見える", async () => {
    const { a, b } = await startFree();
    send(a, {
      type: "note:create",
      content: "動かす",
      operationId: crypto.randomUUID(),
    });
    const created = (await replyOf(b, "note:inserted")) as {
      note: { id: string };
    };
    const dragId = crypto.randomUUID();
    send(b, { type: "note:drag:start", noteId: created.note.id, dragId });
    expect(await replyOf(b, "note:drag:result")).toMatchObject({
      dragId,
      accepted: true,
    });
  });

  // 板の付箋を掴んで動かすと、画面は note:move:start → preview → commit で送る。
  // フリーボードはタイマーが止まったままなので、タイマーで止めずに動かした位置を残す（12/8 の指摘）。
  it("付箋を掴んで動かした位置が残り、ほかの人にも届く", async () => {
    const { roomId, a, b } = await startFree();
    send(a, {
      type: "note:create",
      content: "動かす",
      operationId: crypto.randomUUID(),
    });
    const { note } = (await replyOf(b, "note:inserted")) as {
      note: {
        id: string;
        x: number;
        y: number;
        positionRevision: number;
        visibilityRevision: number;
      };
    };
    const revisions = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql
        .exec(
          "SELECT phase_revision, group_revision, map_revision FROM room_state WHERE id = 1",
        )
        .one(),
    );
    const operationId = crypto.randomUUID();
    send(b, {
      type: "note:move:start",
      operationId,
      expectedPhaseRevision: Number(revisions.phase_revision),
      expectedGroupRevision: Number(revisions.group_revision),
      expectedMapRevision: Number(revisions.map_revision),
      coordinateSpace: "canvas",
      targets: [
        {
          noteId: note.id,
          positionRevision: note.positionRevision,
          visibilityRevision: note.visibilityRevision,
        },
      ],
    });
    expect(await replyOf(b, "note:move:result")).toMatchObject({
      operationId,
      status: "active",
    });
    send(b, {
      type: "note:move:commit",
      operationId,
      delta: { x: 120, y: 80 },
    });
    expect(await replyOf(b, "note:move:result")).toMatchObject({
      operationId,
      status: "accepted",
    });
    expect(await replyOf(a, "notes:moved")).toMatchObject({
      notes: [
        expect.objectContaining({
          id: note.id,
          x: note.x + 120,
          y: note.y + 80,
        }),
      ],
    });
    expect(
      await runInRoomDO(roomId, (_room, state) =>
        state.storage.sql
          .exec("SELECT x, y FROM notes WHERE id = ?1", note.id)
          .one(),
      ),
    ).toEqual({ x: note.x + 120, y: note.y + 80 });
  });

  it("ほかの人の付箋も複製でき、同じ本文が元のすぐ右に複製した人の付箋として出る", async () => {
    const { peer, a, b } = await startFree();
    send(a, {
      type: "note:create",
      content: "駅前で朝市",
      operationId: crypto.randomUUID(),
    });
    const source = (
      (await replyOf(b, "note:inserted")) as {
        note: { id: string; x: number; y: number };
      }
    ).note;
    await replyOf(a, "note:inserted");
    const operationId = crypto.randomUUID();
    send(b, { type: "note:duplicate", noteId: source.id, operationId });
    const copy = (await replyOf(a, "note:inserted")) as {
      note: Record<string, unknown>;
    };
    expect(copy.note).toMatchObject({
      content: "駅前で朝市",
      visibility: "shared",
      authorId: peer.sub,
      y: source.y,
    });
    expect(copy.note.id).not.toBe(source.id);
    expect(copy.note.x).toBeGreaterThan(source.x);
    expect(await replyOf(b, "note:inserted")).toMatchObject({ operationId });
  });

  it("ない付箋や、板がいっぱいのときの複製は断り、誰にも付箋を足さない", async () => {
    const { roomId, owner, a } = await startFree();
    const missing = crypto.randomUUID();
    send(a, {
      type: "note:duplicate",
      noteId: crypto.randomUUID(),
      operationId: missing,
    });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: missing,
    });
    const sourceId = crypto.randomUUID();
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < FREE_BOARD_NOTE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'埋める','shared','yellow',0,0,3,'now','now')",
          i === 0 ? sourceId : crypto.randomUUID(),
          owner.sub,
        );
    });
    const full = crypto.randomUUID();
    send(a, { type: "note:duplicate", noteId: sourceId, operationId: full });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId: full,
    });
    expect(
      await runInRoomDO(roomId, (_room, state) =>
        Number(
          state.storage.sql.exec("SELECT COUNT(*) AS n FROM notes").one().n,
        ),
      ),
    ).toBe(FREE_BOARD_NOTE_LIMIT);
  });

  it("流れに沿って進めるときは、見えている所が届いても今までどおり置く", async () => {
    const { a } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    send(a, {
      type: "note:create",
      content: "個人の付箋",
      operationId: crypto.randomUUID(),
      placementArea: { x: 50_000, y: 50_000, width: 800, height: 600 },
    });
    const created = (await replyOf(a, "note:inserted")) as {
      note: { x: number; y: number; visibility: string };
    };
    expect(created.note.visibility).toBe("private");
    expect(created.note.x).toBeLessThan(50_000);
  });

  it("流れに沿って進めるときは複製を受けない", async () => {
    const { a } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    send(a, {
      type: "note:create",
      content: "個人の付箋",
      operationId: crypto.randomUUID(),
    });
    const created = (await replyOf(a, "note:inserted")) as {
      note: { id: string };
    };
    const operationId = crypto.randomUUID();
    send(a, { type: "note:duplicate", noteId: created.note.id, operationId });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
  });

  it("自分の付箋は消せ、ほかの人の付箋は消せない", async () => {
    const { a, b } = await startFree();
    send(a, {
      type: "note:create",
      content: "消す",
      operationId: crypto.randomUUID(),
    });
    const created = (await replyOf(b, "note:inserted")) as {
      note: { id: string };
    };
    send(b, { type: "note:delete", noteId: created.note.id });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "note:delete", noteId: created.note.id });
    expect(await replyOf(b, "note:deleted")).toMatchObject({
      noteId: created.note.id,
    });
  });

  it.each([
    ["見せ方を戻す", { type: "note:unpublish" }],
    ["見せる", { type: "note:publish" }],
    ["外す", { type: "note:exclude" }],
    ["まとめて外す", { type: "note:bulk-exclude" }],
    ["共有して動かし始める", { type: "note:move:start" }],
    ["書き直しに戻る", { type: "phase:restart-writing" }],
  ])("流れに沿って進めるときの操作（%s）は受けない", async (_label, base) => {
    const { roomId, a } = await startFree();
    send(a, {
      type: "note:create",
      content: "対象",
      operationId: crypto.randomUUID(),
    });
    const created = (await replyOf(a, "note:inserted")) as {
      note: { id: string };
    };
    const revision = await phaseRevision(roomId);
    const operationId = crypto.randomUUID();
    send(a, {
      ...base,
      noteId: created.note.id,
      noteIds: [created.note.id],
      expectedPhase: { kind: "free" },
      expectedRevision: revision,
      expectedPhaseRevision: revision,
      moveId: crypto.randomUUID(),
      operationId,
    });
    const reply = (await replyOf(a, "error")) as { code: string };
    expect(["forbidden", "invalid-message"]).toContain(reply.code);
    const note = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql
        .exec(
          "SELECT visibility, excluded FROM notes WHERE id=?",
          created.note.id,
        )
        .one(),
    );
    expect(note).toMatchObject({ visibility: "shared", excluded: 0 });
  });

  it(`付箋は板に ${FREE_BOARD_NOTE_LIMIT} 枚まで`, async () => {
    const { roomId, owner, a } = await startFree();
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < FREE_BOARD_NOTE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'埋める','shared','yellow',0,0,3,'now','now')",
          crypto.randomUUID(),
          owner.sub,
        );
    });
    const operationId = crypto.randomUUID();
    send(a, { type: "note:create", content: "あふれる", operationId });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
  });
});

describe("フリーボードのタイマー", () => {
  it("時間切れの後も、選んだ長さで始め直せる", async () => {
    const { roomId, a } = await startFree();
    send(a, { type: "timer:start", durationMs: 180_000 });
    expect(await replyOf(a, "timer:updated")).toMatchObject({
      timer: { status: "running", durationMs: 180_000 },
    });
    await endTimerForTest(roomId);
    send(a, { type: "timer:start", durationMs: 300_000 });
    expect(await replyOf(a, "timer:updated")).toMatchObject({
      timer: { status: "running", durationMs: 300_000 },
    });
  });

  it("計っている間は、もう一度始められない", async () => {
    const { a } = await startFree();
    send(a, { type: "timer:start", durationMs: 180_000 });
    await replyOf(a, "timer:updated");
    send(a, { type: "timer:start", durationMs: 60_000 });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });
});

describe("フリーボードのタイマーの操作", () => {
  it("計っている間に 1 分足し、一時停止・再開し、リセットで始める前に戻せる。全員に届く", async () => {
    const { a, b } = await startFree();
    // どちらが押しても、2 人の画面に同じ状態が届く。
    const act = async (
      from: RoomSocket,
      message: Record<string, unknown>,
      expected: Record<string, unknown>,
    ) => {
      send(from, message);
      for (const socket of [a, b])
        expect(await replyOf(socket, "timer:updated")).toMatchObject({
          timer: expected,
        });
    };
    await act(
      a,
      { type: "timer:start", durationMs: 300_000 },
      {
        status: "running",
        durationMs: 300_000,
      },
    );
    await act(
      b,
      { type: "timer:extend" },
      {
        status: "running",
        durationMs: 360_000,
      },
    );
    await act(
      b,
      { type: "timer:pause" },
      {
        status: "paused",
        durationMs: 360_000,
      },
    );
    await act(a, { type: "timer:resume" }, { status: "running" });
    await act(a, { type: "timer:reset" }, { status: "idle" });
  });

  it("流れに沿って進めるときは、リセットを受けない", async () => {
    const { a } = await setup();
    send(a, { type: "start_phase" });
    await replyOf(a, "phase:updated");
    send(a, { type: "timer:reset" });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });
});

describe("フリーボードのグループ", () => {
  async function writeNotes(a: RoomSocket, b: RoomSocket, contents: string[]) {
    const ids: string[] = [];
    for (const content of contents) {
      send(a, {
        type: "note:create",
        content,
        operationId: crypto.randomUUID(),
      });
      const inserted = (await replyOf(b, "note:inserted")) as {
        note: { id: string };
      };
      ids.push(inserted.note.id);
    }
    return ids;
  }
  function group(id: string, name: string, noteIds: string[]) {
    const now = new Date().toISOString();
    return { id, name, noteIds, createdAt: now, updatedAt: now };
  }

  it("選んだ付箋をグループにでき、名前を変えられ、全員に届き、入り直しても残る", async () => {
    const { roomId, peer, a, b } = await startFree();
    const [first, second] = await writeNotes(a, b, [
      "古着の交換会",
      "駅前で朝市",
    ]);
    const groupId = crypto.randomUUID();
    send(a, {
      type: "group:create",
      group: group(groupId, "グループ A", [first, second] as string[]),
    });
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: { id: groupId, name: "グループ A", noteIds: [first, second] },
    });
    await replyOf(a, "group:updated");
    send(b, { type: "group:update-name", groupId, name: "地域のお店" });
    expect(await replyOf(a, "group:updated")).toMatchObject({
      group: { id: groupId, name: "地域のお店" },
    });
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      groups: [{ id: groupId, name: "地域のお店" }],
    });
  });

  it("別のグループの付箋を入れると前のグループから抜け、1 枚になったグループは消える", async () => {
    const { a, b } = await startFree();
    const [n1, n2, n3] = (await writeNotes(a, b, ["一", "二", "三"])) as [
      string,
      string,
      string,
    ];
    const oldId = crypto.randomUUID();
    send(a, { type: "group:create", group: group(oldId, "前", [n1, n2]) });
    await replyOf(b, "group:updated");
    const newId = crypto.randomUUID();
    send(a, { type: "group:create", group: group(newId, "後", [n2, n3]) });
    expect(await replyOf(b, "group:deleted")).toMatchObject({ groupId: oldId });
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: { id: newId, noteIds: [n2, n3] },
    });
  });

  it("グループを解ける。流れに沿う工程では解けない", async () => {
    const { a, b } = await startFree();
    const ids = await writeNotes(a, b, ["一", "二"]);
    const groupId = crypto.randomUUID();
    send(a, { type: "group:create", group: group(groupId, "まとめ", ids) });
    await replyOf(b, "group:updated");
    send(b, { type: "group:delete", groupId });
    expect(await replyOf(a, "group:deleted")).toMatchObject({ groupId });

    const flow = await setup();
    send(flow.a, { type: "start_phase" });
    await replyOf(flow.a, "phase:updated");
    send(flow.a, { type: "group:delete", groupId: crypto.randomUUID() });
    expect(await replyOf(flow.a, "error")).toMatchObject({ code: "forbidden" });
  });

  it("グループの付箋を消すと、その付箋だけが抜ける", async () => {
    const { a, b } = await startFree();
    const [n1, n2, n3] = (await writeNotes(a, b, ["一", "二", "三"])) as [
      string,
      string,
      string,
    ];
    const groupId = crypto.randomUUID();
    send(a, {
      type: "group:create",
      group: group(groupId, "三つ", [n1, n2, n3]),
    });
    await replyOf(b, "group:updated");
    send(a, { type: "note:delete", noteId: n3 });
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: { id: groupId, noteIds: [n1, n2] },
    });
  });

  // 付箋を掴んで動かし、離した位置で確定する（画面は note:move:start → commit で送る）。
  async function moveBy(
    roomId: string,
    socket: RoomSocket,
    noteId: string,
    delta: { x: number; y: number },
  ) {
    const state = await runInRoomDO(roomId, (_room, room) => ({
      revisions: room.storage.sql
        .exec(
          "SELECT phase_revision, group_revision, map_revision FROM room_state WHERE id = 1",
        )
        .one(),
      note: findNote(room.storage.sql, noteId),
    }));
    const operationId = crypto.randomUUID();
    send(socket, {
      type: "note:move:start",
      operationId,
      expectedPhaseRevision: Number(state.revisions.phase_revision),
      expectedGroupRevision: Number(state.revisions.group_revision),
      expectedMapRevision: Number(state.revisions.map_revision),
      coordinateSpace: "canvas",
      targets: [
        {
          noteId,
          positionRevision: state.note?.position_revision ?? 0,
          visibilityRevision: state.note?.visibility_revision ?? 0,
        },
      ],
    });
    await replyOf(socket, "note:move:result");
    send(socket, { type: "note:move:commit", operationId, delta });
    expect(await replyOf(socket, "note:move:result")).toMatchObject({
      operationId,
      status: "accepted",
    });
  }

  function positionOf(roomId: string, noteId: string) {
    return runInRoomDO(roomId, (_room, state) => {
      const row = state.storage.sql
        .exec("SELECT x, y FROM notes WHERE id = ?1", noteId)
        .one();
      return { x: Number(row.x), y: Number(row.y) };
    });
  }

  it("付箋をグループの枠へ引きずって落とすと入り、枠の外へ出すと抜ける", async () => {
    const { roomId, a, b } = await startFree();
    const [n1, n2, n3] = (await writeNotes(a, b, ["一", "二", "三"])) as [
      string,
      string,
      string,
    ];
    const groupId = crypto.randomUUID();
    send(a, {
      type: "group:create",
      group: group(groupId, "まとめ", [n1, n2]),
    });
    await replyOf(b, "group:updated");
    await replyOf(a, "group:updated");
    const target = await positionOf(roomId, n1);
    const outside = await positionOf(roomId, n3);
    await moveBy(roomId, b, n3, {
      x: target.x - outside.x + 10,
      y: target.y - outside.y + 10,
    });
    expect(await replyOf(a, "group:updated")).toMatchObject({
      group: { id: groupId, noteIds: [n1, n2, n3] },
    });
    await moveBy(roomId, b, n3, { x: 0, y: 5000 });
    expect(await replyOf(a, "group:updated")).toMatchObject({
      group: { id: groupId, noteIds: [n1, n2] },
    });
  });

  it("このグループで確定すると、付箋は動かせてもグループは変えられず、全員に届き、入り直しても残る。変更を再開すると戻る", async () => {
    const { roomId, owner, a, b } = await startFree();
    const [n1, n2, n3] = (await writeNotes(a, b, ["一", "二", "三"])) as [
      string,
      string,
      string,
    ];
    const groupId = crypto.randomUUID();
    send(a, {
      type: "group:create",
      group: group(groupId, "まとめ", [n1, n2]),
    });
    await replyOf(b, "group:updated");
    await replyOf(a, "group:updated");
    const lockId = crypto.randomUUID();
    send(b, {
      type: "room:board-features",
      features: { pen: true, groupingEditable: false },
      operationId: lockId,
    });
    expect(await replyOf(a, "room:board-features-changed")).toMatchObject({
      features: { pen: true, groupingEditable: false },
    });
    await replyOf(b, "room:board-features-changed");

    send(a, { type: "group:update-name", groupId, name: "変える" });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "group:delete", groupId });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, {
      type: "group:create",
      group: group(crypto.randomUUID(), "別", [n1, n3]),
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    // 付箋は動かせるが、枠へ落としても入らない。
    const target = await positionOf(roomId, n1);
    const outside = await positionOf(roomId, n3);
    await moveBy(roomId, b, n3, {
      x: target.x - outside.x + 10,
      y: target.y - outside.y + 10,
    });
    expect(await positionOf(roomId, n3)).toEqual({
      x: target.x + 10,
      y: target.y + 10,
    });
    const stored = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("SELECT note_ids FROM groups").toArray(),
    );
    expect(stored.map((row) => JSON.parse(String(row.note_ids)))).toEqual([
      [n1, n2],
    ]);

    // 確定を知らない古い画面が機能を変えても、確定は残る。
    send(a, {
      type: "room:board-features",
      features: { pen: true, grouping: true },
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(b, "room:board-features-changed")).toMatchObject({
      features: { groupingEditable: false },
    });
    await replyOf(a, "room:board-features-changed");
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      boardFeatures: { groupingEditable: false },
      groups: [{ id: groupId, noteIds: [n1, n2] }],
    });

    send(b, {
      type: "room:board-features",
      features: { pen: true, groupingEditable: true },
      operationId: crypto.randomUUID(),
    });
    const back = (await replyOf(a, "room:board-features-changed")) as {
      features: Record<string, unknown>;
    };
    expect(back.features).not.toHaveProperty("groupingEditable");
    send(a, { type: "group:update-name", groupId, name: "戻った" });
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: { id: groupId, name: "戻った" },
    });
  });

  it("見えない付箋・ない付箋ではグループにできず、ないグループは解けない", async () => {
    const { a, b } = await startFree();
    const [mine] = await writeNotes(a, b, ["一"]);
    for (const noteIds of [
      [mine as string, crypto.randomUUID()],
      [crypto.randomUUID(), crypto.randomUUID()],
    ]) {
      send(a, {
        type: "group:create",
        group: group(crypto.randomUUID(), "だめ", noteIds),
      });
      expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    }
  });

  it("先に解かれたグループを解いても、断らず何もしない", async () => {
    const { a, b } = await startFree();
    const ids = await writeNotes(a, b, ["一", "二"]);
    const groupId = crypto.randomUUID();
    send(a, { type: "group:create", group: group(groupId, "まとめ", ids) });
    await replyOf(b, "group:updated");
    send(a, { type: "group:delete", groupId });
    await replyOf(b, "group:deleted");
    send(b, { type: "group:delete", groupId });
    // 断りの代わりに、次の操作がふつうに通る。
    send(b, {
      type: "note:create",
      content: "三",
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(b, "note:inserted")).toMatchObject({
      note: { content: "三" },
    });
  });
});

describe("フリーボードで決める", () => {
  async function freeWithNotes() {
    const room = await startFree();
    send(room.a, {
      type: "note:create",
      content: "古着の交換会",
      operationId: crypto.randomUUID(),
    });
    const first = (await replyOf(room.b, "note:inserted")) as {
      note: { id: string; contentRevision: number };
    };
    send(room.b, {
      type: "note:create",
      content: "朝市",
      operationId: crypto.randomUUID(),
    });
    // b の付箋は、b に届く 2 通目の note:inserted（1 通目は a の付箋）。
    const second = (await replyOf(room.b, "note:inserted")) as {
      note: { id: string; contentRevision: number };
    };
    return {
      ...room,
      ideaId: first.note.id,
      otherId: second.note.id,
      revisions: {
        idea: first.note.contentRevision,
        other: second.note.contentRevision,
      },
    };
  }

  it("工程を進めずに付箋を決められ、全員に届き、入り直しても決定が残る", async () => {
    const { roomId, owner, a, b, ideaId } = await freeWithNotes();
    send(b, { type: "note:decide", noteId: ideaId });
    const updated = { decision: { phase: 3, noteId: ideaId } };
    expect(await replyOf(a, "decision:updated")).toMatchObject(updated);
    expect(await replyOf(b, "decision:updated")).toMatchObject(updated);
    expect(
      await runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql)),
    ).toEqual({ kind: "free" });
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    expect(await again.next()).toMatchObject({
      type: "snapshot",
      phase: { kind: "free" },
      ...updated,
    });
  });

  it("決めた後も板は自由に使え、決めた付箋だけは書き直し・消しができない。取り消せば戻る", async () => {
    const { roomId, a, b, ideaId, otherId, revisions } = await freeWithNotes();
    send(a, { type: "note:decide", noteId: ideaId });
    await replyOf(a, "decision:updated");
    await replyOf(b, "decision:updated");
    send(b, {
      type: "note:update-content",
      noteId: otherId,
      content: "朝市を週末に",
      expectedContentRevision: revisions.other,
      expectedPhaseRevision: await phaseRevision(roomId),
      operationId: crypto.randomUUID(),
    });
    expect(await updateOf(a, otherId)).toMatchObject({
      content: "朝市を週末に",
    });
    send(a, {
      type: "note:update-content",
      noteId: ideaId,
      content: "書き換え",
      expectedContentRevision: revisions.idea,
      expectedPhaseRevision: await phaseRevision(roomId),
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "note:delete", noteId: ideaId });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(b, { type: "decision:clear", noteId: ideaId });
    expect(await replyOf(a, "decision:updated")).toMatchObject({
      decision: null,
    });
    send(a, { type: "note:delete", noteId: ideaId });
    expect(await replyOf(b, "note:deleted")).toMatchObject({ noteId: ideaId });
  });

  it("決めた後に完了すると成果を残せる。決める前は完了できない", async () => {
    const { roomId, a, ideaId } = await freeWithNotes();
    send(a, { type: "outcome:publish" });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "note:decide", noteId: ideaId });
    await replyOf(a, "decision:updated");
    send(a, { type: "outcome:publish" });
    expect(await replyOf(a, "outcome:published")).toMatchObject({
      published: true,
    });
    const completion = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql
        .exec<{ decisions_json: string }>(
          "SELECT decisions_json FROM completed_room WHERE id=1",
        )
        .one(),
    );
    expect(JSON.parse(completion.decisions_json)).toEqual([
      { phase: 3, noteId: ideaId, content: "古着の交換会" },
    ]);
  });

  it("決定するモードで見ている付箋を送っても、断られず、ほかの人にも届かない（モードは各自の画面だけが持つ）", async () => {
    const { a, b, ideaId } = await freeWithNotes();
    // 開いたままの古い画面が送ることがある。
    send(a, { type: "adoption-focus:update", noteId: ideaId });
    send(b, { type: "note:decide", noteId: ideaId });
    for (const socket of [a, b]) {
      const seen: string[] = [];
      while (seen.at(-1) !== "decision:updated")
        seen.push((await socket.next()).type);
      expect(seen).not.toContain("adoption-focus:updated");
      expect(seen).not.toContain("error");
    }
  });

  it("ほかの人が決めた直後に遅れて届いた指の位置は、断りを返さず誰にも届けない", async () => {
    const { a, b, ideaId } = await freeWithNotes();
    send(b, { type: "note:decide", noteId: ideaId });
    await replyOf(a, "decision:updated");
    await replyOf(b, "decision:updated");
    send(a, { type: "adoption-focus:update", noteId: ideaId });
    // 次に a へ届くのは、後から送った取り消しの知らせ（間に断りも注目も挟まらない）。
    send(b, { type: "decision:clear", noteId: ideaId });
    expect(await a.next()).toMatchObject({
      type: "decision:updated",
      decision: null,
    });
  });

  it("完了時点の内容を残せなかったら、本人が押し直せる失敗として知らせる", async () => {
    const { roomId, a, ideaId } = await freeWithNotes();
    send(a, { type: "note:decide", noteId: ideaId });
    await replyOf(a, "decision:updated");
    await runInRoomDO(roomId, (room) => {
      (
        room as unknown as { preserveSharedOutcome: () => Promise<void> }
      ).preserveSharedOutcome = async () => {
        throw new Error("保存の失敗を再現する");
      };
    });
    send(a, { type: "outcome:publish" });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "invalid-message",
      kind: "failure",
    });
  });

  it("進行の記録を保存できなかったら、本人が押し直せる失敗として知らせる", async () => {
    const { roomId, a } = await freeWithNotes();
    await runInRoomDO(roomId, (room) => {
      (
        room as unknown as { handleClientMessage: () => Promise<void> }
      ).handleClientMessage = async () => {
        throw new Error("保存の失敗を再現する");
      };
    });
    send(a, {
      type: "phase:next",
      expectedPhase: { kind: "free" },
      expectedRevision: await phaseRevision(roomId),
    });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "invalid-message",
      kind: "failure",
    });
  });

  it("保存期限後の削除を再試行している間は、時間をおいて押し直せる失敗として知らせる", async () => {
    const { roomId, a } = await freeWithNotes();
    await runInRoomDO(roomId, (room) => {
      (
        room as unknown as { processExpiredTransition: () => Promise<boolean> }
      ).processExpiredTransition = async () => false;
    });
    send(a, { type: "note:create", operationId: crypto.randomUUID() });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "invalid-message",
      kind: "failure",
      message: expect.stringContaining("保存期限後の削除"),
    });
  });

  it("参加状況を確認できないときは、ホームから開き直せる失敗として知らせる", async () => {
    const { roomId, a } = await freeWithNotes();
    await runInRoomDO(roomId, (room) => {
      const target = room as unknown as { env: Record<string, unknown> };
      target.env = {
        ...target.env,
        // アカウント側へ参加状況を問い合わせられない（通信の失敗）状態を作る。
        // ルームの所在は付箋を足したときに確かめ済みなので、ここでは問い合わせだけが走る。
        ACCOUNT_DO: {
          idFromName: (name: string) => name,
          get: () => ({
            mayOperate: async () => {
              throw new Error("参加状況の問い合わせの失敗を再現する");
            },
          }),
        },
      };
    });
    send(a, { type: "note:create", operationId: crypto.randomUUID() });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      kind: "failure",
      message: expect.stringContaining("参加状況を確認できません"),
    });
  });

  it("在籍していない人は決められない", async () => {
    const { roomId, ideaId } = await freeWithNotes();
    const stranger = guest("よそ");
    const socket = await connectRoomAs(stranger, roomId).catch(() => null);
    if (socket === null) return;
    sockets.push(socket);
    await socket.next();
    send(socket, { type: "note:decide", noteId: ideaId });
    expect(await replyOf(socket, "error")).toMatchObject({ code: "forbidden" });
  });
});
