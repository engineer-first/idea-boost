// フリーボードの発表ごとの投資（ADR 0049）。各自が同じ持ち金を持ち、発表が終わった案へ入れる。
// 次の案が開くと前の案は締め切り。途中は自分の額だけを本人に返し、ほかの人の額も合計もどこにも返さない。
// 全部締め切ったら案ごとの合計だけを全員に出し、個人の額は合計に畳んで消す。
import { afterEach, describe, expect, it } from "vitest";
import type { FreeInvestmentResult } from "../../contracts/free-investment";
import type { FreePresentationState } from "../../contracts/free-presentation";
import type { ServerMessage } from "../../contracts/room-protocol";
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

// 届いたメッセージを全部取っておき、型で引く。額が漏れていないかも、ここに溜めた中身で確かめる。
const seen = new WeakMap<RoomSocket, ServerMessage[]>();
const pending = new WeakMap<RoomSocket, Promise<ServerMessage>>();
function nextOf(socket: RoomSocket): Promise<ServerMessage> {
  const waiting = pending.get(socket);
  if (waiting) {
    pending.delete(socket);
    return waiting;
  }
  return socket.next().then((message) => {
    seen.get(socket)?.push(message);
    return message;
  });
}
function track(socket: RoomSocket): RoomSocket {
  seen.set(socket, []);
  sockets.push(socket);
  return socket;
}

async function replyOf<T extends ServerMessage["type"]>(
  socket: RoomSocket,
  type: T,
): Promise<Extract<ServerMessage, { type: T }>> {
  const types: string[] = [];
  for (let i = 0; i < 60; i++) {
    const message = await Promise.race([
      nextOf(socket),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error(`${type} 待ち。届いた: ${types.join(",")}`)),
          2000,
        ),
      ),
    ]);
    types.push(message.type);
    if (message.type === type)
      return message as Extract<ServerMessage, { type: T }>;
  }
  throw new Error(`${type} が届きませんでした。`);
}

async function drain(socket: RoomSocket, ms = 300) {
  const deadline = Date.now() + ms;
  for (;;) {
    const left = deadline - Date.now();
    if (left <= 0) return;
    const next = nextOf(socket);
    const message = await Promise.race([
      next,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), left)),
    ]);
    if (message === null) {
      pending.set(socket, next);
      return;
    }
  }
}

async function setup(count = 3) {
  const users = Array.from({ length: count }, (_, i) => guest(`人${i + 1}`));
  const { roomId, inviteCode } = await createRoomAs(users[0]);
  for (const user of users.slice(1)) await joinRoomAs(user, inviteCode);
  const byUser = new Map<string, RoomSocket>();
  for (const user of users) {
    const socket = track(await connectRoomAs(user, roomId));
    await nextOf(socket);
    byUser.set(user.sub, socket);
  }
  const all = [...byUser.values()];
  send(all[0], {
    type: "room:board-mode",
    boardMode: "free",
    operationId: crypto.randomUUID(),
  });
  for (const socket of all) await replyOf(socket, "room:board-mode-changed");
  send(all[0], { type: "start_phase" });
  for (const socket of all) await replyOf(socket, "phase:updated");
  return { roomId, inviteCode, users, byUser, all };
}
type Room = Awaited<ReturnType<typeof setup>>;

async function start(room: Room, investBudget?: number) {
  send(room.all[0], {
    type: "free-presentation:start",
    ...(investBudget ? { investBudget } : {}),
  });
  const updates = await Promise.all(
    room.all.map((socket) => replyOf(socket, "free-presentation:updated")),
  );
  const presentation = updates[0].presentation;
  if (!presentation) throw new Error("発表が始まりませんでした。");
  return presentation;
}

function at(room: Room, presentation: FreePresentationState, index: number) {
  const socket = room.byUser.get(presentation.order[index].userId);
  if (!socket) throw new Error("順番の人の接続がありません。");
  return socket;
}

