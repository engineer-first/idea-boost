import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  CONTINUATION_ELSEWHERE_REASON,
  CONTINUATION_HEADROOM_HEIGHT,
  PRD_CARD_MAX_WIDTH,
  PRD_CARD_MIN_WIDTH,
} from "../contracts/canvas-continuation";
import { FREE_BOARD_NOTE_LIMIT } from "../contracts/free-board-placement";
import { GRAPH_CARDS_MAX } from "../contracts/outcome-graph";
import { issueCreationId } from "../contracts/room-creation";
import worker from "./api-worker";
import { continuationFootprints } from "./room/canvas-continuation";
import { accountStub } from "./room-participation-api";
import {
  connectRoomAs,
  createRoomAs,
  endTimerForTest,
  joinRoomAs,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "./test-helpers";

// 成果の画面の「キャンバスで続ける」（ADR 0044）。
const host = {
  sub: "51111111-1111-4111-8111-111111111111",
  name: "Host",
  email: "c-host@test.invalid",
};
const guest = {
  sub: "52222222-2222-4222-8222-222222222222",
  name: "Guest",
  email: "c-guest@test.invalid",
};
const outsider = {
  sub: "53333333-3333-4333-8333-333333333333",
  name: "Other",
  email: "c-other@test.invalid",
};

async function request(
  path: string,
  user: TestUser,
  method = "GET",
  body?: unknown,
) {
  return worker.fetch(
    new Request(`https://api.test/api/${path}`, {
      method,
      headers: {
        Cookie: await sessionCookieFor(user),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
}
function continueAs(user: TestUser, roomId: string) {
  return request(`completed-rooms/${roomId}/continue`, user, "POST", {
    expectedPrincipal: user.sub,
  });
}
// 成果を開いたときの入り方。別のルームにいる人は移さない。
function openAs(user: TestUser, roomId: string) {
  return request(`completed-rooms/${roomId}/continue`, user, "POST", {
    expectedPrincipal: user.sub,
    whenFree: true,
  });
}
async function complete(demoTheme?: "expo") {
  const room = await createRoomAs(host);
  await joinRoomAs(guest, room.inviteCode);
  await runInRoomDO(room.roomId, async (instance, state) => {
    if (demoTheme)
      state.storage.sql.exec(
        "INSERT INTO demo_room(id,theme) VALUES(1,?)",
        demoTheme,
      );
    await instance.setPhase({ kind: "step", phase: 3, step: 5 }, host.sub);
    for (const phase of [1, 2, 3])
      state.storage.sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?,?,?,?,?)",
        phase,
        crypto.randomUUID(),
        `決定${phase}`,
        host.sub,
        new Date().toISOString(),
      );
    state.storage.sql.exec(
      "INSERT INTO notes(id,author_id,content,phase,x,y,visibility,created_at,updated_at) VALUES(?,?,?,3,0,0,'shared',?,?)",
      crypto.randomUUID(),
      host.sub,
      "持ち込まない付箋",
      new Date().toISOString(),
      new Date().toISOString(),
    );
  });
  await endTimerForTest(room.roomId);
  const socket = await connectRoomAs(host, room.roomId);
  await socket.next();
  socket.ws.send(JSON.stringify({ type: "outcome:publish" }));
  expect(await socket.next()).toMatchObject({ type: "outcome:published" });
  socket.close();
  return room;
}
async function readyRoomId(response: Response): Promise<string> {
  expect(response.status).toBe(200);
  const result = (await response.json()) as { kind: string; roomId?: string };
  expect(result).toMatchObject({ kind: "ready", roomId: expect.any(String) });
  return result.roomId as string;
}

describe("成果からキャンバスで続ける", () => {
  it("最初に押した人が続きのルームを作り、後から押した人は同じルームへ入る。板は決めた 3 件の札だけで始まる", async () => {
    const origin = await complete();
    const first = await readyRoomId(await continueAs(host, origin.roomId));
    const second = await readyRoomId(await continueAs(guest, origin.roomId));
    expect(second).toBe(first);
    // 同じ人がもう一度押しても同じルーム。
    expect(await readyRoomId(await continueAs(host, origin.roomId))).toBe(
      first,
    );

    const socket = await connectRoomAs(guest, first);
    const snapshot = (await socket.next()) as Record<string, unknown>;
    socket.close();
    expect(snapshot).toMatchObject({
      type: "snapshot",
      boardMode: "free",
      noteStyle: "bubble",
      phase: { kind: "free" },
      notes: [],
      continuation: {
        originRoomId: origin.roomId,
        cards: [
          expect.objectContaining({ phase: 1, content: "決定1" }),
          expect.objectContaining({ phase: 2, content: "決定2" }),
          expect.objectContaining({ phase: 3, content: "決定3" }),
        ],
      },
    });
    // 管理の概要で別の利用として数えないよう、D1 の成果の行に元の成果を写す。
    expect(
      await env.DB.prepare(
        "SELECT continuation_of FROM shared_outcomes WHERE room_id=?",
      )
        .bind(first)
        .first(),
    ).toEqual({ continuation_of: origin.roomId });
    expect(
      await env.DB.prepare(
        "SELECT continuation_of FROM shared_outcomes WHERE room_id=?",
      )
        .bind(origin.roomId)
        .first(),
    ).toEqual({ continuation_of: null });
    // 元の成果は続きのルームを 1 つだけ覚える。
    await runInRoomDO(origin.roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT room_id FROM outcome_continuation")
          .toArray(),
      ).toEqual([{ room_id: first }]);
    });
  });

  it.each([
    [
      "展示のデモの成果から続けたルームには見本のテーマを渡し、成果にデモの印を付ける",
      "expo",
      1,
    ],
    [
      "ふつうの成果から続けたルームには、見本のテーマもデモの印も付けない",
      undefined,
      null,
    ],
  ] as const)("%s", async (_name, theme, flag) => {
    const origin = await complete(theme);
    const next = await readyRoomId(await continueAs(host, origin.roomId));
    const socket = await connectRoomAs(host, next);
    const snapshot = (await socket.next()) as {
      continuation: { demoTheme?: string };
    };
    socket.close();
    expect(snapshot.continuation.demoTheme).toBe(theme);
    // 続きのルームは、見本を入れる帯の出るデモのルームにはしない。
    expect(snapshot).not.toHaveProperty("demo");
    // 管理の概要が数から除けるよう、D1 へ写す成果に印を残す（写すのは後のアラーム）。
    await runInRoomDO(origin.roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec(
            "SELECT json_extract(COALESCE(pending_json,saved_json),'$.demo') AS demo FROM shared_outcome_state",
          )
          .one(),
      ).toEqual({ demo: flag });
    });
  });

  it("同時に押しても続きのルームは 1 つだけ作る", async () => {
    const origin = await complete();
    const responses = await Promise.all([
      continueAs(host, origin.roomId),
      continueAs(guest, origin.roomId),
    ]);
    const results = (await Promise.all(
      responses.map((response) => response.json()),
    )) as { kind: string; roomId?: string; reason?: string }[];
    const ready = results.filter((result) => result.kind === "ready");
    expect(ready.length).toBeGreaterThan(0);
    for (const result of results)
      if (result.kind !== "ready")
        expect(result).toMatchObject({
          kind: "rejected",
          reason: "continuation_preparing",
        });
    const roomId = ready[0]?.roomId;
    expect(await readyRoomId(await continueAs(host, origin.roomId))).toBe(
      roomId,
    );
    expect(await readyRoomId(await continueAs(guest, origin.roomId))).toBe(
      roomId,
    );
    // 作った続きのルームのうち、この成果から続けたものは 1 つだけ。
    const { results: created } = await env.DB.prepare(
      "SELECT room_id FROM room_creation_requests WHERE name LIKE '%の続き'",
    ).all<{ room_id: string }>();
    const origins = await Promise.all(
      created.map((row) =>
        runInRoomDO(row.room_id, (_instance, state) =>
          state.storage.sql
            .exec<{ origin_room_id: string }>(
              "SELECT origin_room_id FROM room_continuation",
            )
            .toArray()
            .map((r) => r.origin_room_id),
        ),
      ),
    );
    expect(
      created.filter((_row, i) => origins[i]?.includes(origin.roomId)),
    ).toEqual([{ room_id: roomId }]);
  });

  it("元の成果を見返せない人は、押しても招待コードでも続きのルームに入れない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    expect((await continueAs(outsider, origin.roomId)).status).toBe(404);
    const code = await runInRoomDO(roomId, (instance) =>
      instance.canAcceptParticipation(outsider.sub),
    );
    expect(code).toBe("room-locked");
    // 本人以外の要求は受け付けない。
    expect(
      (
        await request(
          `completed-rooms/${origin.roomId}/continue`,
          guest,
          "POST",
          {
            expectedPrincipal: host.sub,
          },
        )
      ).status,
    ).toBe(403);
  });

  it("クライアントは作成の要求で続きのルームを作れない", async () => {
    const origin = await complete();
    const response = await request("rooms", host, "POST", {
      requestId: issueCreationId().requestId,
      expectedPrincipal: host.sub,
      continueFrom: origin.roomId,
    });
    expect(response.status).toBe(400);
  });

  it("続きのルームは、全員が抜けても・24時間たっても閉じず、元の成果の見返し期限で閉じる", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    const originExpiresAt = await runInRoomDO(
      origin.roomId,
      (_instance, state) =>
        Number(
          state.storage.sql.exec("SELECT expires_at FROM completed_room").one()
            .expires_at,
        ),
    );
    await runInRoomDO(roomId, async (instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT expires_at FROM room_idle_deadline")
          .one().expires_at,
      ).toBe(originExpiresAt);
      await instance.leave(host.sub);
      expect(instance.isJoinable()).toBe(true);
      expect(
        state.storage.sql
          .exec("SELECT origin_room_id FROM room_continuation")
          .toArray(),
      ).toHaveLength(1);
    });
    // 抜けた後も、見返せる人は押せば同じルームへ戻れる。
    expect(await readyRoomId(await continueAs(host, origin.roomId))).toBe(
      roomId,
    );
    await runInRoomDO(roomId, async (instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_idle_deadline SET expires_at=?",
        Date.now() - 1,
      );
      state.storage.sql.exec(
        "UPDATE room_continuation SET origin_expires_at=?",
        Date.now() - 1,
      );
      await instance.alarm();
      expect(instance.isJoinable()).toBe(false);
    });
  });

  it("別のルームにいる人は、そのルームを抜けて札の置かれた続きのルームに入る", async () => {
    const origin = await complete();
    const other = await createRoomAs(host);
    await joinRoomAs(outsider, other.inviteCode);
    const response = await continueAs(host, origin.roomId);
    expect(response.status).toBe(200);
    const result = (await response.json()) as {
      kind: string;
      roomId: string;
      exitedRoomNames?: string[];
    };
    expect(result).toMatchObject({
      kind: "ready",
      exitedRoomNames: [expect.any(String)],
    });
    expect(
      await runInRoomDO(other.roomId, (instance) =>
        instance.isMember(host.sub),
      ),
    ).toBe(false);
    await runInRoomDO(result.roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT origin_room_id FROM room_continuation")
          .toArray(),
      ).toEqual([{ origin_room_id: origin.roomId }]);
    });
    expect(await readyRoomId(await continueAs(guest, origin.roomId))).toBe(
      result.roomId,
    );
  });

  it("成果を開いたときは、成果を終えた直後の人も、続きのルームにいる人も、そのまま続きのルームに入る", async () => {
    const origin = await complete();
    const first = await readyRoomId(await openAs(host, origin.roomId));
    expect(await readyRoomId(await openAs(host, origin.roomId))).toBe(first);
    expect(await readyRoomId(await openAs(guest, origin.roomId))).toBe(first);
  });

  it("成果を開いたときは、別のルームにいる人を移さず、続きのルームも作らない", async () => {
    const origin = await complete();
    const other = await createRoomAs(host);
    await joinRoomAs(outsider, other.inviteCode);
    const response = await openAs(host, origin.roomId);
    // 参加を断るときの、いつもの形（409）で返す。
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      kind: "rejected",
      reason: CONTINUATION_ELSEWHERE_REASON,
    });
    expect(
      await runInRoomDO(other.roomId, (instance) =>
        instance.isMember(host.sub),
      ),
    ).toBe(true);
    await runInRoomDO(origin.roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT room_id FROM outcome_continuation")
          .toArray(),
      ).toEqual([]);
    });
    // 押したとき（いつもの入り方）は、今までどおり移って入る。
    await readyRoomId(await continueAs(host, origin.roomId));
  });

  it("参加の用意でも、空いているときだけ入れる約束を確かめ直し、別のルームにいれば移さない", async () => {
    // 確認してから入るまでの間に別のルームへ入っても、用意の中（直列化の内側）で断る。
    const other = await createRoomAs(host);
    const target = await createRoomAs(outsider);
    const result = await accountStub(env, host.sub).prepare(
      host.sub,
      { kind: "join", code: target.inviteCode },
      true,
      crypto.randomUUID(),
      { onlyWhenFree: true },
    );
    expect(result).toMatchObject({
      kind: "rejected",
      reason: CONTINUATION_ELSEWHERE_REASON,
    });
    expect(
      await runInRoomDO(other.roomId, (instance) =>
        instance.isMember(host.sub),
      ),
    ).toBe(true);
    expect(
      await runInRoomDO(target.roomId, (instance) =>
        instance.isMember(host.sub),
      ),
    ).toBe(false);
  });

  it("成果を開いたときも、無い成果には 404 を返す", async () => {
    expect(
      (await openAs(host, "59999999-9999-4999-8999-999999999999")).status,
    ).toBe(404);
  });

  it("成果を開いたときも、見返せない人には同じ 404 を返す", async () => {
    const origin = await complete();
    const other = await createRoomAs(outsider);
    expect(other.roomId).toBeTruthy();
    expect((await openAs(outsider, origin.roomId)).status).toBe(404);
  });

  it("運営が元の成果を消したら、続きのルームも閉じる", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await runInRoomDO(origin.roomId, (instance) =>
      instance.purgeRoomData("operator"),
    );
    await runInRoomDO(roomId, (instance) => {
      expect(instance.isJoinable()).toBe(false);
    });
    expect((await continueAs(host, origin.roomId)).status).toBe(404);
  });

  it("応答に招待コードを入れず、見返せない人には招待コードの照会でもルーム名を返さない", async () => {
    const origin = await complete();
    const response = await continueAs(host, origin.roomId);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ kind: "ready" });
    expect(body).not.toHaveProperty("inviteCode");
    const inviteCode = await runInRoomDO(origin.roomId, (_instance, state) =>
      String(
        state.storage.sql
          .exec("SELECT invite_code FROM outcome_continuation")
          .one().invite_code,
      ),
    );
    const lookup = await request(`rooms/lookup?code=${inviteCode}`, outsider);
    expect(lookup.status).toBe(410);
    expect(await lookup.json()).toMatchObject({ reason: "entry_locked" });
  });

  it("見返せない成果と存在しない成果は、同じ 404 と同じ本文を返す", async () => {
    const origin = await complete();
    const forbidden = await continueAs(outsider, origin.roomId);
    const missing = await continueAs(outsider, crypto.randomUUID());
    expect(forbidden.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await forbidden.json()).toEqual(await missing.json());
  });

  it("結んだ続きのルームが閉じていたら外し、次に押した人が作り直す", async () => {
    const origin = await complete();
    const first = await readyRoomId(await continueAs(host, origin.roomId));
    await runInRoomDO(first, (instance) =>
      instance.closeContinuation(origin.roomId),
    );
    const second = await readyRoomId(await continueAs(guest, origin.roomId));
    expect(second).not.toBe(first);
    await runInRoomDO(second, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT origin_room_id FROM room_continuation")
          .toArray(),
      ).toEqual([{ origin_room_id: origin.roomId }]);
    });
  });

  it("元の成果が消えた後は、続きのルームのメンバーも入れず、決定の写しを残さない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    // 閉じる知らせが届かなかった場合を、元の成果の期限切れで再現する。
    await runInRoomDO(origin.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE completed_room SET expires_at=?",
        Date.now() - 1,
      );
    });
    const response = await worker.fetch(
      new Request(`https://api.test/api/rooms/${roomId}/ws`, {
        headers: { Cookie: await sessionCookieFor(host), Upgrade: "websocket" },
      }),
      env,
    );
    expect(response.status).toBe(404);
    await runInRoomDO(roomId, (instance, state) => {
      expect(instance.isJoinable()).toBe(false);
      for (const table of ["room_continuation", "room_continuation_viewers"])
        expect(
          state.storage.sql.exec(`SELECT * FROM ${table}`).toArray(),
        ).toEqual([]);
    });
  });
  it("見返す権利を外された人は、続きのルームへ接続できない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await runInRoomDO(origin.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE completed_room SET viewers_json=? WHERE id=1",
        JSON.stringify([guest.sub]),
      );
    });
    const response = await worker.fetch(
      new Request(`https://api.test/api/rooms/${roomId}/ws`, {
        headers: { Cookie: await sessionCookieFor(host), Upgrade: "websocket" },
      }),
      env,
    );
    expect(response.status).toBe(403);
  });

  it("退会した人は、続きのルームの入れる人の写しから消え、入れなくなる", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await runInRoomDO(roomId, async (instance, state) => {
      await instance.forgetAccount(guest.sub);
      expect(
        state.storage.sql
          .exec(
            "SELECT 1 FROM room_continuation_viewers WHERE user_id=?",
            guest.sub,
          )
          .toArray(),
      ).toEqual([]);
      expect(instance.canAcceptParticipation(guest.sub)).toBe("room-locked");
    });
  });

  it("在籍者は PRD の札を 1 枚だけ置いて動かせ、全員と入り直した人に届く。もう札があれば置き直さない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const first = await connectRoomAs(host, roomId);
    const snapshot = (await first.next()) as Record<string, unknown>;
    expect(snapshot.prdCard).toBeNull();
    const second = await connectRoomAs(guest, roomId);
    await second.next();
    const nextOf = async (
      socket: Awaited<ReturnType<typeof connectRoomAs>>,
      type: string,
    ) => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== type && message.type !== "error")
        message = (await socket.next()) as { type: string };
      return message as Record<string, unknown>;
    };
    first.ws.send(JSON.stringify({ type: "prd-card:place", x: 100, y: 200 }));
    for (const socket of [first, second])
      expect(await nextOf(socket, "prd-card:updated")).toEqual({
        type: "prd-card:updated",
        card: { x: 100, y: 200 },
      });
    // 2 枚目は置かず、今の札を押した人にだけ返す（そこへ移動して見せる）。
    second.ws.send(JSON.stringify({ type: "prd-card:place", x: 900, y: 900 }));
    expect(await nextOf(second, "prd-card:updated")).toEqual({
      type: "prd-card:updated",
      card: { x: 100, y: 200 },
    });
    second.ws.send(JSON.stringify({ type: "prd-card:move", x: 300, y: 400 }));
    expect(await nextOf(first, "prd-card:updated")).toMatchObject({
      card: { x: 300, y: 400 },
    });
    first.close();
    second.close();
    const again = await connectRoomAs(guest, roomId);
    expect(((await again.next()) as Record<string, unknown>).prdCard).toEqual({
      x: 300,
      y: 400,
    });
    again.close();
  });

  it("在籍者は PRD の札の幅を変えられ、全員と入り直した人に届く。その後に動かしても幅は残る", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const first = await connectRoomAs(host, roomId);
    await first.next();
    const second = await connectRoomAs(guest, roomId);
    await second.next();
    const nextOf = async (
      socket: Awaited<ReturnType<typeof connectRoomAs>>,
      type: string,
    ) => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== type && message.type !== "error")
        message = (await socket.next()) as { type: string };
      return message as Record<string, unknown>;
    };
    first.ws.send(JSON.stringify({ type: "prd-card:place", x: 100, y: 200 }));
    for (const socket of [first, second])
      await nextOf(socket, "prd-card:updated");
    second.ws.send(
      JSON.stringify({ type: "prd-card:resize", x: 40, y: 80, width: 720 }),
    );
    for (const socket of [first, second]) {
      // 幅は札とは別の知らせで配り、続けて今までの形で位置を配る（幅を知らない前の版の画面は位置だけ受け取る）。
      expect(await nextOf(socket, "prd-card:resized")).toEqual({
        type: "prd-card:resized",
        card: { x: 40, y: 80 },
        width: 720,
      });
      expect(await socket.next()).toEqual({
        type: "prd-card:updated",
        card: { x: 40, y: 80 },
      });
    }
    first.ws.send(JSON.stringify({ type: "prd-card:move", x: 300, y: 400 }));
    expect(await nextOf(second, "prd-card:updated")).toEqual({
      type: "prd-card:updated",
      card: { x: 300, y: 400 },
    });
    first.close();
    second.close();
    const again = await connectRoomAs(guest, roomId);
    expect(await again.next()).toMatchObject({
      prdCard: { x: 300, y: 400 },
      prdCardWidth: 720,
    });
    again.close();
  });

  it("幅を変えていない PRD の札は、入室時の状態に幅を入れない（今までと同じ形で届く）", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    const socket = await connectRoomAs(host, roomId);
    await socket.next();
    socket.ws.send(JSON.stringify({ type: "prd-card:place", x: 100, y: 200 }));
    let placed = (await socket.next()) as { type: string };
    while (placed.type !== "prd-card:updated")
      placed = (await socket.next()) as { type: string };
    expect(placed).toEqual({
      type: "prd-card:updated",
      card: { x: 100, y: 200 },
    });
    socket.close();
    const again = await connectRoomAs(host, roomId);
    const snapshot = (await again.next()) as Record<string, unknown>;
    expect(snapshot.prdCard).toEqual({ x: 100, y: 200 });
    expect(snapshot).not.toHaveProperty("prdCardWidth");
    again.close();
  });

  it("札が無い・閉じた続きのルームでは PRD の札の幅を変えられず、下限より狭い・上限より広い幅は受け付けない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    const socket = await connectRoomAs(host, roomId);
    await socket.next();
    const nextReply = async () => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== "error" && message.type !== "prd-card:updated")
        message = (await socket.next()) as { type: string };
      return message;
    };
    const resize = (width: number) =>
      socket.ws.send(
        JSON.stringify({ type: "prd-card:resize", x: 0, y: 0, width }),
      );
    resize(720);
    expect(await nextReply()).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    socket.ws.send(JSON.stringify({ type: "prd-card:place", x: 0, y: 0 }));
    expect(await nextReply()).toMatchObject({ type: "prd-card:updated" });
    for (const width of [PRD_CARD_MIN_WIDTH - 1, PRD_CARD_MAX_WIDTH + 1]) {
      resize(width);
      expect(await nextReply()).toMatchObject({ type: "error" });
    }
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_creation_marker SET closed = 1 WHERE id = 1",
      );
    });
    resize(720);
    expect(await nextReply()).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    socket.close();
    await runInRoomDO(roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT width FROM continuation_prd_card")
          .toArray(),
      ).toEqual([{ width: null }]);
    });
  });

  it("在籍者でなくなった人は、つながったままでも PRD の札の幅を変えられない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const mine = await connectRoomAs(host, roomId);
    await mine.next();
    mine.ws.send(JSON.stringify({ type: "prd-card:place", x: 0, y: 0 }));
    let placed = (await mine.next()) as { type: string };
    while (placed.type !== "prd-card:updated")
      placed = (await mine.next()) as { type: string };
    const theirs = await connectRoomAs(guest, roomId);
    await theirs.next();
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "DELETE FROM members WHERE user_id = ?",
        guest.sub,
      );
    });
    theirs.ws.send(
      JSON.stringify({ type: "prd-card:resize", x: 0, y: 0, width: 720 }),
    );
    let message = (await theirs.next()) as { type: string };
    while (message.type !== "error" && message.type !== "prd-card:updated")
      message = (await theirs.next()) as { type: string };
    expect(message).toMatchObject({ type: "error", code: "forbidden" });
    mine.close();
    theirs.close();
    await runInRoomDO(roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT width FROM continuation_prd_card")
          .toArray(),
      ).toEqual([{ width: null }]);
    });
  });

  it("一区切りの案内を見たことは人ごとに覚え、入り直しても本人にだけ出さない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const first = await connectRoomAs(host, roomId);
    expect(
      ((await first.next()) as Record<string, unknown>).outcomeBreakSeen,
    ).toBe(false);
    first.ws.send(JSON.stringify({ type: "outcome-break:seen" }));
    // 本人の接続にだけ、覚えたことを返す。
    expect(await first.next()).toEqual({
      type: "outcome-break:updated",
      seen: true,
    });
    first.close();
    const again = await connectRoomAs(host, roomId);
    expect(
      ((await again.next()) as Record<string, unknown>).outcomeBreakSeen,
    ).toBe(true);
    again.close();
    const other = await connectRoomAs(guest, roomId);
    expect(
      ((await other.next()) as Record<string, unknown>).outcomeBreakSeen,
    ).toBe(false);
    other.close();
  });

  it("続きのルームでなければ、一区切りの案内のことは入室時の状態に入れず、見たと送っても覚えない", async () => {
    const room = await createRoomAs(host);
    const socket = await connectRoomAs(host, room.roomId);
    expect(
      ((await socket.next()) as Record<string, unknown>).outcomeBreakSeen,
    ).toBeUndefined();
    socket.ws.send(JSON.stringify({ type: "outcome-break:seen" }));
    socket.close();
    const again = await connectRoomAs(host, room.roomId);
    await again.next();
    again.close();
    await runInRoomDO(room.roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT COUNT(*) AS n FROM outcome_break_seen")
          .one().n,
      ).toBe(0);
    });
  });

  it("一区切りの案内を見たことは、同じ部屋のほかの人の接続へは配らない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const mine = await connectRoomAs(host, roomId);
    await mine.next();
    const theirs = await connectRoomAs(guest, roomId);
    await theirs.next();
    mine.ws.send(JSON.stringify({ type: "outcome-break:seen" }));
    expect(await mine.next()).toEqual({
      type: "outcome-break:updated",
      seen: true,
    });
    // 全員に配る札を置き、ほかの人に届く次の知らせがそれであることを見る。
    mine.ws.send(JSON.stringify({ type: "prd-card:place", x: 0, y: 0 }));
    let message = (await theirs.next()) as { type: string };
    while (
      message.type === "presence:updated" ||
      message.type === "member:joined"
    )
      message = (await theirs.next()) as { type: string };
    expect(message.type).toBe("prd-card:updated");
    mine.close();
    theirs.close();
  });

  it("札が無いと動かせず、閉じた続きのルームには PRD の札を置けない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    const socket = await connectRoomAs(host, roomId);
    await socket.next();
    const nextError = async () => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== "error" && message.type !== "prd-card:updated")
        message = (await socket.next()) as { type: string };
      return message;
    };
    socket.ws.send(JSON.stringify({ type: "prd-card:move", x: 10, y: 10 }));
    expect(await nextError()).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_creation_marker SET closed = 1 WHERE id = 1",
      );
    });
    socket.ws.send(JSON.stringify({ type: "prd-card:place", x: 0, y: 0 }));
    expect(await nextError()).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    socket.close();
    await runInRoomDO(roomId, (_instance, state) => {
      expect(
        state.storage.sql.exec("SELECT * FROM continuation_prd_card").toArray(),
      ).toEqual([]);
    });
  });

  it("続きのルームでないフリーボードには、PRD の札を置けない", async () => {
    const room = await createRoomAs(host);
    await runInRoomDO(room.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "INSERT INTO board_mode(id, mode) VALUES(1, 'free') ON CONFLICT(id) DO UPDATE SET mode = excluded.mode",
      );
    });
    const socket = await connectRoomAs(host, room.roomId);
    const snapshot = (await socket.next()) as Record<string, unknown>;
    expect(snapshot.prdCard).toBeUndefined();
    socket.ws.send(JSON.stringify({ type: "prd-card:place", x: 0, y: 0 }));
    let message = (await socket.next()) as { type: string };
    while (message.type !== "error")
      message = (await socket.next()) as { type: string };
    expect(message).toMatchObject({ type: "error", code: "forbidden" });
    socket.close();
    await runInRoomDO(room.roomId, (_instance, state) => {
      expect(
        state.storage.sql.exec("SELECT * FROM continuation_prd_card").toArray(),
      ).toEqual([]);
    });
  });

  it("在籍者は AI と PRD のカードの盤面の位置を動かせ、全員と入り直した人に届く。元の成果のカードの位置は書き換えない", async () => {
    const origin = await complete();
    const placed = await request(
      `completed-rooms/${origin.roomId}/graph`,
      host,
      "POST",
      {
        action: "create",
        kind: "prompt",
        parents: ["outcome"],
        instruction: "誰の困りごとかを 3 行で",
        x: 360,
        y: 0,
      },
    );
    expect(placed.status).toBe(200);
    const cardId = ((await placed.json()) as { cards: { id: string }[] })
      .cards[0]?.id as string;
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const first = await connectRoomAs(host, roomId);
    expect(
      ((await first.next()) as Record<string, unknown>).graphPositions,
    ).toEqual([]);
    const second = await connectRoomAs(guest, roomId);
    await second.next();
    const nextOf = async (
      socket: Awaited<ReturnType<typeof connectRoomAs>>,
      type: string,
    ) => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== type && message.type !== "error")
        message = (await socket.next()) as { type: string };
      return message as Record<string, unknown>;
    };
    first.ws.send(
      JSON.stringify({ type: "graph-card:move", cardId, x: 800, y: -40 }),
    );
    for (const socket of [first, second])
      expect(await nextOf(socket, "graph-card:moved")).toEqual({
        type: "graph-card:moved",
        position: { cardId, x: 800, y: -40 },
      });
    second.ws.send(
      JSON.stringify({ type: "graph-card:move", cardId, x: 820, y: 10 }),
    );
    expect(await nextOf(first, "graph-card:moved")).toMatchObject({
      position: { cardId, x: 820, y: 10 },
    });
    first.close();
    second.close();
    const again = await connectRoomAs(guest, roomId);
    expect(
      ((await again.next()) as Record<string, unknown>).graphPositions,
    ).toEqual([{ cardId, x: 820, y: 10 }]);
    again.close();
    await runInRoomDO(origin.roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT x, y FROM outcome_graph_cards WHERE id = ?", cardId)
          .toArray(),
      ).toEqual([{ x: 360, y: 0 }]);
    });
  });

  it("在籍者はまとめマップと次に試すことの札を動かせ、全員と入り直した人に届く。AI と PRD のカードの位置とは混ざらない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const first = await connectRoomAs(host, roomId);
    const snapshot = (await first.next()) as Record<string, unknown>;
    expect(snapshot.outcomeItemPositions).toEqual([]);
    const second = await connectRoomAs(guest, roomId);
    await second.next();
    const nextOf = async (
      socket: Awaited<ReturnType<typeof connectRoomAs>>,
      type: string,
    ) => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== type && message.type !== "error")
        message = (await socket.next()) as { type: string };
      return message as Record<string, unknown>;
    };
    first.ws.send(
      JSON.stringify({
        type: "outcome-item:move",
        item: "map",
        x: -900,
        y: 40,
      }),
    );
    for (const socket of [first, second])
      expect(await nextOf(socket, "outcome-item:moved")).toEqual({
        type: "outcome-item:moved",
        position: { item: "map", x: -900, y: 40 },
      });
    second.ws.send(
      JSON.stringify({
        type: "outcome-item:move",
        item: "nextSteps",
        x: -900,
        y: 700,
      }),
    );
    expect(await nextOf(first, "outcome-item:moved")).toMatchObject({
      position: { item: "nextSteps", x: -900, y: 700 },
    });
    first.close();
    second.close();
    const again = await connectRoomAs(guest, roomId);
    const after = (await again.next()) as Record<string, unknown>;
    expect(after.outcomeItemPositions).toEqual([
      { item: "map", x: -900, y: 40 },
      { item: "nextSteps", x: -900, y: 700 },
    ]);
    expect(after.graphPositions).toEqual([]);
    again.close();
  });

  it("在籍が切れた人は、開いたままの接続からも成果の札を動かせない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const stale = await connectRoomAs(guest, roomId);
    await stale.next();
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "DELETE FROM members WHERE user_id = ?",
        guest.sub,
      );
    });
    stale.ws.send(
      JSON.stringify({ type: "outcome-item:move", item: "map", x: 0, y: 0 }),
    );
    let message = (await stale.next()) as { type: string };
    while (message.type !== "error" && message.type !== "outcome-item:moved")
      message = (await stale.next()) as { type: string };
    expect(message).toMatchObject({ type: "error", code: "forbidden" });
    stale.close();
    await runInRoomDO(roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT * FROM continuation_board_positions")
          .toArray(),
      ).toEqual([]);
    });
  });

  it("続きのルームでないフリーボード・閉じた続きのルームでは、成果の札を動かせない", async () => {
    const room = await createRoomAs(host);
    await runInRoomDO(room.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "INSERT INTO board_mode(id, mode) VALUES(1, 'free') ON CONFLICT(id) DO UPDATE SET mode = excluded.mode",
      );
    });
    const plain = await connectRoomAs(host, room.roomId);
    expect(
      ((await plain.next()) as Record<string, unknown>).outcomeItemPositions,
    ).toBeUndefined();
    const nextError = async (
      socket: Awaited<ReturnType<typeof connectRoomAs>>,
    ) => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== "error" && message.type !== "outcome-item:moved")
        message = (await socket.next()) as { type: string };
      return message;
    };
    plain.ws.send(
      JSON.stringify({ type: "outcome-item:move", item: "map", x: 0, y: 0 }),
    );
    expect(await nextError(plain)).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    plain.close();
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    const socket = await connectRoomAs(host, roomId);
    await socket.next();
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_creation_marker SET closed = 1 WHERE id = 1",
      );
    });
    socket.ws.send(
      JSON.stringify({ type: "outcome-item:move", item: "map", x: 0, y: 0 }),
    );
    expect(await nextError(socket)).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    socket.close();
    for (const id of [room.roomId, roomId])
      await runInRoomDO(id, (_instance, state) => {
        expect(
          state.storage.sql
            .exec("SELECT * FROM continuation_board_positions")
            .toArray(),
        ).toEqual([]);
      });
  });

  it("閉じた続きのルームと、続きのルームでないフリーボードでは、カードの位置を残さない", async () => {
    const cardId = crypto.randomUUID();
    const room = await createRoomAs(host);
    await runInRoomDO(room.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "INSERT INTO board_mode(id, mode) VALUES(1, 'free') ON CONFLICT(id) DO UPDATE SET mode = excluded.mode",
      );
    });
    const plain = await connectRoomAs(host, room.roomId);
    expect(
      ((await plain.next()) as Record<string, unknown>).graphPositions,
    ).toBeUndefined();
    const nextError = async (
      socket: Awaited<ReturnType<typeof connectRoomAs>>,
    ) => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== "error" && message.type !== "graph-card:moved")
        message = (await socket.next()) as { type: string };
      return message;
    };
    plain.ws.send(
      JSON.stringify({ type: "graph-card:move", cardId, x: 0, y: 0 }),
    );
    expect(await nextError(plain)).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    plain.close();
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    const socket = await connectRoomAs(host, roomId);
    await socket.next();
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_creation_marker SET closed = 1 WHERE id = 1",
      );
    });
    socket.ws.send(
      JSON.stringify({ type: "graph-card:move", cardId, x: 0, y: 0 }),
    );
    expect(await nextError(socket)).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    socket.close();
    for (const id of [room.roomId, roomId])
      await runInRoomDO(id, (_instance, state) => {
        expect(
          state.storage.sql
            .exec("SELECT * FROM continuation_board_positions")
            .toArray(),
        ).toEqual([]);
      });
  });

  it(`カードの位置は ${GRAPH_CARDS_MAX} 枚分まで覚え、それを超えたら動かした時刻のいちばん古い位置と入れ替える`, async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    const oldest = crypto.randomUUID();
    const kept = crypto.randomUUID();
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "INSERT INTO continuation_board_positions(ref, x, y, updated_at) VALUES(?, 0, 0, 1)",
        `graph:${oldest}`,
      );
      state.storage.sql.exec(
        "INSERT INTO continuation_board_positions(ref, x, y, updated_at) VALUES(?, 0, 0, 3)",
        `graph:${kept}`,
      );
      for (let index = 2; index < GRAPH_CARDS_MAX; index += 1)
        state.storage.sql.exec(
          "INSERT INTO continuation_board_positions(ref, x, y, updated_at) VALUES(?, 0, 0, 2)",
          `graph:${crypto.randomUUID()}`,
        );
    });
    const socket = await connectRoomAs(host, roomId);
    await socket.next();
    const next = async () => {
      let message = (await socket.next()) as { type: string };
      while (message.type !== "error" && message.type !== "graph-card:moved")
        message = (await socket.next()) as { type: string };
      return message;
    };
    // でたらめなカードで埋められても、新しいカードを動かせなくなることはない。
    const fresh = crypto.randomUUID();
    socket.ws.send(
      JSON.stringify({ type: "graph-card:move", cardId: fresh, x: 5, y: 5 }),
    );
    expect(await next()).toMatchObject({
      type: "graph-card:moved",
      position: { cardId: fresh, x: 5, y: 5 },
    });
    socket.ws.send(
      JSON.stringify({ type: "graph-card:move", cardId: kept, x: 7, y: 8 }),
    );
    expect(await next()).toMatchObject({
      type: "graph-card:moved",
      position: { cardId: kept, x: 7, y: 8 },
    });
    socket.close();
    const refs = await runInRoomDO(roomId, (_instance, state) =>
      state.storage.sql
        .exec<{ ref: string }>("SELECT ref FROM continuation_board_positions")
        .toArray()
        .map((row) => row.ref),
    );
    expect(refs).toHaveLength(GRAPH_CARDS_MAX);
    expect(refs).toContain(`graph:${fresh}`);
    expect(refs).toContain(`graph:${kept}`);
    expect(refs).not.toContain(`graph:${oldest}`);
  });

  it("依頼文の雛形の下書きは本人のスナップショットにだけ入り、入り直しても残り、退会で消える", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const first = await connectRoomAs(host, roomId);
    await first.next();
    first.ws.send(
      JSON.stringify({ type: "stitch-prompt:draft", body: "ホストの下書き" }),
    );
    // 下書きは誰にも送り返さないので、続けて送る付箋の返事で届いたことを確かめる。
    first.ws.send(
      JSON.stringify({
        type: "note:create",
        content: "目印",
        operationId: crypto.randomUUID(),
      }),
    );
    let reply = (await first.next()) as { type: string };
    while (reply.type !== "note:inserted" && reply.type !== "error")
      reply = (await first.next()) as { type: string };
    first.close();

    const again = await connectRoomAs(host, roomId);
    const own = (await again.next()) as Record<string, unknown>;
    again.close();
    expect(own.stitchPrompt).toEqual(
      expect.objectContaining({ draft: "ホストの下書き" }),
    );
    const other = await connectRoomAs(guest, roomId);
    const others = (await other.next()) as Record<string, unknown>;
    other.close();
    expect(others.stitchPrompt).toEqual(
      expect.objectContaining({ draft: null }),
    );
    expect(JSON.stringify(others)).not.toContain("ホストの下書き");

    await runInRoomDO(roomId, async (instance, state) => {
      await instance.forgetAccount(host.sub);
      expect(
        state.storage.sql
          .exec("SELECT user_id FROM stitch_prompt_drafts")
          .toArray(),
      ).toEqual([]);
    });
  });

  it("抜けた人の依頼文の雛形の下書きは、抜けたときに消す（後で退会しても届かないため）", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    await runInRoomDO(roomId, async (instance, state) => {
      state.storage.sql.exec(
        "INSERT INTO stitch_prompt_drafts(user_id, body, updated_at) VALUES (?, '下書き', 0), (?, '残す', 0)",
        guest.sub,
        host.sub,
      );
      await instance.leave(guest.sub);
      expect(
        state.storage.sql
          .exec("SELECT user_id FROM stitch_prompt_drafts")
          .toArray(),
      ).toEqual([{ user_id: host.sub }]);
    });
  });

  it("一区切りの案内を見た印は、別のルームに入って抜けた扱いになっても残り、盤面に戻っても出さない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    const first = await connectRoomAs(guest, roomId);
    await first.next();
    first.ws.send(JSON.stringify({ type: "outcome-break:seen" }));
    expect(await first.next()).toMatchObject({ type: "outcome-break:updated" });
    first.close();
    // 別のルームに入ると、盤面からは抜けた扱いになる。
    const other = await createRoomAs(outsider);
    expect(
      await accountStub(env, guest.sub).prepare(
        guest.sub,
        { kind: "join", code: other.inviteCode },
        true,
        crypto.randomUUID(),
      ),
    ).toMatchObject({ kind: "ready" });
    expect(
      await runInRoomDO(other.roomId, (instance) =>
        instance.isMember(guest.sub),
      ),
    ).toBe(true);
    expect(
      await runInRoomDO(roomId, (instance) => instance.isMember(guest.sub)),
    ).toBe(false);
    // 読むだけの表示の「盤面を開く」で戻る。
    expect(await readyRoomId(await continueAs(guest, origin.roomId))).toBe(
      roomId,
    );
    const back = await connectRoomAs(guest, roomId);
    expect(
      ((await back.next()) as Record<string, unknown>).outcomeBreakSeen,
    ).toBe(true);
    back.close();
  });

  it("盤面を抜けた後に退会しても、元の成果から盤面へ届けて、一区切りの印と入れる人の写しを消す", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await readyRoomId(await continueAs(guest, origin.roomId));
    await runInRoomDO(roomId, async (instance, state) => {
      state.storage.sql.exec(
        "INSERT INTO outcome_break_seen(user_id, seen_at) VALUES (?, 0), (?, 0)",
        guest.sub,
        host.sub,
      );
      await instance.leave(guest.sub);
    });
    // 抜けた後の退会は、元の成果のルームにだけ届く。
    await runInRoomDO(origin.roomId, (instance) =>
      instance.forgetAccount(guest.sub),
    );
    await runInRoomDO(roomId, (_instance, state) => {
      expect(
        state.storage.sql
          .exec("SELECT user_id FROM outcome_break_seen")
          .toArray(),
      ).toEqual([{ user_id: host.sub }]);
      expect(
        state.storage.sql
          .exec(
            "SELECT 1 FROM room_continuation_viewers WHERE user_id=?",
            guest.sub,
          )
          .toArray(),
      ).toEqual([]);
    });
  });

  it("入れる人の写しにいない人がすでに在籍・予約していたら、続きのルームにしない", async () => {
    const origin = await complete();
    const seed = {
      originRoomId: origin.roomId,
      originExpiresAt: Date.now() + 60_000,
      name: "の続き",
      cards: [],
      viewers: [host.sub],
    };
    const member = await createRoomAs(host);
    await joinRoomAs(outsider, member.inviteCode);
    await runInRoomDO(member.roomId, async (instance) => {
      expect(await instance.setupContinuation(seed)).toBe(false);
      expect(instance.isContinuation()).toBe(false);
    });
    const reserved = await createRoomAs(host);
    await runInRoomDO(reserved.roomId, async (instance) => {
      expect(
        instance.reserveParticipation(outsider.sub, crypto.randomUUID(), 1),
      ).toBe("ok");
      expect(await instance.setupContinuation(seed)).toBe(false);
    });
  });

  it("予約の後に入れる人から外れたら、参加を確定させない", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    const operationId = crypto.randomUUID();
    await runInRoomDO(roomId, async (instance, state) => {
      expect(instance.reserveParticipation(guest.sub, operationId, 1)).toBe(
        "ok",
      );
      state.storage.sql.exec(
        "DELETE FROM room_continuation_viewers WHERE user_id=?",
        guest.sub,
      );
      expect(
        await instance.commitParticipation(guest.sub, "Guest", operationId, 1),
      ).toBe("unavailable");
    });
  });
  it("自分の作成要求が閉じていたら、受付を取り直して作り直す", async () => {
    const origin = await complete();
    const first = await readyRoomId(await continueAs(host, origin.roomId));
    // 結ぶ前に失敗し、作ったルームも閉じた場合を再現する。
    await runInRoomDO(origin.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE outcome_continuation SET room_id=NULL, invite_code=NULL",
      );
    });
    await env.DB.prepare(
      "UPDATE room_creation_control SET status='closed' WHERE room_id=?",
    )
      .bind(first)
      .run();
    const second = await readyRoomId(await continueAs(host, origin.roomId));
    expect(second).not.toBe(first);
  });
  it(`引き継いだ札は付箋の枚数に数えず、${FREE_BOARD_NOTE_LIMIT} 枚目まで書ける`, async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await runInRoomDO(roomId, (_instance, state) => {
      for (let i = 0; i < FREE_BOARD_NOTE_LIMIT - 1; i++)
        state.storage.sql.exec(
          "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'埋める','shared','yellow',?,0,3,'now','now')",
          crypto.randomUUID(),
          host.sub,
          4000 + i,
        );
    });
    const socket = await connectRoomAs(host, roomId);
    await socket.next();
    socket.ws.send(
      JSON.stringify({
        type: "note:create",
        content: "最後の 1 枚",
        operationId: crypto.randomUUID(),
      }),
    );
    let reply = (await socket.next()) as { type: string };
    while (reply.type !== "note:inserted" && reply.type !== "error")
      reply = (await socket.next()) as { type: string };
    socket.close();
    expect(reply.type).toBe("note:inserted");
  });

  it("付箋の置き場所を探すときは、札の上の札の上に空けた帯も避ける", async () => {
    const origin = await complete();
    const roomId = await readyRoomId(await continueAs(host, origin.roomId));
    await runInRoomDO(roomId, (_instance, state) => {
      const footprints = continuationFootprints(state.storage.sql);
      const cards = state.storage.sql
        .exec<{ cards_json: string }>(
          "SELECT cards_json FROM room_continuation",
        )
        .one();
      const first = (
        JSON.parse(cards.cards_json) as { x: number; y: number }[]
      )[0];
      expect(footprints).toContainEqual({
        x: first.x,
        y: first.y - CONTINUATION_HEADROOM_HEIGHT,
        height: CONTINUATION_HEADROOM_HEIGHT,
      });
    });
  });
});
