// フリーボードの枝。付箋から枝を伸ばして子の付箋を書く・付箋どうしをつなぐ・外す。
// 枝は在籍者全員に届き、入り直しても残る。流れに沿って進めるとき・枝を切ったときは受けない。
import { afterEach, describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "../../contracts/board";
import { FREE_BOARD_NOTE_LIMIT } from "../../contracts/free-board-placement";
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

  it("兄弟の順を並べ替えると全員に届き、入り直しても同じ順で渡す", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const root = await writeNote(a, [b], "文化祭");
    const children = [];
    for (const content of ["食べ物", "展示", "ステージ"]) {
      const child = await writeNote(a, [b], content);
      send(a, { type: "branch:connect", parentId: root.id, childId: child.id });
      await replyOf(a, "branch:added");
      await replyOf(b, "branch:added");
      children.push(child.id);
    }
    const [food, exhibit, stage] = children;
    const order = async () => {
      const socket = await connectRoomAs(owner, roomId);
      sockets.push(socket);
      const snapshot = (await socket.next()) as {
        branches?: { childId: string }[];
      };
      return snapshot.branches?.map((branch) => branch.childId);
    };
    expect(await order()).toEqual([food, exhibit, stage]);
    // 同じ親のまま、指した兄弟の前へ動かす。
    send(a, {
      type: "branch:connect",
      parentId: root.id,
      childId: stage,
      beforeChildId: food,
    });
    // 同じ親のままなので枝は足さず、順だけを届ける。
    expect(await replyOf(b, "branch:reordered")).toEqual({
      type: "branch:reordered",
      childId: stage,
      beforeChildId: food,
    });
    expect(await order()).toEqual([stage, food, exhibit]);
    // 兄弟のあいだへ。
    send(a, {
      type: "branch:connect",
      parentId: root.id,
      childId: exhibit,
      beforeChildId: food,
    });
    await replyOf(b, "branch:reordered");
    expect(await order()).toEqual([stage, exhibit, food]);
    // null は最後へ。兄弟でない付箋を指したときも最後へ置く。
    send(a, {
      type: "branch:connect",
      parentId: root.id,
      childId: stage,
      beforeChildId: null,
    });
    expect(await replyOf(b, "branch:reordered")).toMatchObject({
      beforeChildId: null,
    });
    expect(await order()).toEqual([exhibit, food, stage]);
    send(a, {
      type: "branch:connect",
      parentId: root.id,
      childId: exhibit,
      beforeChildId: root.id,
    });
    await replyOf(b, "branch:reordered");
    expect(await order()).toEqual([food, stage, exhibit]);
  });

  it("ほかの親へつなぎ直すとき、指した兄弟の前に入れる", async () => {
    const { roomId, owner, a, b } = await setup("free");
    const left = await writeNote(a, [b], "食べ物");
    const right = await writeNote(a, [b], "展示");
    const ids: string[] = [];
    for (const [parent, content] of [
      [left, "焼きそば"],
      [right, "写真"],
      [right, "絵"],
    ] as const) {
      const child = await writeNote(a, [b], content);
      send(a, {
        type: "branch:connect",
        parentId: parent.id,
        childId: child.id,
      });
      await replyOf(a, "branch:added");
      await replyOf(b, "branch:added");
      ids.push(child.id);
    }
    const [yakisoba, photo, painting] = ids;
    send(a, {
      type: "branch:connect",
      parentId: right.id,
      childId: yakisoba,
      beforeChildId: painting,
    });
    // 枝は前からの形で足し（古いタブも読める）、続けて順を届ける。
    expect(await replyOf(b, "branch:added")).toEqual({
      type: "branch:added",
      branch: { parentId: right.id, childId: yakisoba },
    });
    expect(await replyOf(b, "branch:reordered")).toEqual({
      type: "branch:reordered",
      childId: yakisoba,
      beforeChildId: painting,
    });
    const socket = await connectRoomAs(owner, roomId);
    sockets.push(socket);
    const snapshot = (await socket.next()) as {
      branches?: { parentId: string; childId: string }[];
    };
    expect(
      snapshot.branches
        ?.filter((branch) => branch.parentId === right.id)
        .map((branch) => branch.childId),
    ).toEqual([photo, yakisoba, painting]);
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

  it("流れに沿って進めるときは、枝を伸ばすこともつなぐことも外すこともできない", async () => {
    const { a } = await setup("flow");
    send(a, {
      type: "branch:connect",
      parentId: crypto.randomUUID(),
      childId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "branch:disconnect", childId: crypto.randomUUID() });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    send(a, {
      type: "branch:grow",
      parentId: crypto.randomUUID(),
      content: "子",
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });

  it("前に枝を切って保存したフリーボードでも、つないで外せる", async () => {
    const { roomId, a, b } = await setup("free");
    const parent = await writeNote(a, [b], "親");
    const child = await writeNote(a, [b], "子");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "INSERT INTO board_features(id, pen, branch) VALUES(1, 1, 0) ON CONFLICT(id) DO UPDATE SET branch = 0",
      ),
    );
    send(a, { type: "branch:connect", parentId: parent.id, childId: child.id });
    expect(await replyOf(b, "branch:added")).toMatchObject({
      branch: { parentId: parent.id, childId: child.id },
    });
    send(a, { type: "branch:disconnect", childId: child.id });
    expect(await replyOf(b, "branch:deleted")).toMatchObject({
      childId: child.id,
    });
  });

  it("外された人の接続からは伸ばす・つなぐ・外すができず、ほかの人の枝も届かない", async () => {
    const { roomId, peer, a, b } = await setup("free");
    const parent = await writeNote(a, [b], "親");
    const child = await writeNote(a, [b], "子");
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("DELETE FROM members WHERE user_id=?", peer.sub),
    );
    send(b, {
      type: "branch:grow",
      parentId: parent.id,
      content: "子2",
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    send(b, { type: "branch:connect", parentId: parent.id, childId: child.id });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "branch:connect", parentId: parent.id, childId: child.id });
    await replyOf(a, "branch:added");
    send(b, { type: "branch:disconnect", childId: child.id });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });
    send(a, { type: "branch:disconnect", childId: child.id });
    await replyOf(a, "branch:deleted");
    await expect(replyOf(b, "branch:added")).rejects.toThrow();
  });

  it("見られない付箋につながる枝は、入室時にも変わったときにも渡さない", async () => {
    const { roomId, peer, a, b } = await setup("free");
    const parent = await writeNote(a, [b], "親");
    const child = await writeNote(a, [b], "子");
    send(a, { type: "branch:connect", parentId: parent.id, childId: child.id });
    await replyOf(b, "branch:added");
    // フリーボードに今は無いが、共有から外れた付箋を想定する。
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "UPDATE notes SET visibility='private' WHERE id=?",
        child.id,
      ),
    );
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    const snapshot = (await again.next()) as Message;
    expect(snapshot.branches).toEqual([]);
    send(a, { type: "branch:disconnect", childId: child.id });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    await expect(replyOf(b, "branch:deleted")).rejects.toThrow();
  });

  it("前に入れる兄弟に見えない付箋を指しても、その id は配らず最後へ置く", async () => {
    const { roomId, peer, a, b } = await setup("free");
    const parent = await writeNote(a, [b], "親");
    const ids: string[] = [];
    for (const content of ["動かす", "見える", "隠れる"]) {
      const child = await writeNote(a, [b], content);
      send(a, {
        type: "branch:connect",
        parentId: parent.id,
        childId: child.id,
      });
      await replyOf(a, "branch:added");
      await replyOf(b, "branch:added");
      ids.push(child.id);
    }
    const [moving, shown, hidden] = ids;
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "UPDATE notes SET visibility='private' WHERE id=?",
        hidden,
      ),
    );
    send(b, {
      type: "branch:connect",
      parentId: parent.id,
      childId: moving,
      beforeChildId: hidden,
    });
    expect(await replyOf(a, "branch:reordered")).toEqual({
      type: "branch:reordered",
      childId: moving,
      beforeChildId: null,
    });
    // 隠れた付箋を書いた本人ではない人の入室。
    const again = await connectRoomAs(peer, roomId);
    sockets.push(again);
    const snapshot = (await again.next()) as {
      branches?: { childId: string }[];
    };
    expect(snapshot.branches?.map((branch) => branch.childId)).toEqual([
      shown,
      moving,
    ]);
  });

  it("並びが変わらない並べ替えは、何も届けない", async () => {
    const { a, b } = await setup("free");
    const parent = await writeNote(a, [b], "親");
    const ids: string[] = [];
    for (const content of ["上", "下"]) {
      const child = await writeNote(a, [b], content);
      send(a, {
        type: "branch:connect",
        parentId: parent.id,
        childId: child.id,
      });
      await replyOf(a, "branch:added");
      await replyOf(b, "branch:added");
      ids.push(child.id);
    }
    send(a, {
      type: "branch:connect",
      parentId: parent.id,
      childId: ids[0],
      beforeChildId: ids[1],
    });
    await expect(replyOf(b, "branch:reordered")).rejects.toThrow();
  });

  it("付箋の上限に達したフリーボードでは、枝を伸ばして付箋を増やせない", async () => {
    const { roomId, a, b } = await setup("free");
    const parent = await writeNote(a, [b], "親");
    await runInRoomDO(roomId, (_room, state) => {
      const row = state.storage.sql
        .exec("SELECT * FROM notes WHERE id=?", parent.id)
        .one();
      for (let i = 1; i < FREE_BOARD_NOTE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO notes(id, author_id, content, visibility, color, x, y, stack_order, created_at, updated_at, phase, excluded) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
          crypto.randomUUID(),
          row.author_id,
          `付箋${i}`,
          "shared",
          row.color,
          0,
          0,
          i + 1,
          row.created_at,
          row.updated_at,
          row.phase,
          0,
        );
    });
    send(a, {
      type: "branch:grow",
      parentId: parent.id,
      content: "あふれる",
      operationId: crypto.randomUUID(),
    });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });

  it("流れに沿って進めるときの入室には枝を載せない", async () => {
    const { roomId, owner } = await setup("flow");
    const again = await connectRoomAs(owner, roomId);
    sockets.push(again);
    const snapshot = (await again.next()) as Message;
    expect(snapshot.branches).toBeUndefined();
  });
  describe("根の左右（マインドマップで左にも枝を生やす）", () => {
    const snapshotOf = async (user: TestUser, roomId: string) => {
      const socket = await connectRoomAs(user, roomId);
      sockets.push(socket);
      return (await socket.next()) as Message;
    };

    it("左へ伸ばした枝は、枝より先に左だと全員へ届け、入り直しても左に残す", async () => {
      const { roomId, owner, a, b } = await setup("free");
      const root = await writeNote(a, [b], "文化祭");
      send(b, {
        type: "branch:grow",
        parentId: root.id,
        content: "飾りつけ",
        side: "left",
        operationId: crypto.randomUUID(),
      });
      const child = (await replyOf(a, "note:inserted")).note as { id: string };
      // 枝が届いた時にはもう左だと分かっているよう、向きを先に届ける（右に一度出さない）。
      const order: string[] = [];
      for (let i = 0; i < 2; i++) {
        const message = (await Promise.race([
          a.next(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("届きませんでした。")), 2000),
          ),
        ])) as Message;
        order.push(message.type);
        if (message.type === "branch:sided")
          expect(message).toEqual({
            type: "branch:sided",
            childId: child.id,
            side: "left",
          });
      }
      expect(order).toEqual(["branch:sided", "branch:added"]);
      expect((await snapshotOf(owner, roomId)).leftBranches).toEqual([
        child.id,
      ]);
    });

    it("向きを付けずに伸ばした枝は右のまま、入室の左の一覧にも載せない", async () => {
      const { roomId, owner, a, b } = await setup("free");
      const root = await writeNote(a, [b], "文化祭");
      send(a, {
        type: "branch:grow",
        parentId: root.id,
        content: "食べ物",
        operationId: crypto.randomUUID(),
      });
      await replyOf(b, "branch:added");
      expect((await snapshotOf(owner, roomId)).leftBranches).toEqual([]);
    });

    it("同じ親のまま反対側へ運ぶと向きだけを届け、別の親へつなぎ直すと右に戻す", async () => {
      const { roomId, owner, a, b } = await setup("free");
      const root = await writeNote(a, [b], "文化祭");
      const other = await writeNote(a, [b], "別の根");
      const child = await writeNote(a, [b], "展示");
      send(a, { type: "branch:connect", parentId: root.id, childId: child.id });
      await replyOf(b, "branch:added");
      send(a, {
        type: "branch:connect",
        parentId: root.id,
        childId: child.id,
        beforeChildId: null,
        side: "left",
      });
      expect(await replyOf(b, "branch:sided")).toEqual({
        type: "branch:sided",
        childId: child.id,
        side: "left",
      });
      expect((await snapshotOf(owner, roomId)).leftBranches).toEqual([
        child.id,
      ]);
      send(a, {
        type: "branch:connect",
        parentId: root.id,
        childId: child.id,
        side: "right",
      });
      expect(await replyOf(b, "branch:sided")).toMatchObject({
        side: "right",
      });
      send(a, {
        type: "branch:connect",
        parentId: root.id,
        childId: child.id,
        side: "left",
      });
      await replyOf(b, "branch:sided");
      send(a, {
        type: "branch:connect",
        parentId: other.id,
        childId: child.id,
      });
      await replyOf(b, "branch:added");
      expect((await snapshotOf(owner, roomId)).leftBranches).toEqual([]);
    });

    it("左右のどちらでもない向きは受けない", async () => {
      const { a, b } = await setup("free");
      const root = await writeNote(a, [b], "文化祭");
      send(a, {
        type: "branch:grow",
        parentId: root.id,
        content: "上へ",
        side: "up",
        operationId: crypto.randomUUID(),
      });
      expect(await replyOf(a, "error")).toBeDefined();
      await expect(replyOf(b, "note:inserted")).rejects.toThrow();
    });

    it("見られない付箋の向きは、入室時に渡さない", async () => {
      const { roomId, owner, peer, a, b } = await setup("free");
      const root = await writeNote(a, [b], "文化祭");
      const child = await writeNote(a, [b], "展示");
      send(a, {
        type: "branch:connect",
        parentId: root.id,
        childId: child.id,
        side: "left",
      });
      await replyOf(b, "branch:added");
      await runInRoomDO(roomId, (_room, state) =>
        state.storage.sql.exec(
          "UPDATE notes SET visibility='private', author_id=? WHERE id=?",
          owner.sub,
          child.id,
        ),
      );
      expect((await snapshotOf(peer, roomId)).leftBranches).toEqual([]);
    });
  });
});
