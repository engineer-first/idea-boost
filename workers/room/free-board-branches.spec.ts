// フリーボードの枝。付箋から枝を伸ばして子の付箋を書く・付箋どうしをつなぐ・外す。
// 枝は在籍者全員に届き、入り直しても残る。流れに沿って進めるとき・枝を切ったときは受けない。
import { afterEach, describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "../../contracts/board";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";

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

/** 書いた付箋を全員の板に出し、その付箋を返す。 */
async function writeNote(
  socket: RoomSocket,
  others: RoomSocket[],
  content: string,
) {
  send(socket, {
    type: "note:create",
    content,
    operationId: crypto.randomUUID(),
  });
  const created = await replyOf(socket, "note:inserted");
  for (const other of others) await replyOf(other, "note:inserted");
  return created.note as { id: string; x: number; y: number };
}

describe("フリーボードの枝", () => {
  it("枝を伸ばすと、親の右に子の付箋ができて全員に届き、入り直しても枝が残る", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const parent = await writeNote(a, [b], "文化祭の出し物");
    send(b, {
      type: "branch:grow",
      parentId: parent.id,
      content: "食べ物",
      operationId: crypto.randomUUID(),
    });
    const created = await replyOf(a, "note:inserted");
    const child = created.note as {
      id: string;
      x: number;
      y: number;
      content: string;
      visibility: string;
    };
    expect(child).toMatchObject({ content: "食べ物", visibility: "shared" });
    expect(child.x).toBeGreaterThanOrEqual(parent.x + NOTE_WIDTH);
    expect(child.y).toBe(parent.y);
    for (const socket of [a, b])
      expect(await replyOf(socket, "branch:added")).toEqual({
        type: "branch:added",
        branch: { parentId: parent.id, childId: child.id },
      });

    // 2 本目の子は 1 本目の下に置く。
    send(b, {
      type: "branch:grow",
      parentId: parent.id,
      content: "体験もの",
      operationId: crypto.randomUUID(),
    });
    const second = (await replyOf(a, "note:inserted")).note as {
      x: number;
      y: number;
    };
    expect(second.x).toBe(child.x);
    expect(second.y).toBeGreaterThan(child.y);

    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    const snapshot = (await again.next()) as Message;
    expect(snapshot.type).toBe("snapshot");
    expect(snapshot.branches).toHaveLength(2);
    expect(snapshot.branches).toContainEqual({
      parentId: parent.id,
      childId: child.id,
    });
  });

  it("付箋どうしをつなぎ、子にはいつも親を 1 つだけ持たせ、外すと全員の板から消える", async () => {
    const { a, b } = await setup("free");
    const first = await writeNote(a, [b], "食べ物");
    const second = await writeNote(a, [b], "展示");
    const child = await writeNote(b, [a], "焼きそば");
    send(a, {
      type: "branch:connect",
      parentId: first.id,
      childId: child.id,
    });
    expect(await replyOf(b, "branch:added")).toEqual({
      type: "branch:added",
      branch: { parentId: first.id, childId: child.id },
    });
    await replyOf(a, "branch:added");
    // つなぎ直すと、前の親との枝は消える。
    send(b, {
      type: "branch:connect",
      parentId: second.id,
      childId: child.id,
    });
    expect(await replyOf(a, "branch:added")).toEqual({
      type: "branch:added",
      branch: { parentId: second.id, childId: child.id },
    });
    send(b, { type: "branch:disconnect", childId: child.id });
    expect(await replyOf(a, "branch:deleted")).toEqual({
      type: "branch:deleted",
      childId: child.id,
    });
  });

  it("輪になるつなぎ方と、自分自身へのつなぎ方は受けない", async () => {
    const { a, b } = await setup("free");
    const root = await writeNote(a, [b], "親");
    const child = await writeNote(a, [b], "子");
    send(a, { type: "branch:connect", parentId: root.id, childId: child.id });
    await replyOf(a, "branch:added");
    send(a, { type: "branch:connect", parentId: child.id, childId: root.id });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "branch:connect", parentId: root.id, childId: root.id });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });

  it("付箋を消すと、その付箋につながる枝も残さない", async () => {
    const { roomId, a, b } = await setup("free");
    const parent = await writeNote(a, [b], "親");
    const child = await writeNote(a, [b], "子");
    send(a, { type: "branch:connect", parentId: parent.id, childId: child.id });
    await replyOf(a, "branch:added");
    send(a, { type: "note:delete", noteId: child.id });
    await replyOf(a, "note:deleted");
    const count = await runInRoomDO(roomId, (_room, state) =>
      Number(
        state.storage.sql.exec("SELECT COUNT(*) AS n FROM board_branches").one()
          .n,
      ),
    );
    expect(count).toBe(0);
  });

  it("流れに沿って進めるときは、枝を伸ばせない", async () => {
    const { a } = await setup("flow");
    send(a, {
      type: "branch:grow",
      parentId: crypto.randomUUID(),
      content: "子",
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });

  it("枝を切ったフリーボードでは、伸ばすこともつなぐこともできない", async () => {
    const { a, b } = await setup("free");
    const parent = await writeNote(a, [b], "親");
    const child = await writeNote(a, [b], "子");
    send(a, {
      type: "room:board-features",
      features: { pen: true, branch: false },
      operationId: crypto.randomUUID(),
    });
    await replyOf(b, "room:board-features-changed");
    send(a, { type: "branch:connect", parentId: parent.id, childId: child.id });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, {
      type: "branch:grow",
      parentId: parent.id,
      content: "子2",
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });
});