// 今の発表者が終えて、全員に届いた新しい状態を返す。
async function finishTurn(
  room: Room,
  presentation: FreePresentationState,
  outcome: "done" | "passed" = "done",
) {
  const index = presentation.currentIndex ?? 0;
  const by =
    outcome === "done"
      ? at(room, presentation, index)
      : at(room, presentation, (index + 1) % presentation.order.length);
  send(by, {
    type: "free-presentation:advance",
    revision: presentation.revision,
    outcome,
  });
  const updates = await Promise.all(
    room.all.map((socket) => replyOf(socket, "free-presentation:updated")),
  );
  return updates[0].presentation as FreePresentationState;
}

function invest(
  socket: RoomSocket,
  presentation: FreePresentationState,
  turnIndex: number,
  amount: number,
) {
  send(socket, {
    type: "free-investment:set",
    presentationId: presentation.id,
    turnIndex,
    amount,
  });
}

/** 届いたメッセージのどこかに、ほかの人の額や合計が混ざっていないか。 */
function leaked(socket: RoomSocket, amounts: number[]) {
  return (seen.get(socket) ?? []).filter((message) => {
    if (message.type === "free-investment:result") return false;
    const text = JSON.stringify(message);
    return amounts.some(
      (amount) =>
        text.includes(`"amount":${amount}`) ||
        text.includes(`"total":${amount}`),
    );
  });
}

describe("発表ごとに投資する発表を始める", () => {
  it("持ち金を選んで始めると、全員に持ち金だけが載り、まだどの案も開いていない", async () => {
    const room = await setup();
    const presentation = await start(room, 20);
    expect(presentation.invest).toEqual({
      budget: 20,
      openIndex: null,
      closed: false,
    });
  });

  it("持ち金を選ばなければ、③ のままの投資なしの発表", async () => {
    const room = await setup(2);
    const presentation = await start(room);
    expect(presentation).not.toHaveProperty("invest");
  });
});

describe("案へ入れる", () => {
  it("発表が終わった案が開き、ほかの人は入れられる。入れた額は本人にだけ返る", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    expect(presentation.invest?.openIndex).toBe(0);

    const investor = at(room, presentation, 1);
    invest(investor, presentation, 0, 7);
    const mine = await replyOf(investor, "free-investment:mine");
    expect(mine).toEqual({
      type: "free-investment:mine",
      presentationId: presentation.id,
      entries: [{ turnIndex: 0, amount: 7 }],
    });
    // 発表した本人にも、もう 1 人にも、何も届かない。
    await drain(at(room, presentation, 0));
    await drain(at(room, presentation, 2));
    expect(leaked(at(room, presentation, 0), [7])).toEqual([]);
    expect(leaked(at(room, presentation, 2), [7])).toEqual([]);
  });

  it("自分の案・開いていない案・持ち金を超える額は入れられない（サーバーで断る）", async () => {
    const room = await setup();
    let presentation = await start(room, 10);
    presentation = await finishTurn(room, presentation);
    const presenter = at(room, presentation, 0);
    const other = at(room, presentation, 1);

    invest(presenter, presentation, 0, 3);
    expect((await replyOf(presenter, "error")).code).toBe("forbidden");
    invest(other, presentation, 1, 3);
    expect((await replyOf(other, "error")).code).toBe("forbidden");
    invest(other, presentation, 0, 11);
    expect((await replyOf(other, "error")).code).toBe("forbidden");

    // 次の案が開くと、前の案は締め切り。合わせて持ち金を超える額も断る。
    invest(other, presentation, 0, 6);
    await replyOf(other, "free-investment:mine");
    presentation = await finishTurn(room, presentation);
    expect(presentation.invest?.openIndex).toBe(1);
    invest(other, presentation, 0, 2);
    expect((await replyOf(other, "error")).code).toBe("forbidden");
    const third = at(room, presentation, 2);
    invest(third, presentation, 1, 10);
    expect((await replyOf(third, "free-investment:mine")).entries).toEqual([
      { turnIndex: 1, amount: 10 },
    ]);
    // 合わせて 10 を超えると断る。0 に戻せば入れた額を取り消せる。
    invest(third, presentation, 1, 0);
    expect((await replyOf(third, "free-investment:mine")).entries).toEqual([]);
  });

  it("パスされた番には投資を開かず、前の案は開いたまま", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    presentation = await finishTurn(room, presentation, "passed");
    expect(presentation.invest?.openIndex).toBe(0);
  });

  it("途中で入った人は、入った後に開く案から入れられる", async () => {
    const room = await setup(2);
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    const late = guest("あとから");
    await joinRoomAs(late, room.inviteCode);
    const lateSocket = track(await connectRoomAs(late, room.roomId));
    room.all.push(lateSocket);
    room.byUser.set(late.sub, lateSocket);
    const snapshot = await replyOf(lateSocket, "snapshot");
    presentation = snapshot.freePresentation as FreePresentationState;
    expect(snapshot.freeInvestment?.eligible).toBe(false);
    for (const socket of room.all.slice(0, 2))
      await replyOf(socket, "free-presentation:updated");

    invest(lateSocket, presentation, 0, 5);
    expect((await replyOf(lateSocket, "error")).code).toBe("forbidden");
    presentation = await finishTurn(room, presentation);
    invest(lateSocket, presentation, 1, 5);
    expect((await replyOf(lateSocket, "free-investment:mine")).entries).toEqual(
      [{ turnIndex: 1, amount: 5 }],
    );
  });
});

