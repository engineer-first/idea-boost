// 参加者がつないだ AI が、MCP の道具だけで進行中のルームに参加者として入り、付箋を書き、投票することを確かめる（ADR 0055）。
// 1 人 + AI で、開始から成果の公開まで既定の流れを通す。AI は進められず、AI の席は進む条件に数えない。

import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  AI_NOTES_PER_STEP,
  AI_SEAT_CALL_LIMIT,
  AI_WAIT_MAX_SECONDS,
  type AiRoomView,
} from "../contracts/ai-participant";
import type { RoomPhase } from "../contracts/phase";
import type {
  ClientMessage,
  ProtocolNote,
  ServerMessage,
} from "../contracts/room-protocol";
import type { ApiWorkerEnv } from "./api-worker";
import {
  connectAi,
  connectAiTokens,
  mcpRpc,
  mcpTool,
  refreshAiTokens,
  type ToolCallResult,
} from "./mcp/mcp-test-client";
import { disconnectAi, listAiConnections } from "./mcp/oauth-gateway";
import { runRoomTool } from "./mcp/room-mcp-tools";
import { savePhase } from "./room/phase-store";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  sessionCookieFor,
  startTimerForTest,
  type TestUser,
} from "./test-helpers";

const owner: TestUser = {
  sub: "a1111111-1111-4111-8111-111111111111",
  name: "持ち主",
  email: "owner@test.invalid",
};
const visitor: TestUser = {
  sub: "a2222222-2222-4222-8222-222222222222",
  name: "来訪者",
  email: "visitor@test.invalid",
};

type Snapshot = Extract<ServerMessage, { type: "snapshot" }>;

function view(result: ToolCallResult): AiRoomView {
  expect(result.isError, result.content[0]?.text).toBeFalsy();
  return result.structuredContent as AiRoomView;
}
function refusal(result: ToolCallResult): string {
  expect(result.isError).toBe(true);
  return result.content[0]?.text ?? "";
}

/** 人の画面と同じ WebSocket の操作。受け取った snapshot と付箋を覚える。 */
class Person {
  phase: RoomPhase = { kind: "lobby" };
  phaseRevision = 0;
  notes = new Map<string, ProtocolNote>();
  snapshot: Snapshot | null = null;
  private constructor(
    readonly socket: RoomSocket,
    readonly roomId: string,
  ) {}
  static async connect(user: TestUser, roomId: string): Promise<Person> {
    const person = new Person(await connectRoomAs(user, roomId), roomId);
    await person.until("snapshot");
    return person;
  }
  lastSent = "";
  send(message: ClientMessage) {
    this.lastSent = `${message.type} @ ${JSON.stringify(this.phase)}`;
    this.socket.ws.send(JSON.stringify(message));
  }
  private absorb(message: ServerMessage) {
    if (message.type === "snapshot") {
      this.snapshot = message;
      this.phase = message.phase;
      this.phaseRevision = message.phaseRevision;
      this.notes = new Map(message.notes.map((note) => [note.id, note]));
    }
    if (message.type === "phase:updated") {
      this.phase = message.phase;
      this.phaseRevision = message.phaseRevision;
    }
    if (message.type === "note:inserted" || message.type === "note:updated")
      this.notes.set(message.note.id, message.note);
  }
  async until<T extends ServerMessage["type"]>(
    type: T,
    match: (message: Extract<ServerMessage, { type: T }>) => boolean = () =>
      true,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    for (;;) {
      const message = await this.socket.next();
      this.absorb(message);
      if (message.type === "error" && type !== "error")
        throw new Error(
          `error が届きました: ${message.message}（${this.lastSent}）`,
        );
      if (
        message.type === type &&
        match(message as Extract<ServerMessage, { type: T }>)
      )
        return message as Extract<ServerMessage, { type: T }>;
    }
  }
  async write(content: string): Promise<ProtocolNote> {
    const operationId = crypto.randomUUID();
    this.send({ type: "note:create", content, operationId });
    return (
      await this.until("note:inserted", (m) => m.operationId === operationId)
    ).note;
  }
  /** 次のステップへ。予告は connectRoomAs の既定で時間が過ぎたことになる。 */
  async next(): Promise<void> {
    const before = this.phaseRevision;
    this.send({
      type: "phase:next",
      expectedPhase: this.phase,
      expectedRevision: this.phaseRevision,
    });
    // 工程が移ると snapshot（受信者ごとの付箋）が先に届き、phase:updated が続く。
    await this.until("phase:updated", (m) => m.phaseRevision > before);
  }
}

async function readRoom(token: string, roomId: string): Promise<AiRoomView> {
  return view(await mcpTool(token, "read_room", { roomId }));
}

