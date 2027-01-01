// 付箋のコメント。書く・共有のステップ以外で、全員の板に出ている付箋へ補足を書き添える。
// 書いた中身は付箋と同じ相手に届き、入り直しても残る。誰が書いたかは配らず、
// 本人の接続にだけ「自分の」印を返す（自分のコメントを消すため）。
import { afterEach, describe, expect, it } from "vitest";
import {
  NOTE_COMMENT_MAX_LENGTH,
  NOTE_COMMENTS_PER_NOTE_MAX,
} from "../../contracts/note-comment";
import type { RoomPhase } from "../../contracts/phase";
import type { ServerMessage } from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { insertNote } from "./notes";
import { savePhase } from "./phase-store";
import { saveTimerState } from "./timer";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

const SHARED = "a0000000-0000-4000-8000-000000000001";
const PRIVATE = "a0000000-0000-4000-8000-000000000002";
const OTHER_PHASE = "a0000000-0000-4000-8000-000000000003";

function guest(name: string): TestUser {
  return { sub: crypto.randomUUID(), kind: "guest", email: null, name };
}
function send(socket: RoomSocket, message: Record<string, unknown>) {
  socket.ws.send(JSON.stringify(message));
}
async function replyOf<T extends ServerMessage["type"]>(
  socket: RoomSocket,
  type: T,
  waitMs = 2000,
): Promise<Extract<ServerMessage, { type: T }>> {
  for (let i = 0; i < 30; i++) {
    const message = await Promise.race([
      socket.next(),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`${type} が届きませんでした。`)),
          waitMs,
        ),
      ),
    ]);
    if (message.type === type)
      return message as Extract<ServerMessage, { type: T }>;
  }
  throw new Error(`${type} が届きませんでした。`);
}

// 2 人のルームを、全員の板の付箋 1 枚・書いた本人だけの付箋 1 枚・前のフェーズの付箋 1 枚で用意する。
async function setup(phase: RoomPhase = { kind: "step", phase: 1, step: 3 }) {
  const owner = guest("はな");
  const peer = guest("たろう");
  const { roomId, inviteCode } = await createRoomAs(owner);
  await joinRoomAs(peer, inviteCode);
  const notePhase = phase.kind === "step" ? phase.phase : 3;
  await runInRoomDO(roomId, (_room, state) => {
    const sql = state.storage.sql;
    const base = {
      author_id: owner.sub,
      color: "yellow" as const,
      font_size: 14,
      x: 0,
      y: 0,
      excluded: false,
      created_at: "now",
      updated_at: "now",
    };
    insertNote(sql, {
      ...base,
      id: SHARED,
      content: "全員の板の付箋",
      visibility: "shared",
      stack_order: 0,
      phase: notePhase,
    });
    insertNote(sql, {
      ...base,
      id: PRIVATE,
      content: "本人だけの付箋",
      visibility: "private",
      stack_order: 1,
      phase: notePhase,
    });
    insertNote(sql, {
      ...base,
      id: OTHER_PHASE,
      content: "別のフェーズの付箋",
      visibility: "shared",
      stack_order: 2,
      phase: notePhase === 1 ? 2 : 1,
    });
    if (phase.kind !== "lobby") savePhase(sql, phase);
  });
  const a = await connectRoomAs(owner, roomId);
  const b = await connectRoomAs(peer, roomId);
  sockets.push(a, b);
  await replyOf(a, "snapshot");
  await replyOf(b, "snapshot");
  return { roomId, owner, peer, a, b };
}

function addComment(
  socket: RoomSocket,
  body: string,
  noteId = SHARED,
  commentId: string = crypto.randomUUID(),
) {
  send(socket, { type: "note:comment:add", noteId, commentId, body });
  return commentId;
}

async function storedComments(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    state.storage.sql
      .exec<{ id: string; note_id: string; body: string }>(
        "SELECT id, note_id, body FROM note_comments ORDER BY created_at, rowid",
      )
      .toArray(),
  );
}