describe("締め切りと結果", () => {
  it("全員が終えた後に締め切ると、案ごとの合計だけを全員に出し、個人の額は残さない", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    invest(at(room, presentation, 1), presentation, 0, 4);
    await replyOf(at(room, presentation, 1), "free-investment:mine");
    invest(at(room, presentation, 2), presentation, 0, 6);
    await replyOf(at(room, presentation, 2), "free-investment:mine");
    presentation = await finishTurn(room, presentation);
    invest(at(room, presentation, 0), presentation, 1, 9);
    await replyOf(at(room, presentation, 0), "free-investment:mine");

    // 最後の発表の前は締め切れない。
    send(room.all[0], {
      type: "free-investment:close",
      presentationId: presentation.id,
    });
    expect((await replyOf(room.all[0], "error")).code).toBe("forbidden");

    presentation = await finishTurn(room, presentation);
    expect(presentation.status).toBe("finished");
    expect(presentation.invest?.openIndex).toBe(2);
    // 途中の合計（10 や 9）は、締め切るまでどの接続にも届いていない。
    for (const socket of room.all) {
      await drain(socket);
      expect(leaked(socket, [10])).toEqual([]);
    }

    send(room.all[1], {
      type: "free-investment:close",
      presentationId: presentation.id,
    });
    const results = await Promise.all(
      room.all.map((socket) => replyOf(socket, "free-investment:result")),
    );
    const result = results[0].result as FreeInvestmentResult;
    expect(result.totals.map((t) => [t.turnIndex, t.amount])).toEqual([
      [0, 10],
      [1, 9],
      [2, 0],
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /investor|"amount":4|"amount":6/,
    );
    const rows = await runInRoomDO(room.roomId, (_room, state) => ({
      entries: Number(
        state.storage.sql
          .exec("SELECT COUNT(*) AS n FROM free_investment_entries")
          .one().n,
      ),
      eligible: Number(
        state.storage.sql
          .exec("SELECT COUNT(*) AS n FROM free_investment_eligible")
          .one().n,
      ),
    }));
    expect(rows).toEqual({ entries: 0, eligible: 0 });
    // 締め切った後は入れられない。
    invest(room.all[1], presentation, 2, 1);
    expect((await replyOf(room.all[1], "error")).code).toBe("forbidden");
  });

  it("発表をやめたら投資もそこで締め切り、締め切り済みの案と開いていた案の合計を出す", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    invest(at(room, presentation, 1), presentation, 0, 3);
    await replyOf(at(room, presentation, 1), "free-investment:mine");
    send(room.all[2], {
      type: "free-presentation:stop",
      presentationId: presentation.id,
    });
    expect(
      (await replyOf(room.all[2], "free-presentation:updated")).presentation,
    ).toBeNull();
    const result = (await replyOf(room.all[2], "free-investment:result"))
      .result as FreeInvestmentResult;
    expect(result.totals.map((t) => [t.turnIndex, t.amount])).toEqual([[0, 3]]);
  });

  it("抜けた人が入れた額は合計に残り、結果は入り直しても見られ、次の発表を始めると消える", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    const leaving = presentation.order[2].userId;
    // 発表の順はくじなので、残る人は抜ける人以外から選ぶ。
    const stayer = room.users.find((user) => user.sub !== leaving) as TestUser;
    const staying = room.byUser.get(stayer.sub) as RoomSocket;
    invest(at(room, presentation, 2), presentation, 0, 8);
    await replyOf(at(room, presentation, 2), "free-investment:mine");
    await runInRoomDO(room.roomId, async (instance) => {
      await instance.leave(leaving);
    });
    send(staying, {
      type: "free-presentation:stop",
      presentationId: presentation.id,
    });
    const result = (await replyOf(staying, "free-investment:result"))
      .result as FreeInvestmentResult;
    expect(result.totals[0].amount).toBe(8);

    const again = track(await connectRoomAs(stayer, room.roomId));
    const snapshot = await replyOf(again, "snapshot");
    expect(snapshot.freeInvestment).toEqual({
      mine: [],
      eligible: false,
      result,
    });

    send(staying, { type: "free-presentation:start" });
    expect(
      (await replyOf(staying, "free-investment:result")).result,
    ).toBeNull();
  });

  it("結果は、発表した人が貼った板の画面と結びつける", async () => {
    const room = await setup(2);
    let presentation = await start(room, 20);
    const presenterId = presentation.order[0].userId;
    const imageId = crypto.randomUUID();
    await runInRoomDO(room.roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO board_images(id,seq,kind,x,y,width,height,content_type,body,created_by,created_at) VALUES(?,1,'image',0,0,100,100,'image/png',?,?,0)",
        imageId,
        new Uint8Array([1]),
        presenterId,
      );
    });
    presentation = await finishTurn(room, presentation);
    presentation = await finishTurn(room, presentation);
    send(room.all[0], {
      type: "free-investment:close",
      presentationId: presentation.id,
    });
    const result = (await replyOf(room.all[0], "free-investment:result"))
      .result as FreeInvestmentResult;
    expect(result.totals[0].imageIds).toEqual([imageId]);
    expect(result.totals[1].imageIds).toEqual([]);
  });
});