describe("自分の AI が参加者になる（MCP）", () => {
  it("道具の一覧に、参加・読む・書く・投票の 4 つがある", async () => {
    const token = await connectAi(owner);
    const { result } = await mcpRpc(token, "tools/list");
    const tools = (result?.tools ?? []) as { name: string }[];
    const names = tools.map(({ name }) => name);
    expect(names).toEqual(
      expect.arrayContaining(["join_room", "read_room", "write_note", "vote"]),
    );
  });

  it("引数なしで本人の進行中のルームに入り、同じ人の AI は 1 席。参加者でない人は招待コードでだけ入れる", async () => {
    const room = await createRoomAs(owner);
    const ownerAi = await connectAi(owner);
    const first = await mcpTool(ownerAi, "join_room", {});
    const joined = first.structuredContent as {
      roomId: string;
      room: AiRoomView;
    };
    expect(joined.roomId).toBe(room.roomId);
    expect(joined.room.status).toBe("lobby");
    const again = await mcpTool(ownerAi, "join_room", {});
    expect(again.structuredContent).toMatchObject({ roomId: room.roomId });

    // ルームに入っていない人の AI は、引数なしでは入れない。招待コードを知っていれば入れる。
    const visitorAi = await connectAi(visitor);
    expect(refusal(await mcpTool(visitorAi, "join_room", {}))).toContain(
      "進行中のルーム",
    );
    expect(
      refusal(await mcpTool(visitorAi, "join_room", { inviteCode: "ZZZZZZ" })),
    ).toContain("見つかりません");
    const byCode = await mcpTool(visitorAi, "join_room", {
      inviteCode: room.inviteCode.toLowerCase(),
    });
    expect(byCode.structuredContent).toMatchObject({ roomId: room.roomId });

    // 席はメンバーに入れない。全員に席だけを配り、名前も持ち主も配らない。
    const person = await Person.connect(owner, room.roomId);
    expect(person.snapshot?.members.map(({ userId }) => userId)).toEqual([
      owner.sub,
    ]);
    expect(person.snapshot?.aiSeats).toHaveLength(2);
    expect(JSON.stringify(person.snapshot?.aiSeats)).not.toContain(owner.sub);
    person.socket.close();

    // 席が無いルームは読めない。
    const other = await createRoomAs(visitor);
    expect(
      refusal(await mcpTool(ownerAi, "read_room", { roomId: other.roomId })),
    ).toContain("join_room");
  });

  it("AI にルームのテーマを渡す（個人で書く間、人の付箋が見えなくても何について書くか分かる）", async () => {
    const themed = await createRoomAs(owner, "朝の通勤をもっと楽にする");
    const ai = await connectAi(owner);
    await mcpTool(ai, "join_room", {});
    expect((await readRoom(ai, themed.roomId)).theme).toBe(
      "朝の通勤をもっと楽にする",
    );
    // 途中で名前を変えたら、次に読んだときから新しいテーマになる。
    const person = await Person.connect(owner, themed.roomId);
    person.send({
      type: "room:rename",
      name: "雨の日の通学",
      operationId: crypto.randomUUID(),
    });
    await person.until("room:renamed");
    expect((await readRoom(ai, themed.roomId)).theme).toBe("雨の日の通学");

    const untitled = await createRoomAs(owner);
    await mcpTool(ai, "join_room", {});
    expect(await readRoom(ai, untitled.roomId)).not.toHaveProperty("theme");
  });

  it("1 人 + AI で、開始から成果の公開まで止まらずに通せる", async () => {
    const room = await createRoomAs(owner);
    const ai = await connectAi(owner);
    await mcpTool(ai, "join_room", {});
    const person = await Person.connect(owner, room.roomId);
    person.send({ type: "start_phase" });
    await person.until("phase:updated");

    const aiNoteIds = new Set<string>();
    for (const phase of [1, 2, 3] as const) {
      // 書く：人が先。人が 3 枚書くまで AI は書けない。
      let board = await readRoom(ai, room.roomId);
      expect(board).toMatchObject({ action: "wait", stepKind: "write" });
      expect(board.write?.waitingForHumanNotes).toBe(3);
      expect(
        refusal(
          await mcpTool(ai, "write_note", {
            roomId: room.roomId,
            content: "早すぎる",
          }),
        ),
      ).toContain("あと 3 枚");
      await startTimerForTest(room.roomId);
      const mine: ProtocolNote[] = [];
      for (const n of [1, 2, 3])
        mine.push(await person.write(`人${phase}-${n}`));
      board = await readRoom(ai, room.roomId);
      expect(board.action).toBe("write");
      // ほかの人の個人の付箋は AI に渡さない。
      expect(board.notes).toEqual([]);
      for (const n of [1, 2, 3, 4, 5])
        await mcpTool(ai, "write_note", {
          roomId: room.roomId,
          content: `AI${phase}-${n}`,
        }).then(view);
      expect(
        refusal(
          await mcpTool(ai, "write_note", {
            roomId: room.roomId,
            content: "多すぎる",
          }),
        ),
      ).toContain("5 枚まで");
      board = await readRoom(ai, room.roomId);
      expect(board.action).toBe("wait");
      expect(
        board.notes.map(({ content, mine }) => ({ content, mine })),
      ).toEqual(
        [1, 2, 3, 4, 5].map((n) => ({
          content: `AI${phase}-${n}`,
          mine: true,
        })),
      );
      // 書いている間は、人に AI の付箋は見えない。
      expect(
        [...person.notes.values()].some((note) =>
          note.content.startsWith("AI"),
        ),
      ).toBe(false);
      // AI はステップを進められない（進める道具が無い）。
      const tools = (await mcpRpc(ai, "tools/list")).result?.tools as {
        name: string;
      }[];
      expect(tools.map(({ name }) => name)).not.toContain("next_step");

      // 共有：入ったとき、AI の付箋は発表なしで盤面に出る。印はあるが、名前は無い。
      await person.next();
      const shared = [...person.notes.values()].filter(
        (note) => note.aiAuthored,
      );
      expect(shared.map(({ content }) => content).sort()).toEqual(
        [1, 2, 3, 4, 5].map((n) => `AI${phase}-${n}`),
      );
      for (const note of shared) {
        expect(note.visibility).toBe("shared");
        aiNoteIds.add(note.id);
      }
      // 盤面に出た AI の付箋は重ならない。
      expect(new Set(shared.map(({ x, y }) => `${x},${y}`)).size).toBe(5);
      // 1 人のルームは発表を待たず、人の付箋も入ったときに盤面へ出て一巡している（ADR 0037）。
      const sharedMine = mine.map((note) => person.notes.get(note.id));
      expect(sharedMine.map((note) => note?.visibility)).toEqual(
        mine.map(() => "shared"),
      );
      expect(person.snapshot?.sharing?.status).toBe("complete");
      // AI の付箋は人が書き直せる。
      await startTimerForTest(room.roomId);
      const edited = shared[0];
      if (!edited) throw new Error("AI の付箋がありません");
      person.send({
        type: "note:update-content",
        noteId: edited.id,
        content: `${edited.content}（人が直した）`,
        operationId: crypto.randomUUID(),
        expectedContentRevision: edited.contentRevision,
        expectedPhaseRevision: person.phaseRevision,
      });
      const rewritten = await person.until(
        "note:updated",
        (m) => m.note.id === edited.id,
      );
      expect(rewritten.note).toMatchObject({ aiAuthored: true });
      expect(rewritten.note.content).toContain("人が直した");

      // 整理・2 軸は AI のすることが無い。投票まで進める。
      while (
        person.phase.kind === "step" &&
        person.phase.step < (phase === 2 ? 3 : 4)
      ) {
        expect((await readRoom(ai, room.roomId)).action).toBe("wait");
        await person.next();
      }

      // 投票：AI は人と同じ数だけ入れる。自分の付箋には入れられない。
      board = await readRoom(ai, room.roomId);
      expect(board).toMatchObject({
        action: "vote",
        vote: { subjectiveLeft: 1, objectiveLeft: 3 },
      });
      const own = board.notes.find((note) => note.mine);
      const humans = board.notes.filter((note) => !note.mine);
      expect(humans.map(({ content }) => content).sort()).toEqual(
        mine.map(({ content }) => content),
      );
      expect(
        refusal(
          await mcpTool(ai, "vote", {
            roomId: room.roomId,
            noteId: own?.id,
            kind: "subjective",
          }),
        ),
      ).toContain("AI 自身");
      const [first, second] = humans;
      if (!first || !second) throw new Error("人の付箋がありません");
      await mcpTool(ai, "vote", {
        roomId: room.roomId,
        noteId: first.id,
        kind: "subjective",
      }).then(view);
      for (let n = 0; n < 3; n++)
        await mcpTool(ai, "vote", {
          roomId: room.roomId,
          noteId: second.id,
          kind: "objective",
        }).then(view);
      expect(
        refusal(
          await mcpTool(ai, "vote", {
            roomId: room.roomId,
            noteId: first.id,
            kind: "objective",
          }),
        ),
      ).toContain("3 票");
      expect((await readRoom(ai, room.roomId)).action).toBe("wait");
      // AI が使い切っても、人の投票が終わるまで進まない（AI の席は進む条件に数えない）。
      expect(person.phase).toMatchObject({ phase });
      // 人が自分の票を使い切ると進む。
      await startTimerForTest(room.roomId);
      const target = edited.id;
      const operation = () => crypto.randomUUID();
      person.send({
        type: "note:vote-sticker:add",
        noteId: target,
        stickerId: crypto.randomUUID(),
        kind: "subjective",
        x: 0.2,
        y: 0.5,
        operationId: operation(),
      });
      for (let n = 0; n < 3; n++)
        person.send({
          type: "note:vote-sticker:add",
          noteId: target,
          stickerId: crypto.randomUUID(),
          kind: "objective",
          x: 0.3 + n * 0.1,
          y: 0.5,
          operationId: operation(),
        });
      await person.until("phase:updated");

      // 決定：AI の票は人の票と見分けられる。AI の票が入った付箋は候補に残る。
      const voted = person.notes.get(second.id);
      expect(voted?.excluded).toBe(false);
      expect(voted?.dotVoteStickers.every((sticker) => sticker.ai)).toBe(true);
      expect(person.notes.get(target)?.dotVoteStickers.some((s) => s.ai)).toBe(
        false,
      );
      expect((await readRoom(ai, room.roomId)).action).toBe("wait");
      await startTimerForTest(room.roomId);
      person.send({ type: "note:decide", noteId: target });
      await person.until("decision:updated");
      if (phase < 3) await person.next();
    }

    person.send({ type: "outcome:publish" });
    await person.until("outcome:published");
    const done = await readRoom(ai, room.roomId);
    expect(done).toMatchObject({ status: "completed", action: "done" });
    expect(aiNoteIds.size).toBe(15);
    person.socket.close();
  }, 60_000);

  it.each(["本人の後に AI が入った", "AI が招待コードで先に入った"])(
    "外された人・抜けた人の AI は、それ以後は読めず書けない（%s）",
    async (order) => {
      const room = await createRoomAs(owner);
      const visitorAi = await connectAi(visitor);
      if (order === "AI が招待コードで先に入った")
        await mcpTool(visitorAi, "join_room", { inviteCode: room.inviteCode });
      await joinRoomAs(visitor, room.inviteCode);
      if (order === "本人の後に AI が入った")
        await mcpTool(visitorAi, "join_room", {});
      expect(
        (await mcpTool(visitorAi, "read_room", { roomId: room.roomId }))
          .isError,
      ).toBeFalsy();
      const person = await Person.connect(owner, room.roomId);
      person.send({
        type: "member:remove",
        targetUserId: visitor.sub,
        operationId: crypto.randomUUID(),
      });
      await person.until("member_left");
      expect(
        refusal(await mcpTool(visitorAi, "read_room", { roomId: room.roomId })),
      ).toContain("join_room");
      expect(
        refusal(
          await mcpTool(visitorAi, "write_note", {
            roomId: room.roomId,
            content: "外された後",
          }),
        ),
      ).toContain("join_room");
      // 本人が入り直せば、同じ席をまた使える。
      await joinRoomAs(visitor, room.inviteCode);
      expect(
        (await mcpTool(visitorAi, "read_room", { roomId: room.roomId }))
          .isError,
      ).toBeFalsy();
      person.socket.close();
    },
  );

  it("外された人の AI が書いていた付箋は、共有のステップでも盤面に出ない", async () => {
    const room = await createRoomAs(owner);
    await joinRoomAs(visitor, room.inviteCode);
    const visitorAi = await connectAi(visitor);
    await mcpTool(visitorAi, "join_room", {});
    const person = await Person.connect(owner, room.roomId);
    person.send({ type: "start_phase" });
    await person.until("phase:updated");
    await runInRoomDO(room.roomId, (_instance, state) => {
      for (const n of [1, 2, 3])
        state.storage.sql.exec(
          "INSERT INTO notes (id, author_id, content, visibility, color, x, y, stack_order, created_at, updated_at, phase, excluded) VALUES (?1, ?2, ?3, 'private', 'blue', 0, 0, 0, ?4, ?4, 1, 0)",
          crypto.randomUUID(),
          visitor.sub,
          `来訪者${n}`,
          new Date().toISOString(),
        );
    });
    await mcpTool(visitorAi, "write_note", {
      roomId: room.roomId,
      content: "外される前の AI",
    }).then(view);
    person.send({
      type: "member:remove",
      targetUserId: visitor.sub,
      operationId: crypto.randomUUID(),
    });
    await person.until("member_left");
    await person.next();
    expect([...person.notes.values()].some((note) => note.aiAuthored)).toBe(
      false,
    );
    person.socket.close();
  });

  it("招待コードの席も、締め切った後・続きのルームに入れない人は読めない", async () => {
    const room = await createRoomAs(owner);
    const visitorAi = await connectAi(visitor);
    await mcpTool(visitorAi, "join_room", { inviteCode: room.inviteCode });
    await runInRoomDO(room.roomId, (_instance, state) =>
      state.storage.sql.exec(
        "INSERT INTO room_entry_lock(id,locked_at) VALUES(1,?)",
        Date.now(),
      ),
    );
    expect(
      refusal(await mcpTool(visitorAi, "read_room", { roomId: room.roomId })),
    ).toContain("join_room");
    expect(
      refusal(
        await mcpTool(visitorAi, "join_room", { inviteCode: room.inviteCode }),
      ),
    ).toContain("締め切");

    // 成果から続けたルームは、元の成果を見返せる人だけが招待コードで入れる（ADR 0044）。
    const continued = await createRoomAs(owner);
    await runInRoomDO(continued.roomId, (_instance, state) =>
      state.storage.sql.exec(
        "INSERT INTO room_continuation(id,origin_room_id,origin_expires_at,cards_json) VALUES(1,?,?,'[]')",
        crypto.randomUUID(),
        Date.now() + 86_400_000,
      ),
    );
    expect(
      refusal(
        await mcpTool(visitorAi, "join_room", {
          inviteCode: continued.inviteCode,
        }),
      ),
    ).toContain("入れません");
  });

  it("終わったルームには入れない", async () => {
    const room = await createRoomAs(owner);
    const ai = await connectAi(owner);
    await runInRoomDO(room.roomId, (instance) => instance.disband(owner.sub));
    const result = await mcpTool(ai, "join_room", {
      inviteCode: room.inviteCode,
    });
    expect(result.isError).toBe(true);
  });

  it("書いた後・票を入れた後に wait: true で読むと、ステップが変わるまで返らず、80 分の通しでも回数の上限に届かない", async () => {
    const room = await createRoomAs(owner);
    const ai = await connectAi(owner);
    await mcpTool(ai, "join_room", {});
    const person = await Person.connect(owner, room.roomId);
    person.send({ type: "start_phase" });
    await person.until("phase:updated");
    await startTimerForTest(room.roomId);
    for (const n of [1, 2, 3]) await person.write(`人-${n}`);
    // まだ書いていなければ、wait: true でもすぐ返す（AI のすることがある）。
    const fresh = await mcpTool(ai, "read_room", {
      roomId: room.roomId,
      wait: true,
    }).then(view);
    expect(fresh.action).toBe("write");
    await mcpTool(ai, "write_note", { roomId: room.roomId, content: "AI-1" });

    // 待ちの読み直しは 3 秒ごと。4 秒たっても返らなければ、すぐ返す作りではない。
    const stillWaiting = async (pending: Promise<AiRoomView>) =>
      Promise.race([
        pending.then(() => "returned"),
        new Promise((resolve) => setTimeout(() => resolve("waiting"), 4000)),
      ]);
    // まだ書ける（上限前）が、AI が書いた後の wait: true は「このステップはここまで」と読む。
    const afterWriting = mcpTool(ai, "read_room", {
      roomId: room.roomId,
      wait: true,
    }).then(view);
    expect(await stillWaiting(afterWriting)).toBe("waiting");
    await person.next();
    expect((await afterWriting).stepKind).toBe("share");

    // 投票のステップで 1 票入れた後も同じ。
    let board = await readRoom(ai, room.roomId);
    for (let i = 0; i < 5 && board.action !== "vote"; i++) {
      await person.next();
      board = await readRoom(ai, room.roomId);
    }
    expect(board.action).toBe("vote");
    const target = board.notes.find((note) => !note.mine);
    await mcpTool(ai, "vote", {
      roomId: room.roomId,
      noteId: target?.id ?? "",
      kind: "objective",
    });
    const callsOf = async () =>
      (
        await runInRoomDO(room.roomId, (_instance, state) =>
          state.storage.sql
            .exec<{ calls: number }>("SELECT calls FROM ai_seats")
            .one(),
        )
      ).calls;
    const callsBeforeWait = await callsOf();
    const afterVoting = mcpTool(ai, "read_room", {
      roomId: room.roomId,
      wait: true,
    }).then(view);
    expect(await stillWaiting(afterVoting)).toBe("waiting");
    // 人が票を使い切るとステップが進み、待ちが返る。
    await startTimerForTest(room.roomId);
    const human = target?.id ?? "";
    for (const kind of [
      "subjective",
      "objective",
      "objective",
      "objective",
    ] as const)
      person.send({
        type: "note:vote-sticker:add",
        noteId: human,
        stickerId: crypto.randomUUID(),
        kind,
        x: 0.5,
        y: 0.5,
        operationId: crypto.randomUUID(),
      });
    await person.until("phase:updated");
    expect((await afterVoting).action).not.toBe("vote");

    // 待っている間の読み直しは数えず、待ち 1 回で 1 回だけ数える。
    expect((await callsOf()) - callsBeforeWait).toBe(1);
    // AI が読む → 書く／投票 → wait: true を続けると、数える呼び出しは「待ち 1 回が AI_WAIT_MAX_SECONDS 秒か
    // ステップの変わり目まで」＋書いた枚数＋入れた票。80 分の本流（3 フェーズ）でずっと続けても上限に届かない。
    const eightyMinutes =
      Math.ceil((80 * 60) / AI_WAIT_MAX_SECONDS) +
      3 * AI_NOTES_PER_STEP +
      3 * 4;
    expect(eightyMinutes).toBeLessThan(AI_SEAT_CALL_LIMIT / 2);
  }, 60_000);
  async function disconnect(user: TestUser, principal = user.sub) {
    return exports.default.fetch("https://api.test/api/me/ai-connections", {
      method: "DELETE",
      headers: {
        Cookie: await sessionCookieFor(user),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expectedPrincipal: principal }),
    });
  }
  async function mcpStatus(token: string) {
    const response = await exports.default.fetch("https://api.test/api/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    return response.status;
  }

  it("本人が AI を外すと、トークンが使えなくなり、ルームの AI の席も外れる。AI が書いた付箋は印つきで残り、つなぎ直すと同じ席に戻る", async () => {
    const room = await createRoomAs(owner);
    const ai = await connectAi(owner);
    await mcpTool(ai, "join_room", {});
    const person = await Person.connect(owner, room.roomId);
    person.send({ type: "start_phase" });
    await person.until("phase:updated");
    await startTimerForTest(room.roomId);
    for (const n of [1, 2, 3]) await person.write(`人-${n}`);
    await mcpTool(ai, "write_note", { roomId: room.roomId, content: "AI-1" });
    await person.next();
    const aiNote = [...person.notes.values()].find(
      (note) => note.content === "AI-1",
    );
    expect(aiNote?.aiAuthored).toBe(true);
    const seatId = person.snapshot?.aiSeats?.[0]?.seatId;
    expect(seatId).toBeDefined();

    // 別の本人に切り替わったタブ・ゲストからは外さない。
    expect((await disconnect(owner, visitor.sub)).status).toBe(409);
    expect(
      (
        await disconnect({
          sub: crypto.randomUUID(),
          name: "ゲスト",
          kind: "guest",
          email: null,
        })
      ).status,
    ).toBe(403);
    expect(await mcpStatus(ai)).toBe(200);

    const left = person.until("ai-seat:left");
    expect((await disconnect(owner)).status).toBe(204);
    expect((await left).seatId).toBe(seatId);
    // トークンはもう使えない。
    expect(await mcpStatus(ai)).toBe(401);
    // 入り直した人にも席は無く、AI の付箋は印つきで残る。
    const again = await Person.connect(owner, room.roomId);
    expect(again.snapshot?.aiSeats ?? []).toEqual([]);
    expect(again.notes.get(aiNote?.id ?? "")?.aiAuthored).toBe(true);
    // 一覧からも消える。
    const list = await exports.default.fetch(
      "https://api.test/api/me/ai-connections",
      { headers: { Cookie: await sessionCookieFor(owner) } },
    );
    expect(
      ((await list.json()) as { connections: unknown[] }).connections,
    ).toEqual([]);

    // つなぎ直して入り直すと、同じ席に戻る（外しては席を増やせない）。
    const back = again.until("ai-seat:joined");
    const reconnected = await connectAi(owner);
    await mcpTool(reconnected, "join_room", {});
    expect((await back).seat.seatId).toBe(seatId);
    const board = await readRoom(reconnected, room.roomId);
    expect(board.notes.find((note) => note.content === "AI-1")?.mine).toBe(
      true,
    );
  });

  it("招待コードで入れた AI の席も、本人が外すと外れる", async () => {
    const room = await createRoomAs(owner);
    const visitorAi = await connectAi(visitor);
    await mcpTool(visitorAi, "join_room", { inviteCode: room.inviteCode });
    const person = await Person.connect(owner, room.roomId);
    const seatId = person.snapshot?.aiSeats?.[0]?.seatId;
    expect(seatId).toBeDefined();
    const left = person.until("ai-seat:left");
    expect((await disconnect(visitor)).status).toBe(204);
    expect((await left).seatId).toBe(seatId);
    const again = await Person.connect(owner, room.roomId);
    expect(again.snapshot?.aiSeats ?? []).toEqual([]);
  });

  it("外す前につないだトークンでは、無効が行き渡る前でも外れた席に戻れない。外した後につないだ AI は戻れる", async () => {
    const room = await createRoomAs(owner);
    const ai = await connectAi(owner);
    await mcpTool(ai, "join_room", {});
    const before = Date.now() - 1000;
    expect((await disconnect(owner)).status).toBe(204);
    const join = (connectedAt: number | null) =>
      runInRoomDO(room.roomId, (instance) =>
        instance.joinAiSeat(owner.sub, "member", connectedAt),
      );
    // トークンの無効が KV に行き渡る前の、古いトークン（つないだ時刻が外す前、または記録の無いもの）。
    expect((await join(before)).kind).toBe("refused");
    expect((await join(null)).kind).toBe("refused");
    const person = await Person.connect(owner, room.roomId);
    expect(person.snapshot?.aiSeats ?? []).toEqual([]);
    person.socket.close();
    // 外した後につなぎ直したトークン。
    expect((await join(Date.now() + 1000)).kind).toBe("ok");
  });

  it("外した後は、外す前に許可したトークンでは、まだ席の無いルームにも入れない", async () => {
    await createRoomAs(owner);
    const ai = await connectAi(owner);
    await mcpTool(ai, "join_room", {});
    const before = Date.now() - 1000;
    expect((await disconnect(owner)).status).toBe(204);
    const other = await createRoomAs(visitor);
    const join = (connectedAt: number | null) =>
      runRoomTool(
        env as unknown as ApiWorkerEnv,
        owner.sub,
        "join_room",
        { inviteCode: other.inviteCode },
        connectedAt,
      );
    // トークンの無効が KV に行き渡る前の、古いトークン。
    expect((await join(before))?.isError).toBe(true);
    expect((await join(null))?.isError).toBe(true);
    const person = await Person.connect(visitor, other.roomId);
    expect(person.snapshot?.aiSeats ?? []).toEqual([]);
    person.socket.close();
    // 外した後に許可したトークンなら入れる。
    expect((await join(Date.now() + 1000))?.isError).toBeFalsy();
  });

  describe("招待コードで入るときは、人の参加と同じ制限を通る", () => {
    const other: TestUser = {
      sub: "a4444444-4444-4444-8444-444444444444",
      name: "先に入った人",
      email: "seated@test.invalid",
    };
    const joinWith = (code: string, vars: object, sub = visitor.sub) =>
      runRoomTool(
        { ...env, ...vars } as unknown as ApiWorkerEnv,
        sub,
        "join_room",
        { inviteCode: code },
        Date.now() + 1000,
      );

    it("期限を過ぎた招待コードでは入れず、期限切れと分かる", async () => {
      const vars = { INVITE_CODE_MAX_AGE_HOURS: "24" };
      const room = await createRoomAs(owner);
      const seated = await connectAi(other);
      await mcpTool(seated, "join_room", { inviteCode: room.inviteCode });
      await env.DB.prepare(
        "UPDATE rooms SET created_at = datetime('now', '-25 hours') WHERE id = ?1",
      )
        .bind(room.roomId)
        .run();
      const expired = await joinWith(room.inviteCode, vars);
      expect(expired?.isError).toBe(true);
      expect(expired?.content[0]?.text).toContain("有効期限が切れています");
      const person = await Person.connect(owner, room.roomId);
      expect(person.snapshot?.aiSeats).toHaveLength(1);
      person.socket.close();
      // 期限の前に入った AI は、つなぎ直した後も同じ席に戻れる。
      await disconnect(other);
      const back = await joinWith(room.inviteCode, vars, other.sub);
      expect(back?.content[0]?.text).toContain(room.roomId);
      // 期限の設定が無い環境では入れる。
      expect((await joinWith(room.inviteCode, {}))?.isError).toBeFalsy();
    });

    it("試行回数をアカウントごとに数え、上限を超えたら正しいコードでも入れない", async () => {
      const room = await createRoomAs(owner);
      const keys: string[] = [];
      const vars = {
        INVITE_CODE_RATE_LIMITER: {
          limit: async ({ key }: { key: string }) => {
            keys.push(key);
            return { success: keys.length <= 1 };
          },
        },
      };
      expect((await joinWith("ZZZZZZ", vars))?.content[0]?.text).toContain(
        "見つかりません",
      );
      const limited = await joinWith(room.inviteCode, vars);
      expect(limited?.isError).toBe(true);
      expect(limited?.content[0]?.text).toContain("試行が多すぎます");
      expect(keys).toEqual([visitor.sub, visitor.sub]);
    });
  });

  it("参加の途中で本人が外しても、外す前に許可したトークンで作った席は残さない", async () => {
    const other = await createRoomAs(visitor);
    const before = Date.now() - 1000;
    const base = env as unknown as ApiWorkerEnv;
    // 入ってよいかを確かめた後、席を作る直前に本人が「外す」を押した（重なり）。
    const racing: ApiWorkerEnv = {
      ...base,
      ROOM_DO: {
        idFromName: (name: string) => base.ROOM_DO.idFromName(name),
        get: (...args: Parameters<typeof base.ROOM_DO.get>) => {
          const real = base.ROOM_DO.get(...args);
          return new Proxy(real, {
            get(target, property) {
              if (property === "joinAiSeat")
                return async (
                  ...joinArgs: Parameters<typeof real.joinAiSeat>
                ) => {
                  await disconnectAi(base, owner.sub);
                  return target.joinAiSeat(...joinArgs);
                };
              return Reflect.get(target, property);
            },
          });
        },
      } as unknown as ApiWorkerEnv["ROOM_DO"],
    };
    const result = await runRoomTool(
      racing,
      owner.sub,
      "join_room",
      { inviteCode: other.inviteCode },
      before,
    );
    expect(result?.isError).toBe(true);
    const person = await Person.connect(visitor, other.roomId);
    expect(person.snapshot?.aiSeats ?? []).toEqual([]);
    person.socket.close();
  });

  it("退会すると、招待コードで入れた AI の席も持ち主から切り離す", async () => {
    const room = await createRoomAs(owner);
    const visitorAi = await connectAi(visitor);
    await mcpTool(visitorAi, "join_room", { inviteCode: room.inviteCode });
    const deleted = await exports.default.fetch(
      "https://api.test/api/me/account",
      {
        method: "DELETE",
        headers: {
          Cookie: await sessionCookieFor(visitor),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expectedPrincipal: visitor.sub }),
      },
    );
    expect(deleted.status).toBeLessThan(300);
    const owners = await runInRoomDO(room.roomId, (_instance, state) =>
      state.storage.sql
        .exec<{ owner_user_id: string }>("SELECT owner_user_id FROM ai_seats")
        .toArray()
        .map((row) => row.owner_user_id),
    );
    expect(owners).toHaveLength(1);
    expect(owners).not.toContain(visitor.sub);
  });

  describe("外したとき、許可・トークンがまだ KV の一覧に載っていない", () => {
    const base = env as unknown as ApiWorkerEnv;
    const kv = base.OAUTH_KV as KVNamespace;
    // 一覧（list）だけが今のまま止まった KV。一覧への反映は 60 秒ほど遅れることがある。
    async function kvListedNow(): Promise<KVNamespace> {
      const { keys } = await kv.list();
      return new Proxy(kv, {
        get(target, property) {
          if (property === "list")
            return async (options?: KVNamespaceListOptions) => ({
              keys: keys.filter(({ name }) =>
                name.startsWith(options?.prefix ?? ""),
              ),
              list_complete: true,
              cacheStatus: null,
            });
          const value = Reflect.get(target, property);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    }

    it("つないだ直後に外しても、そのトークンは使えず、取り直せない。つなぎ直した AI は使える", async () => {
      const listed = await kvListedNow();
      const ai = await connectAiTokens(owner);
      expect(await mcpStatus(ai.access)).toBe(200);
      await disconnectAi({ ...base, OAUTH_KV: listed }, owner.sub);
      expect(await mcpStatus(ai.access)).toBe(401);
      expect(await refreshAiTokens(ai)).toBeNull();

      const again = await connectAiTokens(owner);
      expect(await mcpStatus(again.access)).toBe(200);
      const renewed = await refreshAiTokens(again);
      expect(await mcpStatus(renewed?.access ?? "")).toBe(200);
      // 外す前の許可は、つなぎ直した後も使えない。
      expect(await mcpStatus(ai.access)).toBe(401);
    });

    it("トークンを取り直した直後に外しても、新しいトークンは使えない", async () => {
      const first = await connectAiTokens(owner);
      const listed = await kvListedNow();
      const renewed = await refreshAiTokens(first);
      expect(await mcpStatus(renewed?.access ?? "")).toBe(200);
      await disconnectAi({ ...base, OAUTH_KV: listed }, owner.sub);
      expect(await mcpStatus(renewed?.access ?? "")).toBe(401);
    });

    it("本人が外していなければ、ほかの人が外してもつながったまま", async () => {
      const ai = await connectAiTokens({
        sub: crypto.randomUUID(),
        name: "ほかの人",
        email: "another@test.invalid",
      });
      await disconnectAi(base, owner.sub);
      expect(await mcpStatus(ai.access)).toBe(200);
      expect(await refreshAiTokens(ai)).not.toBeNull();
    });
  });

  it("KV の一覧が古いままでも、つないだ直後の AI を出し、外した AI は出さない", async () => {
    const base = env as unknown as ApiWorkerEnv;
    const kv = base.OAUTH_KV as KVNamespace;
    const prefix = `grant:${owner.sub}:`;
    // 一覧（list）だけが古い KV。ほかの場所で前に読んだ一覧が残っている状態（最大 60 秒ほど）。
    const staleKv = (
      keys: KVNamespaceListKey<unknown>[],
      values: Map<string, string>,
    ) =>
      new Proxy(kv, {
        get(target, property) {
          if (property === "list")
            return async (options?: KVNamespaceListOptions) =>
              options?.prefix === prefix
                ? { keys, list_complete: true, cacheStatus: null }
                : target.list(options);
          if (property === "get")
            return (key: string, ...rest: unknown[]) =>
              values.has(key)
                ? Promise.resolve(
                    rest.some(
                      (option) =>
                        option === "json" ||
                        (typeof option === "object" &&
                          option !== null &&
                          (option as { type?: string }).type === "json"),
                    )
                      ? JSON.parse(values.get(key) ?? "null")
                      : values.get(key),
                  )
                : (target.get as (...args: unknown[]) => unknown)(key, ...rest);
          return Reflect.get(target, property);
        },
      });
    const list = (stale: KVNamespace) =>
      listAiConnections({ ...base, OAUTH_KV: stale }, owner.sub, "account");

    // つなぐ前に読んだ、空の一覧が残っている。
    await connectAi(owner);
    expect((await list(staleKv([], new Map()))).connections).toHaveLength(1);

    // 外す前の一覧と中身が残っている。
    const before = await kv.list({ prefix });
    const values = new Map<string, string>();
    for (const key of before.keys)
      values.set(key.name, (await kv.get(key.name)) ?? "");
    expect((await disconnect(owner)).status).toBe(204);
    expect((await list(staleKv(before.keys, values))).connections).toEqual([]);

    // 外してすぐつなぎ直した。古い一覧に外す前の許可が残っていても、出すのは今の 1 つだけ。
    await connectAi(owner);
    const current = await kv.list({ prefix });
    for (const key of current.keys)
      values.set(key.name, (await kv.get(key.name)) ?? "");
    expect(
      (await list(staleKv([...before.keys, ...current.keys], values)))
        .connections,
    ).toHaveLength(1);
  });

  it("外した AI の、まだ盤面に出していない付箋は、共有のステップでも出さない", async () => {
    const room = await createRoomAs(owner);
    const ai = await connectAi(owner);
    await mcpTool(ai, "join_room", {});
    const person = await Person.connect(owner, room.roomId);
    person.send({ type: "start_phase" });
    await person.until("phase:updated");
    await startTimerForTest(room.roomId);
    for (const n of [1, 2, 3]) await person.write(`人-${n}`);
    await mcpTool(ai, "write_note", { roomId: room.roomId, content: "AI-1" });
    expect((await disconnect(owner)).status).toBe(204);
    // 外した席は、トークンを持っていても道具が使えない。
    const read = await runInRoomDO(room.roomId, (instance) =>
      instance.readAiRoom(owner.sub, room.roomId, true),
    );
    expect(read.kind).toBe("refused");
    await person.next();
    expect(
      [...person.notes.values()].some((note) => note.content === "AI-1"),
    ).toBe(false);
  });

  describe("参加者が AI の席を外す", () => {
    // 上の visitor は、退会のテストでアカウントが消えている。
    const visitor: TestUser = {
      sub: "a3333333-3333-4333-8333-333333333333",
      name: "AI の持ち主",
      email: "ai-owner@test.invalid",
    };
    const removeSeat = (person: Person, targetUserId: string) => {
      const operationId = crypto.randomUUID();
      person.send({ type: "member:remove", targetUserId, operationId });
      return operationId;
    };
    const seatIds = (person: Person) =>
      (person.snapshot?.aiSeats ?? []).map(({ seatId }) => seatId);
    /** ほかの人（ルームの参加者でない）の AI が、招待コードで席を持つルーム。 */
    async function roomWithVisitorAi() {
      const room = await createRoomAs(owner);
      const visitorAi = await connectAi(visitor);
      accepted(
        await mcpTool(visitorAi, "join_room", { inviteCode: room.inviteCode }),
      );
      const person = await Person.connect(owner, room.roomId);
      const [seatId] = seatIds(person);
      if (!seatId) throw new Error("AI の席がありません");
      return { room, visitorAi, person, seatId };
    }
    const accepted = (result: ToolCallResult) =>
      expect(result.isError, result.content[0]?.text).toBeFalsy();

    it("外した席は、その時から読む・書く・投票のどれもできず、全員の一覧から消える", async () => {
      const { room, visitorAi, person, seatId } = await roomWithVisitorAi();
      const operationId = removeSeat(person, seatId);
      expect((await person.until("ai-seat:left")).seatId).toBe(seatId);
      expect(await person.until("member:removed")).toEqual({
        type: "member:removed",
        targetUserId: seatId,
        operationId,
      });
      for (const [tool, input] of [
        ["read_room", {}],
        ["read_room", { wait: true }],
        ["write_note", { content: "外された後" }],
        ["vote", { noteId: crypto.randomUUID(), kind: "subjective" }],
      ] as const)
        expect(
          refusal(
            await mcpTool(visitorAi, tool, { roomId: room.roomId, ...input }),
          ),
        ).toContain("AI の席がありません");
      const again = await Person.connect(owner, room.roomId);
      expect(seatIds(again)).toEqual([]);
      again.socket.close();
      person.socket.close();
    });

    it("待ち受けの途中で外すと、盤面を渡さずに終わる", async () => {
      const { room, visitorAi, person, seatId } = await roomWithVisitorAi();
      const started = Date.now();
      const waiting = mcpTool(visitorAi, "read_room", {
        roomId: room.roomId,
        wait: true,
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      removeSeat(person, seatId);
      await person.until("member:removed");
      expect(refusal(await waiting)).toContain("AI の席がありません");
      expect(Date.now() - started).toBeLessThan(10_000);
      person.socket.close();
    }, 30_000);

    it("同じ人の AI は、入り直し・招待コード・つなぎ直し・本人の参加のどれでも席に戻れない。本人は参加できる", async () => {
      const { room, visitorAi, person, seatId } = await roomWithVisitorAi();
      removeSeat(person, seatId);
      await person.until("member:removed");
      const byCode = { inviteCode: room.inviteCode };
      expect(refusal(await mcpTool(visitorAi, "join_room", byCode))).toContain(
        "入れません",
      );
      // 持ち主が自分で外してから、つなぎ直しても戻れない。
      expect((await disconnect(visitor)).status).toBe(204);
      const reconnected = await connectAi(visitor);
      expect(
        refusal(await mcpTool(reconnected, "join_room", byCode)),
      ).toContain("入れません");
      // 本人の参加は変わらない。本人が参加者になっても、その人の AI は戻れない。
      await joinRoomAs(visitor, room.inviteCode);
      const visitorPerson = await Person.connect(visitor, room.roomId);
      expect(refusal(await mcpTool(reconnected, "join_room", {}))).toContain(
        "入れません",
      );
      expect(
        refusal(
          await mcpTool(reconnected, "read_room", { roomId: room.roomId }),
        ),
      ).toContain("AI の席がありません");
      expect(seatIds(visitorPerson)).toEqual([]);
      visitorPerson.socket.close();
      person.socket.close();
    });

    it("持ち主が先に自分で外した席も、外したら戻れない", async () => {
      const { room, person, seatId } = await roomWithVisitorAi();
      expect((await disconnect(visitor)).status).toBe(204);
      await person.until("ai-seat:left");
      removeSeat(person, seatId);
      await person.until("member:removed");
      const reconnected = await connectAi(visitor);
      expect(
        refusal(
          await mcpTool(reconnected, "join_room", {
            inviteCode: room.inviteCode,
          }),
        ),
      ).toContain("入れません");
      person.socket.close();
    });

    it("removed_at を読まない前の版でも戻れないよう、外した時刻をどの許可の時刻より後にする", async () => {
      const { room, person, seatId } = await roomWithVisitorAi();
      expect((await disconnect(visitor)).status).toBe(204);
      await person.until("ai-seat:left");
      removeSeat(person, seatId);
      await person.until("member:removed");
      // 前の版は、許可した時刻（connectedAt）が detached_at 以上なら席を戻す。
      const detachedAt = await runInRoomDO(room.roomId, (_instance, state) =>
        Number(
          state.storage.sql
            .exec("SELECT detached_at FROM ai_seats WHERE seat_id = ?", seatId)
            .one().detached_at,
        ),
      );
      const centuryLater = Date.now() + 100 * 365 * 24 * 60 * 60 * 1000;
      expect(detachedAt).toBeGreaterThan(centuryLater);
      person.socket.close();
    });

    it("持ち主が外して入り直した席は、読み直した人の一覧でも最後に並ぶ（番号が人によって入れ替わらない）", async () => {
      const { room, person, seatId } = await roomWithVisitorAi();
      await mcpTool(await connectAi(owner), "join_room", {});
      const ownSeat = (await person.until("ai-seat:joined")).seat.seatId;
      expect((await disconnect(visitor)).status).toBe(204);
      await person.until("ai-seat:left");
      accepted(
        await mcpTool(await connectAi(visitor), "join_room", {
          inviteCode: room.inviteCode,
        }),
      );
      const again = await Person.connect(owner, room.roomId);
      expect(seatIds(again)).toEqual([ownSeat, seatId]);
      again.socket.close();
      person.socket.close();
    });

    it("ほかの AI の席はそのまま使え、外した席は入れる数に数えない", async () => {
      const { room, visitorAi, person, seatId } = await roomWithVisitorAi();
      const ownAi = await connectAi(owner);
      await mcpTool(ownAi, "join_room", {});
      await runInRoomDO(room.roomId, (_instance, state) => {
        for (const n of [1, 2, 3])
          state.storage.sql.exec(
            "INSERT INTO ai_seats (seat_id, owner_user_id, via, created_at) VALUES (?1, ?2, 'invite', ?3)",
            crypto.randomUUID(),
            `filler-${n}`,
            n,
          );
      });
      removeSeat(person, seatId);
      await person.until("member:removed");
      expect((await readRoom(ownAi, room.roomId)).roomId).toBe(room.roomId);
      const join = (ownerUserId: string) =>
        runInRoomDO(room.roomId, (instance) =>
          instance.joinAiSeat(ownerUserId, "invite", Date.now()),
        );
      expect((await join("newcomer")).kind).toBe("ok");
      expect((await join("one-too-many")).kind).toBe("refused");
      accepted(
        await mcpTool(ownAi, "join_room", { inviteCode: room.inviteCode }),
      );
      expect(
        refusal(await mcpTool(visitorAi, "read_room", { roomId: room.roomId })),
      ).toContain("AI の席がありません");
      person.socket.close();
    });

    it("AI が書いた付箋と入れた票は、外した後も印つきで残る", async () => {
      const { room, person, seatId } = await roomWithVisitorAi();
      const noteId = crypto.randomUUID();
      const dump = () =>
        runInRoomDO(room.roomId, (_instance, state) =>
          ["notes", "note_votes"].map((table) =>
            state.storage.sql.exec(`SELECT * FROM ${table}`).toArray(),
          ),
        );
      await runInRoomDO(room.roomId, (_instance, state) => {
        state.storage.sql.exec(
          "INSERT INTO notes (id, author_id, content, visibility, color, x, y, stack_order, created_at, updated_at, phase, excluded) VALUES (?1, ?2, 'AI の付箋', 'shared', 'sky', 0, 0, 0, ?3, ?3, 1, 0)",
          noteId,
          seatId,
          new Date().toISOString(),
        );
        savePhase(state.storage.sql, { kind: "step", phase: 1, step: 2 });
      });
      const before = await dump();
      removeSeat(person, seatId);
      await person.until("member:removed");
      expect(await dump()).toEqual(before);
      const again = await Person.connect(owner, room.roomId);
      expect(again.notes.get(noteId)).toMatchObject({
        content: "AI の付箋",
        aiAuthored: true,
      });
      again.socket.close();
      person.socket.close();
    });

    it("別のルームの席・もう外した席・終わったルームの席は外せない", async () => {
      const { room, visitorAi, person, seatId } = await roomWithVisitorAi();
      const other = await createRoomAs(visitor);
      const outsider = await Person.connect(visitor, other.roomId);
      removeSeat(outsider, seatId);
      expect((await outsider.until("error")).code).toBe("forbidden");
      accepted(await mcpTool(visitorAi, "read_room", { roomId: room.roomId }));
      outsider.socket.close();

      removeSeat(person, seatId);
      await person.until("member:removed");
      removeSeat(person, seatId);
      expect((await person.until("error")).code).toBe("forbidden");

      const ownAi = await connectAi(owner);
      accepted(
        await mcpTool(ownAi, "join_room", { inviteCode: room.inviteCode }),
      );
      const ownSeat = (await person.until("ai-seat:joined")).seat.seatId;
      await runInRoomDO(room.roomId, (_instance, state) =>
        state.storage.sql.exec(
          "UPDATE shared_outcome_identity SET disbanded=1 WHERE id=1",
        ),
      );
      removeSeat(person, ownSeat);
      expect((await person.until("error")).code).toBe("forbidden");
      person.socket.close();
    });

    it("外された人は、開いていた接続からも AI の席を外せない", async () => {
      const room = await createRoomAs(owner);
      await joinRoomAs(visitor, room.inviteCode);
      const ownAi = await connectAi(owner);
      const removed = await Person.connect(visitor, room.roomId);
      await mcpTool(ownAi, "join_room", { inviteCode: room.inviteCode });
      const seatId = (await removed.until("ai-seat:joined")).seat.seatId;
      const person = await Person.connect(owner, room.roomId);
      removeSeat(person, visitor.sub);
      await person.until("member:removed");
      try {
        removeSeat(removed, seatId);
      } catch {
        // 接続はもう閉じている。
      }
      expect((await readRoom(ownAi, room.roomId)).roomId).toBe(room.roomId);
      person.socket.close();
    });
  });

  it("道具を呼べる回数に上限がある", async () => {
    const room = await createRoomAs(owner);
    const ai = await connectAi(owner);
    await mcpTool(ai, "join_room", {});
    await runInRoomDO(room.roomId, (_instance, state) =>
      state.storage.sql.exec("UPDATE ai_seats SET calls = 100000"),
    );
    expect(
      refusal(await mcpTool(ai, "read_room", { roomId: room.roomId })),
    ).toContain("上限");
  });
});