describe("付箋のコメント", () => {
  it("整理のステップで書いたコメントは全員の付箋に届き、書いた本人にだけ自分の印が付く", async () => {
    const { owner, a, b } = await setup();
    const commentId = addComment(b, "ゼミの外の人とも、という意味");

    const toWriter = await replyOf(b, "note:updated");
    const toOther = await replyOf(a, "note:updated");

    expect(toWriter.note.id).toBe(SHARED);
    expect(toWriter.note.comments).toEqual([
      {
        id: commentId,
        body: "ゼミの外の人とも、という意味",
        createdAt: expect.any(String),
        mine: true,
      },
    ]);
    expect(toOther.note.comments).toEqual([
      {
        id: commentId,
        body: "ゼミの外の人とも、という意味",
        createdAt: expect.any(String),
      },
    ]);
    // 付箋の作者（owner）は付箋のものとして届くが、コメントの書き手はどこにも入らない。
    expect(toOther.note.authorId).toBe(owner.sub);
  });

  it("届くコメントのどこにも書き手の ID が入らない", async () => {
    const { peer, a, b } = await setup();
    addComment(b, "補足です");
    const toOther = await replyOf(a, "note:updated");
    expect(JSON.stringify(toOther.note.comments)).not.toContain(peer.sub);
  });

  it("入り直した人のスナップショットにコメントが残り、本人にだけ自分の印が付く", async () => {
    const { roomId, owner, peer, a, b } = await setup();
    const commentId = addComment(b, "補足です");
    await replyOf(a, "note:updated");

    const again = await connectRoomAs(peer, roomId);
    const other = await connectRoomAs(owner, roomId);
    sockets.push(again, other);
    const mine = (await replyOf(again, "snapshot")).notes.find(
      (note) => note.id === SHARED,
    );
    const theirs = (await replyOf(other, "snapshot")).notes.find(
      (note) => note.id === SHARED,
    );

    expect(mine?.comments).toEqual([
      expect.objectContaining({ id: commentId, mine: true }),
    ]);
    expect(theirs?.comments).toEqual([
      { id: commentId, body: "補足です", createdAt: expect.any(String) },
    ]);
  });

  it("書いた本人だけに戻った付箋のコメントは、ほかの人のスナップショットに入らない", async () => {
    const { roomId, owner, peer, a, b } = await setup();
    addComment(b, "補足です");
    await replyOf(a, "note:updated");
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "UPDATE notes SET visibility = 'private' WHERE id = ?",
        SHARED,
      );
    });

    const other = await connectRoomAs(peer, roomId);
    const author = await connectRoomAs(owner, roomId);
    sockets.push(other, author);
    const toOther = JSON.stringify(await replyOf(other, "snapshot"));
    const toAuthor = (await replyOf(author, "snapshot")).notes.find(
      (note) => note.id === SHARED,
    );

    expect(toOther).not.toContain("補足です");
    expect(toAuthor?.comments).toEqual([
      {
        id: expect.any(String),
        body: "補足です",
        createdAt: expect.any(String),
      },
    ]);
  });

  it("書いた順に並ぶ", async () => {
    const { a, b } = await setup();
    addComment(a, "1 つ目");
    await replyOf(a, "note:updated");
    await replyOf(b, "note:updated");
    addComment(b, "2 つ目");
    const latest = await replyOf(a, "note:updated");
    expect(latest.note.comments?.map((comment) => comment.body)).toEqual([
      "1 つ目",
      "2 つ目",
    ]);
  });

  it.each<[string, RoomPhase]>([
    ["投票", { kind: "step", phase: 1, step: 4 }],
    ["決定", { kind: "step", phase: 1, step: 5 }],
    ["2軸", { kind: "step", phase: 3, step: 3 }],
    ["フリーボード", { kind: "free" }],
  ])("%s でも書ける（タイマーが動いていなくても）", async (_name, phase) => {
    const { roomId, a, b } = await setup(phase);
    addComment(b, "補足です");
    await replyOf(a, "note:updated");
    expect(await storedComments(roomId)).toHaveLength(1);
  });

  it.each<[string, RoomPhase]>([
    ["開始待ち", { kind: "lobby" }],
    ["書くステップ", { kind: "step", phase: 1, step: 1 }],
    ["共有のステップ", { kind: "step", phase: 1, step: 2 }],
  ])("%s では書けない", async (_name, phase) => {
    const { roomId, b } = await setup(phase);
    addComment(b, "補足です");
    expect((await replyOf(b, "error")).code).toBe("forbidden");
    expect(await storedComments(roomId)).toEqual([]);
  });

  it("書いた本人だけの付箋には、ほかの人も本人もコメントできない", async () => {
    const { roomId, a, b } = await setup();
    addComment(b, "見えない付箋へ", PRIVATE);
    expect((await replyOf(b, "error")).code).toBe("forbidden");
    addComment(a, "自分の下書きへ", PRIVATE);
    expect((await replyOf(a, "error")).code).toBe("forbidden");
    expect(await storedComments(roomId)).toEqual([]);
  });

  it("今のフェーズでない付箋・無い付箋にはコメントできない", async () => {
    const { roomId, b } = await setup();
    addComment(b, "前のフェーズへ", OTHER_PHASE);
    expect((await replyOf(b, "error")).code).toBe("forbidden");
    addComment(b, "無い付箋へ", crypto.randomUUID());
    expect((await replyOf(b, "error")).code).toBe("not-found");
    expect(await storedComments(roomId)).toEqual([]);
  });

  it("ルームから外れた人の接続からは書けない", async () => {
    const { roomId, peer, a, b } = await setup();
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec("DELETE FROM members WHERE user_id = ?", peer.sub);
    });
    addComment(b, "外れた後に");
    expect((await replyOf(b, "error")).code).toBe("forbidden");
    expect(await storedComments(roomId)).toEqual([]);
    // 残った人は今までどおり書ける。
    addComment(a, "残った人から");
    await replyOf(a, "note:updated");
  });

  it(`本文が空・${NOTE_COMMENT_MAX_LENGTH} 文字を超えるコメントは保存しない`, async () => {
    const { roomId, b } = await setup();
    addComment(b, "   ");
    expect((await replyOf(b, "error")).code).toBe("invalid-message");
    addComment(b, "あ".repeat(NOTE_COMMENT_MAX_LENGTH + 1));
    expect((await replyOf(b, "error")).code).toBe("invalid-message");
    expect(await storedComments(roomId)).toEqual([]);
  });

  it("同じ ID のコメントは 2 回保存しない（送り直しても増えない）", async () => {
    const { roomId, a, b } = await setup();
    const commentId = addComment(b, "補足です");
    await replyOf(a, "note:updated");
    addComment(b, "書き換えたつもり", SHARED, commentId);
    // 別の人が同じ ID を使っても、先に書かれたコメントを書き換えない。
    addComment(a, "乗っ取り", SHARED, commentId);
    addComment(a, "次のコメント");
    let latest = await replyOf(b, "note:updated");
    while ((latest.note.comments?.length ?? 0) < 2)
      latest = await replyOf(b, "note:updated");
    expect((await storedComments(roomId)).map((row) => row.body)).toEqual([
      "補足です",
      "次のコメント",
    ]);
  });

  it(`1 枚の付箋のコメントは ${NOTE_COMMENTS_PER_NOTE_MAX} 件までで、超えた分は保存しない`, async () => {
    const { roomId, b } = await setup();
    await runInRoomDO(roomId, (_room, state) => {
      for (let i = 0; i < NOTE_COMMENTS_PER_NOTE_MAX; i++)
        state.storage.sql.exec(
          "INSERT INTO note_comments(id, note_id, author_id, body, created_at) VALUES(?, ?, ?, ?, ?)",
          crypto.randomUUID(),
          SHARED,
          crypto.randomUUID(),
          `コメント${i}`,
          i,
        );
    });
    addComment(b, "あふれる 1 件");
    const error = await replyOf(b, "error");
    expect(error.code).toBe("forbidden");
    // 本人が知る必要のある失敗として帯に出す。操作の ID を付けると画面は帯を出さずに捨てる。
    expect(error.kind).toBe("failure");
    expect(error.operationId).toBeUndefined();
    expect(await storedComments(roomId)).toHaveLength(
      NOTE_COMMENTS_PER_NOTE_MAX,
    );
  });

  it("ほかの人のコメントは消せず、自分のコメントは消せて全員の付箋から無くなる", async () => {
    const { roomId, a, b } = await setup();
    const commentId = addComment(b, "補足です");
    await replyOf(a, "note:updated");
    await replyOf(b, "note:updated");

    send(a, { type: "note:comment:delete", commentId });
    expect((await replyOf(a, "error")).code).toBe("forbidden");
    expect(await storedComments(roomId)).toHaveLength(1);

    send(b, { type: "note:comment:delete", commentId });
    expect((await replyOf(a, "note:updated")).note.comments ?? []).toEqual([]);
    expect((await replyOf(b, "note:updated")).note.comments ?? []).toEqual([]);
    expect(await storedComments(roomId)).toEqual([]);
  });

  it("書けないステップ（共有）では自分のコメントも消せない", async () => {
    const { roomId, a, b } = await setup();
    const commentId = addComment(b, "補足です");
    await replyOf(a, "note:updated");
    await runInRoomDO(roomId, (_room, state) => {
      savePhase(state.storage.sql, { kind: "step", phase: 1, step: 2 });
    });
    send(b, { type: "note:comment:delete", commentId });
    expect((await replyOf(b, "error")).code).toBe("forbidden");
    expect(await storedComments(roomId)).toHaveLength(1);
  });

  it("書いた本人だけに戻った付箋のコメントは、書いた人も消せない", async () => {
    const { roomId, a, b } = await setup();
    const commentId = addComment(b, "補足です");
    await replyOf(a, "note:updated");
    await replyOf(b, "note:updated");
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "UPDATE notes SET visibility = 'private' WHERE id = ?",
        SHARED,
      );
    });
    send(b, { type: "note:comment:delete", commentId });
    expect((await replyOf(b, "error")).code).toBe("forbidden");
    expect(await storedComments(roomId)).toHaveLength(1);
  });

  it("別のフェーズの付箋に残ったコメントは消せない", async () => {
    const { roomId, peer, b } = await setup();
    const commentId = crypto.randomUUID();
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO note_comments(id, note_id, author_id, body, created_at) VALUES(?, ?, ?, ?, ?)",
        commentId,
        OTHER_PHASE,
        peer.sub,
        "前のフェーズの補足",
        1,
      );
    });
    send(b, { type: "note:comment:delete", commentId });
    expect((await replyOf(b, "error")).code).toBe("forbidden");
    expect(await storedComments(roomId)).toHaveLength(1);
  });

  it("付箋を動かした知らせに載るコメントにも、書き手の ID とほかの人の印が入らない", async () => {
    const { roomId, peer, a, b } = await setup({ kind: "free" });
    await runInRoomDO(roomId, (_room, state) => {
      saveTimerState(state.storage.sql, {
        status: "running",
        durationMs: 600_000,
        endsAt: Date.now() + 600_000,
      });
    });
    addComment(b, "補足です");
    await replyOf(a, "note:updated");
    await replyOf(b, "note:updated");

    send(b, { type: "note:move", noteId: SHARED, x: 320, y: 240 });
    const moved = await Promise.race([
      replyOf(a, "note:updated"),
      replyOf(a, "notes:moved"),
    ]);
    const text = JSON.stringify(moved);
    expect(text).toContain("補足です");
    expect(text).not.toContain(peer.sub);
    expect(text).not.toContain('"mine"');
  });

  it("退会した人のコメントは付箋に残し、本人とのつながりだけを切る", async () => {
    const { roomId, peer, a, b } = await setup();
    addComment(b, "補足です");
    await replyOf(a, "note:updated");
    const rows = await runInRoomDO(roomId, async (room, state) => {
      await room.forgetAccount(peer.sub);
      return state.storage.sql
        .exec("SELECT author_id, body FROM note_comments")
        .toArray();
    });
    expect(rows).toEqual([{ author_id: "", body: "補足です" }]);
  });

  it("フリーボードで付箋を消すとコメントも消え、元に戻すとコメントごと戻る", async () => {
    const { roomId, a, b } = await setup({ kind: "free" });
    // 付箋を消す・戻すのは盤面の操作なので、タイマーが動いている間だけ受ける。
    await runInRoomDO(roomId, (_room, state) => {
      saveTimerState(state.storage.sql, {
        status: "running",
        durationMs: 600_000,
        endsAt: Date.now() + 600_000,
      });
    });
    const commentId = addComment(b, "補足です");
    await replyOf(a, "note:updated");

    send(a, { type: "note:delete", noteId: SHARED });
    await replyOf(b, "note:deleted");
    expect(await storedComments(roomId)).toEqual([]);

    send(a, { type: "note:undelete", noteId: SHARED });
    const restored = await replyOf(b, "note:inserted");
    expect(restored.note.comments).toEqual([
      expect.objectContaining({ id: commentId, body: "補足です", mine: true }),
    ]);
    expect(await storedComments(roomId)).toHaveLength(1);
  });

  it("消した付箋のコメントと同じ ID を別の付箋に使われても、戻した付箋にほかの人のコメントが戻る", async () => {
    const { roomId, owner, a, b } = await setup({ kind: "free" });
    const ANOTHER = "a0000000-0000-4000-8000-000000000004";
    await runInRoomDO(roomId, (_room, state) => {
      saveTimerState(state.storage.sql, {
        status: "running",
        durationMs: 600_000,
        endsAt: Date.now() + 600_000,
      });
      insertNote(state.storage.sql, {
        id: ANOTHER,
        author_id: owner.sub,
        content: "別の付箋",
        color: "yellow",
        font_size: 14,
        x: 400,
        y: 0,
        excluded: false,
        visibility: "shared",
        stack_order: 3,
        phase: 3,
        created_at: "now",
        updated_at: "now",
      });
    });
    const commentId = addComment(b, "ほかの人の補足");
    await replyOf(a, "note:updated");
    await replyOf(b, "note:updated");

    // 付箋を書いた人が消し、控えにあるコメントの ID を別の付箋で先に使ってから戻す。
    send(a, { type: "note:delete", noteId: SHARED });
    await replyOf(b, "note:deleted");
    addComment(a, "同じ ID を先に使う", ANOTHER, commentId);
    await replyOf(b, "note:updated");
    send(a, { type: "note:undelete", noteId: SHARED });
    const restored = await replyOf(b, "note:inserted");

    expect(restored.note.comments).toEqual([
      expect.objectContaining({ body: "ほかの人の補足", mine: true }),
    ]);
    expect(
      (await storedComments(roomId)).map((row) => row.body).sort(),
    ).toEqual(["ほかの人の補足", "同じ ID を先に使う"].sort());
  });
});