describe("どの経路でもほかの人の額を返さない", () => {
  it("入り直した snapshot には自分の額だけが入り、ほかの人の額も途中の合計も入らない", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    const a = presentation.order[1].userId;
    invest(at(room, presentation, 1), presentation, 0, 5);
    await replyOf(at(room, presentation, 1), "free-investment:mine");
    invest(at(room, presentation, 2), presentation, 0, 13);
    await replyOf(at(room, presentation, 2), "free-investment:mine");

    const user = room.users.find((u) => u.sub === a) as TestUser;
    const again = track(await connectRoomAs(user, room.roomId));
    const snapshot = await replyOf(again, "snapshot");
    // 入り直しても、開いている案に入れられることは本人に返る。
    expect(snapshot.freeInvestment).toEqual({
      mine: [{ turnIndex: 0, amount: 5 }],
      eligible: true,
      result: null,
    });
    const text = JSON.stringify(snapshot);
    expect(text).not.toContain('"amount":13');
    expect(text).not.toContain('"amount":18');

    const presenter = room.users.find(
      (u) => u.sub === presentation.order[0].userId,
    ) as TestUser;
    const presenterAgain = track(await connectRoomAs(presenter, room.roomId));
    const presenterSnapshot = await replyOf(presenterAgain, "snapshot");
    expect(presenterSnapshot.freeInvestment).toEqual({
      mine: [],
      eligible: false,
      result: null,
    });
    expect(JSON.stringify(presenterSnapshot)).not.toMatch(
      /"amount":(5|13|18)\b/,
    );
  });
});

