// フリーボードで消した付箋を、消した本人が元に戻す（note:undelete）。
// 戻すと、位置・色・グループ・枝・票がそろって全員の板に戻る。
// 消した本人以外・流れに沿って進めるとき・同じ付箋を二度は戻せない。
import { afterEach, describe, expect, it } from "vitest";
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
  return { roomId, owner, a, b };
}

type Note = {
  id: string;
  x: number;
  y: number;
  color: string;
  content: string;
  dotVotes: { subjective: { count: number } };
};

async function writeNote(a: RoomSocket, b: RoomSocket, content: string) {
  send(a, { type: "note:create", content, operationId: crypto.randomUUID() });
  const created = await replyOf(a, "note:inserted");
  await replyOf(b, "note:inserted");
  return created.note as Note;
}

// グループから抜けた知らせは、消した知らせより先に届く。相手の画面の知らせは各テストで読む。
async function deleteNote(a: RoomSocket, noteId: string) {
  send(a, { type: "note:delete", noteId });
  await replyOf(a, "note:deleted");
}

function group(id: string, name: string, noteIds: string[]) {
  const now = new Date().toISOString();
  return { id, name, noteIds, createdAt: now, updatedAt: now };
}

describe("フリーボードで消した付箋を元に戻す", () => {
  it("消した本人が戻すと、同じ付箋が同じ位置と色で全員の板に戻る", async () => {
    const { a, b } = await setup("free");
    const note = await writeNote(a, b, "古着の交換会");
    send(a, { type: "note:move", noteId: note.id, x: 640, y: 420 });
    await replyOf(b, "note:updated");
    await deleteNote(a, note.id);

    send(a, { type: "note:undelete", noteId: note.id });
    const restored = (await replyOf(b, "note:inserted")).note as Note;
    expect(restored).toMatchObject({
      id: note.id,
      content: "古着の交換会",
      color: note.color,
      x: 640,
      y: 420,
    });
    await replyOf(a, "note:inserted");
  });

  it("消した付箋が入っていたグループと、つながっていた枝と、貼られた票も戻る", async () => {
    const { a, b } = await setup("free");
    const one = await writeNote(a, b, "一");
    const two = await writeNote(a, b, "二");
    const three = await writeNote(a, b, "三");
    const groupId = crypto.randomUUID();
    send(a, {
      type: "group:create",
      group: group(groupId, "まとめ", [one.id, two.id, three.id]),
    });
    await replyOf(b, "group:updated");
    send(a, { type: "branch:connect", parentId: one.id, childId: two.id });
    await replyOf(b, "branch:added");
    send(a, { type: "branch:connect", parentId: two.id, childId: three.id });
    await replyOf(b, "branch:added");
    send(b, {
      type: "note:vote-sticker:add",
      noteId: two.id,
      stickerId: crypto.randomUUID(),
      kind: "subjective",
      x: 0.5,
      y: 0.5,
    });
    await replyOf(a, "note:updated");
    await deleteNote(a, two.id);
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: { id: groupId, noteIds: [one.id, three.id] },
    });

    send(a, { type: "note:undelete", noteId: two.id });
    expect(await replyOf(b, "note:inserted")).toMatchObject({
      note: { id: two.id, dotVotes: { subjective: { count: 1 } } },
    });
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: {
        id: groupId,
        name: "まとめ",
        noteIds: [one.id, three.id, two.id],
      },
    });
    const branches = [
      await replyOf(b, "branch:added"),
      await replyOf(b, "branch:added"),
    ].map((message) => message.branch);
    expect(branches).toEqual(
      expect.arrayContaining([
        { parentId: one.id, childId: two.id },
        { parentId: two.id, childId: three.id },
      ]),
    );
  });

  it("根の左へ伸ばしていた枝の付箋を戻すと、左のまま戻る", async () => {
    const { a, b } = await setup("free");
    const root = await writeNote(a, b, "根");
    const left = await writeNote(a, b, "左");
    send(a, {
      type: "branch:connect",
      parentId: root.id,
      childId: left.id,
      side: "left",
    });
    await replyOf(b, "branch:added");
    await deleteNote(a, left.id);
    send(a, { type: "note:undelete", noteId: left.id });
    await replyOf(b, "note:inserted");
    expect(await replyOf(b, "branch:sided")).toEqual({
      type: "branch:sided",
      childId: left.id,
      side: "left",
    });
    expect(await replyOf(b, "branch:added")).toMatchObject({
      branch: { parentId: root.id, childId: left.id },
    });
  });

  it("2 枚のグループが消したことで解けていたら、同じ名前のグループを作り直す", async () => {
    const { a, b } = await setup("free");
    const one = await writeNote(a, b, "一");
    const two = await writeNote(a, b, "二");
    const groupId = crypto.randomUUID();
    send(a, {
      type: "group:create",
      group: group(groupId, "ふたり", [one.id, two.id]),
    });
    await replyOf(b, "group:updated");
    await deleteNote(a, one.id);
    await replyOf(b, "group:deleted");

    send(a, { type: "note:undelete", noteId: one.id });
    await replyOf(b, "note:inserted");
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: { id: groupId, name: "ふたり", noteIds: [two.id, one.id] },
    });
  });

  it("グループを確定した後に戻すと、付箋だけが戻り、グループは変えない", async () => {
    const { roomId, a, b } = await setup("free");
    const one = await writeNote(a, b, "一");
    const two = await writeNote(a, b, "二");
    const three = await writeNote(a, b, "三");
    const groupId = crypto.randomUUID();
    send(a, {
      type: "group:create",
      group: group(groupId, "まとめ", [one.id, two.id, three.id]),
    });
    await replyOf(b, "group:updated");
    await deleteNote(a, one.id);
    await replyOf(b, "group:updated");
    send(b, {
      type: "room:board-features",
      features: { pen: true, groupingEditable: false },
      operationId: crypto.randomUUID(),
    });
    await replyOf(a, "room:board-features-changed");

    send(a, { type: "note:undelete", noteId: one.id });
    await replyOf(b, "note:inserted");
    const stored = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec("SELECT note_ids FROM groups").toArray(),
    );
    expect(stored.map((row) => JSON.parse(String(row.note_ids)))).toEqual([
      [two.id, three.id],
    ]);
  });

  it("消した後に残りの付箋が別のグループに入っていたら、グループは作り直さない", async () => {
    const { a, b } = await setup("free");
    const one = await writeNote(a, b, "一");
    const two = await writeNote(a, b, "二");
    const three = await writeNote(a, b, "三");
    send(a, {
      type: "group:create",
      group: group(crypto.randomUUID(), "前", [one.id, two.id]),
    });
    await replyOf(b, "group:updated");
    await deleteNote(a, one.id);
    await replyOf(b, "group:deleted");
    const otherId = crypto.randomUUID();
    send(a, {
      type: "group:create",
      group: group(otherId, "後", [two.id, three.id]),
    });
    await replyOf(b, "group:updated");

    send(a, { type: "note:undelete", noteId: one.id });
    await replyOf(b, "note:inserted");
    // 戻した付箋はどのグループにも入らない。次に届くのは自分で送った名前の変更だけ。
    send(a, { type: "group:update-name", groupId: otherId, name: "後で" });
    expect(await replyOf(b, "group:updated")).toMatchObject({
      group: { id: otherId, name: "後で", noteIds: [two.id, three.id] },
    });
  });

  it("消した後に貼った人が票を別の付箋へ使っていたら、上限を超える票は戻さない", async () => {
    const { a, b } = await setup("free");
    const one = await writeNote(a, b, "一");
    const two = await writeNote(a, b, "二");
    const sticker = (noteId: string) => ({
      type: "note:vote-sticker:add",
      noteId,
      stickerId: crypto.randomUUID(),
      kind: "subjective",
      x: 0.5,
      y: 0.5,
    });
    send(b, sticker(two.id));
    await replyOf(b, "note:updated");
    await deleteNote(a, two.id);
    await replyOf(b, "note:deleted");
    // イチオシ！は 1 票まで。消えて戻ってきた 1 票を、別の付箋に貼り直す。
    send(b, sticker(one.id));
    await replyOf(b, "note:updated");

    send(a, { type: "note:undelete", noteId: two.id });
    expect(await replyOf(b, "note:inserted")).toMatchObject({
      note: { id: two.id, dotVotes: { subjective: { count: 0 } } },
    });
  });

  it("消した本人のほかは戻せず、同じ付箋は二度戻せない", async () => {
    const { a, b } = await setup("free");
    const note = await writeNote(a, b, "一");
    await deleteNote(a, note.id);

    send(b, { type: "note:undelete", noteId: note.id });
    expect(await replyOf(b, "error")).toMatchObject({ code: "forbidden" });

    send(a, { type: "note:undelete", noteId: note.id });
    await replyOf(a, "note:inserted");
    send(a, { type: "note:undelete", noteId: note.id });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });

  it("消してから 30 分を過ぎたら戻せず、控えも残さない", async () => {
    const { roomId, a, b } = await setup("free");
    const note = await writeNote(a, b, "一");
    await deleteNote(a, note.id);
    await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql.exec(
        "UPDATE deleted_notes SET deleted_at = ?1",
        Date.now() - 31 * 60_000,
      ),
    );
    send(a, { type: "note:undelete", noteId: note.id });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    const left = await runInRoomDO(roomId, (_room, state) =>
      Number(
        state.storage.sql.exec("SELECT COUNT(*) AS n FROM deleted_notes").one()
          .n,
      ),
    );
    expect(left).toBe(0);
  });

  it(`板が ${FREE_BOARD_NOTE_LIMIT} 枚でいっぱいなら戻さず、本人が直せる失敗として知らせる`, async () => {
    const { roomId, owner, a, b } = await setup("free");
    const note = await writeNote(a, b, "一");
    await deleteNote(a, note.id);
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < FREE_BOARD_NOTE_LIMIT; i++)
        state.storage.sql.exec(
          "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'埋める','shared','yellow',0,0,3,'now','now')",
          crypto.randomUUID(),
          owner.sub,
        );
    });
    send(a, { type: "note:undelete", noteId: note.id });
    expect(await replyOf(a, "error")).toMatchObject({
      code: "forbidden",
      kind: "failure",
    });
  });

  it("消していない付箋の id では戻せない", async () => {
    const { a } = await setup("free");
    send(a, { type: "note:undelete", noteId: crypto.randomUUID() });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
  });

  it("流れに沿って進めるときは戻せない", async () => {
    const { a, b } = await setup("flow");
    send(a, {
      type: "note:create",
      content: "一",
      operationId: crypto.randomUUID(),
    });
    const created = (await replyOf(a, "note:inserted")).note as Note;
    send(a, { type: "note:delete", noteId: created.id });
    await replyOf(a, "note:deleted");
    send(a, { type: "note:undelete", noteId: created.id });
    expect(await replyOf(a, "error")).toMatchObject({ code: "forbidden" });
    expect(b).toBeDefined();
  });
});