describe("決定へ進む", () => {
  it("投資の途中で決定へ進んでも、入れた額を捨てずに結果へ畳む", async () => {
    const room = await setup(2);
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    invest(at(room, presentation, 1), presentation, 0, 6);
    await replyOf(at(room, presentation, 1), "free-investment:mine");
    send(room.all[0], {
      type: "note:create",
      content: "試験の案",
      operationId: crypto.randomUUID(),
    });
    await replyOf(room.all[1], "note:inserted");
    const revision = await runInRoomDO(room.roomId, (_room, state) =>
      Number(
        state.storage.sql
          .exec("SELECT phase_revision FROM room_state WHERE id=1")
          .one().phase_revision,
      ),
    );
    send(room.all[1], {
      type: "phase:next",
      expectedPhase: { kind: "free" },
      expectedRevision: revision,
    });
    await replyOf(room.all[0], "phase:updated");
    const stored = await runInRoomDO(room.roomId, (_room, state) => ({
      result: state.storage.sql
        .exec("SELECT result_json FROM free_investment_result")
        .toArray()
        .map((row) => JSON.parse(String(row.result_json))),
      entries: Number(
        state.storage.sql
          .exec("SELECT COUNT(*) AS n FROM free_investment_entries")
          .one().n,
      ),
    }));
    expect(stored.entries).toBe(0);
    expect(stored.result[0].totals[0].amount).toBe(6);
    // 決定へ進んだ後の古い画面からは入れられない。
    invest(at(room, presentation, 1), presentation, 0, 2);
    expect((await replyOf(at(room, presentation, 1), "error")).code).toBe(
      "forbidden",
    );
  });

  it("投資の途中でフリーボードから直接完了しても、入れた額を捨てずに結果へ畳む", async () => {
    const room = await setup(2);
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    invest(at(room, presentation, 1), presentation, 0, 6);
    await replyOf(at(room, presentation, 1), "free-investment:mine");
    // フリーボードのまま付箋を決めて完了する（決定へ進む道を通らない）。
    send(room.all[0], {
      type: "note:create",
      content: "試験の案",
      operationId: crypto.randomUUID(),
    });
    const inserted = await replyOf(room.all[1], "note:inserted");
    const noteId = (inserted.note as { id: string }).id;
    send(room.all[0], { type: "note:decide", noteId });
    await replyOf(room.all[0], "decision:updated");
    send(room.all[0], { type: "outcome:publish" });
    await replyOf(room.all[0], "outcome:published");
    const stored = await runInRoomDO(room.roomId, (_room, state) => {
      const sql = state.storage.sql;
      return {
        result: sql
          .exec("SELECT result_json FROM free_investment_result")
          .toArray()
          .map((row) => JSON.parse(String(row.result_json))),
        entries: Number(
          sql.exec("SELECT COUNT(*) AS n FROM free_investment_entries").one().n,
        ),
      };
    });
    expect(stored.entries).toBe(0);
    expect(stored.result[0].totals[0].amount).toBe(6);
  });

  it("始め直した後に、前の発表の画面から入れる・締め切るは断る", async () => {
    const room = await setup();
    const first = await start(room, 20);
    send(room.all[0], {
      type: "free-presentation:stop",
      presentationId: first.id,
    });
    await replyOf(room.all[0], "free-presentation:updated");
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    const investor = at(room, presentation, 1);
    invest(investor, first, 0, 2);
    expect((await replyOf(investor, "error")).code).toBe("forbidden");
    send(investor, { type: "free-investment:close", presentationId: first.id });
    expect((await replyOf(investor, "error")).code).toBe("forbidden");
  });
});

describe("退会と離脱", () => {
  it("投資の途中で抜けた人の額は、本人とつながらない形で合計に残り、入り直しても同じ回では入れない", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    const leaving = presentation.order[2].userId;
    invest(at(room, presentation, 2), presentation, 0, 8);
    await replyOf(at(room, presentation, 2), "free-investment:mine");
    const stored = await runInRoomDO(room.roomId, async (instance, state) => {
      await instance.leave(leaving);
      const sql = state.storage.sql;
      return {
        own: Number(
          sql
            .exec(
              "SELECT COUNT(*) AS n FROM free_investment_entries WHERE investor_id=?",
              leaving,
            )
            .one().n,
        ),
        total: Number(
          sql
            .exec(
              "SELECT COALESCE(SUM(amount), 0) AS n FROM free_investment_entries",
            )
            .one().n,
        ),
      };
    });
    expect(stored).toEqual({ own: 0, total: 8 });
    // 入り直しても、持ち金を使い直せないよう、この回の残りの案には入れない。
    const user = room.users.find((u) => u.sub === leaving) as TestUser;
    await joinRoomAs(user, room.inviteCode);
    const back = track(await connectRoomAs(user, room.roomId));
    const snapshot = await replyOf(back, "snapshot");
    presentation = snapshot.freePresentation as FreePresentationState;
    const stillHere = room.all.filter(
      (socket) => socket !== room.byUser.get(leaving),
    );
    for (const socket of stillHere)
      await replyOf(socket, "free-presentation:updated");
    room.all = [...stillHere, back];
    room.byUser.set(leaving, back);
    presentation = await finishTurn(room, presentation);
    if (presentation.order[1].userId !== leaving) {
      invest(back, presentation, 1, 5);
      expect((await replyOf(back, "error")).code).toBe("forbidden");
    }
  });

  it("投資の途中で退会した人の行は、本人とつながらない形にし、額は合計に残す", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    const leaving = presentation.order[2].userId;
    invest(at(room, presentation, 2), presentation, 0, 8);
    await replyOf(at(room, presentation, 2), "free-investment:mine");
    const stored = await runInRoomDO(room.roomId, async (instance, state) => {
      await instance.forgetAccount(leaving);
      const sql = state.storage.sql;
      return {
        own: Number(
          sql
            .exec(
              "SELECT COUNT(*) AS n FROM free_investment_entries WHERE investor_id=?",
              leaving,
            )
            .one().n,
        ),
        eligible: Number(
          sql
            .exec(
              "SELECT COUNT(*) AS n FROM free_investment_eligible WHERE user_id=?",
              leaving,
            )
            .one().n,
        ),
        total: Number(
          sql
            .exec(
              "SELECT COALESCE(SUM(amount), 0) AS n FROM free_investment_entries",
            )
            .one().n,
        ),
      };
    });
    expect(stored).toEqual({ own: 0, eligible: 0, total: 8 });
  });

  it("締め切った後に発表した人が抜けたら、結果から名前を消して配り直す", async () => {
    const room = await setup();
    let presentation = await start(room, 20);
    presentation = await finishTurn(room, presentation);
    const presenterId = presentation.order[0].userId;
    const listener = at(room, presentation, 1);
    send(listener, {
      type: "free-presentation:stop",
      presentationId: presentation.id,
    });
    const closed = (await replyOf(listener, "free-investment:result"))
      .result as FreeInvestmentResult;
    expect(closed.totals[0].name).not.toBe("");
    await runInRoomDO(room.roomId, async (instance) => {
      await instance.leave(presenterId);
    });
    const updated = (await replyOf(listener, "free-investment:result"))
      .result as FreeInvestmentResult;
    expect(updated.totals[0]).toMatchObject({
      presenterUserId: presenterId,
      name: "",
      amount: 0,
    });
  });
});
