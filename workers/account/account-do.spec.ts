import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { issueCreationId } from "../../contracts/room-creation";
import type { ParticipationResult } from "../../contracts/room-participation";
import {
  backdateBeforeParticipationIndex,
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  listMemberIds,
  runInRoomDO,
  sessionCookieFor,
} from "../test-helpers";

const A = {
  sub: "63111111-1111-4111-8111-111111111111",
  email: "a631@example.test",
  name: "移動する人",
};
const B = {
  sub: "63222222-2222-4222-8222-222222222222",
  email: "b632@example.test",
  name: "残る参加者",
};
const C = {
  sub: "63333333-3333-4333-8333-333333333333",
  email: "c633@example.test",
  name: "移動先の作成者",
};
/** 配備前に保存された確認待ち操作を再現する。新しい受付経路はautomatic-participation.specで検証する。 */
async function prepare(code: string): Promise<ParticipationResult> {
  const { findRoomByCode } = await import("../lib/db");
  const destination = await findRoomByCode(env.DB, code);
  if (!destination) throw new Error("移動先なし");
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  return runInDurableObject(account, async (_account, state) => {
    let rooms = await state.storage.get<
      { roomId: string; inviteCode: string; hostId: string }[]
    >("participation-index");
    if (!rooms) {
      const rows = await env.DB.prepare("SELECT id FROM rooms").all<{
        id: string;
      }>();
      const { findRoomById } = await import("../lib/db");
      rooms = (
        await Promise.all(
          rows.results.map((row) => findRoomById(env.DB, row.id)),
        )
      ).filter((room) => room !== null);
    }
    const sources = [];
    for (const room of rooms) {
      if (room.roomId === destination.roomId) continue;
      const source = await env.ROOM_DO.get(
        env.ROOM_DO.idFromName(room.roomId),
      ).participationPreview(A.sub, room.roomId, room.inviteCode, room.hostId);
      if (source) sources.push(source);
    }
    sources.sort((a, b) => a.roomId.localeCompare(b.roomId));
    const confirmation = {
      operationId: crypto.randomUUID(),
      version: 0,
      target: { kind: "join" as const, code },
      targetName: "移動先",
      sources,
    };
    await state.storage.put(`op:${confirmation.operationId}`, {
      userId: A.sub,
      confirmation,
      phase: "confirmation",
      left: [],
      sourceHistory: [...sources],
      outcomeAccess: "discard",
      destination,
    });
    return { kind: "confirmation" as const, confirmation };
  });
}
async function commit(
  operationId: string,
  outcomeAccess = "discard",
  confirmationVersion = 0,
): Promise<ParticipationResult> {
  return (
    await exports.default.fetch(
      "https://api.test/api/room-participation/commit",
      {
        method: "POST",
        headers: {
          Cookie: await sessionCookieFor(A),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          operationId,
          expectedPrincipal: A.sub,
          outcomeAccess,
          confirmationVersion,
        }),
      },
    )
  ).json();
}
function confirmation(result: ParticipationResult) {
  if (result.kind !== "confirmation") throw new Error(JSON.stringify(result));
  return result.confirmation;
}
describe("アカウントの参加切替", () => {
  it("保存済みdiscardの参加切替をretain要求で再開しても拒否せず閲覧権を残す", async () => {
    const source = await createRoomAs(B);
    await joinRoomAs(A, source.inviteCode);
    const target = await createRoomAs(C);
    const prepared = confirmation(await prepare(target.inviteCode));
    const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
    await runInDurableObject(account, async (_account, state) => {
      const key = `op:${prepared.operationId}`;
      const op = await state.storage.get<Record<string, unknown>>(key);
      if (!op) throw new Error("operationなし");
      op.phase = "leaving";
      op.generation = 1;
      op.outcomeAccess = "discard";
      await state.storage.put(key, op);
      await state.storage.put("generation", 1);
      await state.storage.put("active", prepared.operationId);
    });
    expect(await commit(prepared.operationId, "retain")).toMatchObject({
      kind: "ready",
      roomId: target.roomId,
    });
    await runInRoomDO(source.roomId, (_room, state) => {
      expect(
        state.storage.sql
          .exec("SELECT user_id FROM retained_outcome_participants")
          .toArray(),
      ).toContainEqual({ user_id: A.sub });
    });
  });
  it("discardの参加切替でも元ルームの成果閲覧権を消さない", async () => {
    const source = await createRoomAs(B);
    await joinRoomAs(A, source.inviteCode);
    const target = await createRoomAs(C);
    const prepared = confirmation(await prepare(target.inviteCode));
    expect(await commit(prepared.operationId, "discard")).toMatchObject({
      kind: "ready",
      roomId: target.roomId,
    });
    await runInRoomDO(source.roomId, (_room, state) => {
      expect(
        state.storage.sql
          .exec("SELECT user_id FROM retained_outcome_participants")
          .toArray(),
      ).toContainEqual({ user_id: A.sub });
    });
  });
  it("保存済みの旧確認操作は決定後に元の全接続と古い再送を失効させる", async () => {
    const source = await createRoomAs(A);
    const target = await createRoomAs(C);
    const socket = await connectRoomAs(A, source.roomId);
    await socket.next();
    const prepared = confirmation(await prepare(target.inviteCode));
    expect(prepared.sources[0].action).toBe("leave");
    expect(await listMemberIds(source.roomId)).toContain(A.sub);
    const result = await commit(prepared.operationId);
    expect(result).toMatchObject({ kind: "ready", roomId: target.roomId });
    expect(await listMemberIds(source.roomId)).not.toContain(A.sub);
    expect(await listMemberIds(target.roomId)).toContain(A.sub);
    expect(await commit(prepared.operationId)).toEqual(result);
    const old = await exports.default.fetch(
      `https://api.test/api/rooms/${source.roomId}/ws`,
      { headers: { Cookie: await sessionCookieFor(A), Upgrade: "websocket" } },
    );
    expect(old.status).toBe(404);
    socket.close();
  });
  it("他の参加者が退出しても確認をやり直さず本人だけの参加切替を確定する", async () => {
    const source = await createRoomAs(A);
    await joinRoomAs(B, source.inviteCode);
    const target = await createRoomAs(C);
    const prepared = confirmation(await prepare(target.inviteCode));
    expect(prepared.sources[0]).toEqual({
      roomId: source.roomId,
      inviteCode: source.inviteCode,
      name: prepared.sources[0].name,
      action: "leave",
    });
    await runInRoomDO(source.roomId, (room) => room.leave(B.sub));
    expect(await commit(prepared.operationId)).toMatchObject({
      kind: "ready",
      roomId: target.roomId,
    });
    expect(await listMemberIds(source.roomId)).not.toContain(A.sub);
  });
  it("同時にBとCへ移る要求も二重在籍にせず、同じルームの複数画面は許す", async () => {
    const source = await createRoomAs(A);
    const target = await createRoomAs(B);
    const other = await createRoomAs(C);
    const one = confirmation(await prepare(target.inviteCode));
    const two = confirmation(await prepare(other.inviteCode));
    const results = await Promise.all([
      commit(one.operationId),
      commit(two.operationId),
    ]);
    expect(results.some((r) => r.kind === "ready")).toBe(true);
    const memberships = await Promise.all([
      listMemberIds(target.roomId),
      listMemberIds(other.roomId),
    ]);
    expect(memberships.filter((m) => m.includes(A.sub))).toHaveLength(1);
    expect(await listMemberIds(source.roomId)).not.toContain(A.sub);
    const currentId = memberships[0].includes(A.sub)
      ? target.roomId
      : other.roomId;
    const ready = results.find(
      (r) => r.kind === "ready" && r.roomId === currentId,
    );
    if (ready?.kind !== "ready") throw new Error("readyなし");
    const x = await connectRoomAs(A, ready.roomId);
    const y = await connectRoomAs(A, ready.roomId);
    await x.next();
    await y.next();
    x.close();
    y.close();
  });
  it("source退出後にAccountの応答が失われてもreceiptから続行し、成果選択を変えない", async () => {
    const source = await createRoomAs(B);
    await joinRoomAs(A, source.inviteCode);
    const target = await createRoomAs(C);
    const prepared = confirmation(await prepare(target.inviteCode));
    const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
    await runInDurableObject(account, async (_account, state) => {
      const key = `op:${prepared.operationId}`;
      const op = await state.storage.get<Record<string, unknown>>(key);
      if (!op) throw new Error("operationなし");
      op.phase = "leaving";
      op.generation = 1;
      op.outcomeAccess = "retain";
      await state.storage.put(key, op);
      await state.storage.put("active", prepared.operationId);
    });
    const dest = env.ROOM_DO.get(env.ROOM_DO.idFromName(target.roomId));
    expect(
      await dest.reserveParticipation(A.sub, prepared.operationId, 1),
    ).toBe("ok");
    const src = env.ROOM_DO.get(env.ROOM_DO.idFromName(source.roomId));
    expect(
      await src.leaveForParticipation(
        A.sub,
        prepared.operationId,
        prepared.sources[0],
        B.sub,
        "retain",
        1,
      ),
    ).toBe("left");
    const recovered = await account.status(A.sub, prepared.operationId);
    expect(recovered).toMatchObject({ kind: "ready", roomId: target.roomId });
    expect(await listMemberIds(source.roomId)).not.toContain(A.sub);
    await runInRoomDO(source.roomId, (_room, state) =>
      expect(
        state.storage.sql
          .exec("SELECT user_id FROM retained_outcome_participants")
          .toArray(),
      ).toContainEqual({ user_id: A.sub }),
    );
  });
  it("別本人には操作の結果を見せず、旧作成要求は新たな移動にならない", async () => {
    const id = issueCreationId().requestId;
    const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
    // ユーザーFKを既存作成で用意する。
    const source = await createRoomAs(A);
    const dest = await createRoomAs(C);
    const prepared = confirmation(await prepare(dest.inviteCode));
    expect(await account.status(B.sub, prepared.operationId)).toMatchObject({
      kind: "rejected",
      reason: "not_found",
    });
    expect(
      await account.prepare(
        A.sub,
        { kind: "create", input: { expectedPrincipal: A.sub, requestId: id } },
        false,
      ),
    ).toMatchObject({ kind: "ready" });
    expect(await listMemberIds(source.roomId)).not.toContain(A.sub);
  });
});

it("legacy複数在籍を検出し、開いたルームだけを確認なしに残す", async () => {
  const first = await createRoomAs(A);
  const socket = await connectRoomAs(A, first.roomId);
  await socket.next();
  const { insertRoom } = await import("../lib/db");
  const { initializeTestRoom } = await import("../test-helpers");
  const old = await insertRoom(env.DB, A.sub);
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(old.roomId));
  await initializeTestRoom(stub, A.sub, A.name, { roomId: old.roomId });
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  // 配備前に作られた旧在籍を再現する（初回索引は未作成）。
  await backdateBeforeParticipationIndex({
    users: [A.sub],
    rooms: [first.roomId, old.roomId],
  });
  await runInDurableObject(account, async (_account, state) => {
    await state.storage.delete([
      "participation-index",
      "participation-index-ready",
      "participation-index-cursor",
    ]);
  });
  expect(await account.mayOperate(A.sub, first.roomId)).toBe(false);
  const result = await account.inspect(A.sub, first.roomId);
  if (!result) throw new Error("legacy未検出");
  expect(result).toMatchObject({ kind: "ready", roomId: first.roomId });
  expect(await listMemberIds(first.roomId)).toContain(A.sub);
  expect(await account.mayOperate(A.sub, first.roomId)).toBe(true);
  expect(await listMemberIds(old.roomId)).not.toContain(A.sub);
  socket.close();
});

it("参加枠の仮確保は操作権を与えず、取消・期限切れで枠を戻す", async () => {
  const target = await createRoomAs(C);
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(target.roomId));
  for (let i = 0; i < 18; i++)
    await stub.upsertMember(`reserved-${i}`, "在籍者");
  const one = crypto.randomUUID(),
    two = crypto.randomUUID();
  expect(await stub.reserveParticipation(A.sub, one, 1)).toBe("ok");
  expect(await stub.isMember(A.sub)).toBe(false);
  expect(await stub.reserveParticipation(B.sub, two, 1)).toBe("room-full");
  await stub.cancelParticipation(A.sub, one, 1);
  expect(await stub.reserveParticipation(B.sub, two, 1)).toBe("ok");
  await runInRoomDO(target.roomId, (_room, state) =>
    state.storage.sql.exec(
      "UPDATE room_participation_reservations SET expires_at=?",
      Date.now() - 1,
    ),
  );
  // 取り消した世代では戻れないので、次の世代で確保し直す。
  expect(await stub.reserveParticipation(A.sub, one, 1)).toBe("stale");
  expect(await stub.reserveParticipation(A.sub, crypto.randomUUID(), 3)).toBe(
    "ok",
  );
});

it("古い参加commitと退出RPCが遅れても新世代の参加を変更しない", async () => {
  const target = await createRoomAs(C);
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(target.roomId));
  const old = crypto.randomUUID(),
    next = crypto.randomUUID();
  expect(await stub.reserveParticipation(A.sub, old, 1)).toBe("ok");
  expect(await stub.commitParticipation(A.sub, A.name, old, 1)).toBe("ok");
  const preview = await stub.participationPreview(
    A.sub,
    target.roomId,
    target.inviteCode,
    C.sub,
  );
  if (!preview) throw new Error("previewなし");
  await stub.leave(A.sub, "discard");
  expect(await stub.commitParticipation(A.sub, A.name, old, 1)).toBe("ok");
  expect(await stub.isMember(A.sub)).toBe(false);
  expect(await stub.reserveParticipation(A.sub, next, 2)).toBe("ok");
  expect(await stub.commitParticipation(A.sub, A.name, next, 2)).toBe("ok");
  expect(await stub.commitParticipation(A.sub, A.name, old, 1)).toBe("stale");
  expect(
    await stub.leaveForParticipation(
      A.sub,
      crypto.randomUUID(),
      preview,
      C.sub,
      "discard",
      1,
    ),
  ).toBe("changed");
  expect(await stub.isMember(A.sub)).toBe(true);
});

it("作成者が参加切替しても残る参加者の進行・タイマーを維持する", async () => {
  const source = await createRoomAs(A);
  await joinRoomAs(B, source.inviteCode);
  const socket = await connectRoomAs(B, source.roomId);
  await socket.next();
  const target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  await runInRoomDO(source.roomId, (_room, state) =>
    state.storage.sql.exec(
      "UPDATE timer_state SET status='running',duration_ms=60000,ends_at=?,remaining_ms=NULL WHERE id=1",
      Date.now() + 60000,
    ),
  );
  const before = await runInRoomDO(source.roomId, (room, state) => ({
    phase: room.getPhase(),
    timer: state.storage.sql.exec("SELECT * FROM timer_state").one(),
  }));
  expect(await commit(prepared.operationId)).toMatchObject({
    kind: "ready",
    roomId: target.roomId,
  });
  await runInRoomDO(source.roomId, (room, state) => {
    expect(room.isMember(B.sub)).toBe(true);
    expect(room.getPhase()).toEqual(before.phase);
    expect(state.storage.sql.exec("SELECT * FROM timer_state").one()).toEqual(
      before.timer,
    );
    expect(room.isMember(A.sub)).toBe(false);
  });
  socket.close();
});
it("ready保存後の停止で古いactiveが残っても成功先を操作できる", async () => {
  const source = await createRoomAs(A),
    target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  expect(await commit(prepared.operationId)).toMatchObject({ kind: "ready" });
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  await runInDurableObject(account, async (_account, state) =>
    state.storage.put("active", prepared.operationId),
  );
  expect(await account.mayOperate(A.sub, target.roomId)).toBe(true);
  expect(await account.inspect(A.sub, target.roomId)).toBeNull();
  expect(await listMemberIds(source.roomId)).not.toContain(A.sub);
});
it("再訪の不存在と非メンバーを同じ応答にして存在を漏らさない", async () => {
  const room = await createRoomAs(C);
  async function lookup(roomId: string) {
    return (
      await exports.default.fetch(
        "https://api.test/api/room-participation/prepare",
        {
          method: "POST",
          headers: {
            Cookie: await sessionCookieFor(A),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            expectedPrincipal: A.sub,
            target: { kind: "revisit", roomId },
          }),
        },
      )
    ).json();
  }
  expect(await lookup(room.roomId)).toEqual(await lookup(crypto.randomUUID()));
});
it("古い途中操作のactive解除後に新移動が確定しても旧操作を再開しない", async () => {
  const source = await createRoomAs(A),
    oldTarget = await createRoomAs(B),
    newTarget = await createRoomAs(C);
  const old = confirmation(await prepare(oldTarget.inviteCode));
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  await runInDurableObject(account, async (_account, state) => {
    const op = await state.storage.get<Record<string, unknown>>(
      `op:${old.operationId}`,
    );
    if (!op) throw new Error("opなし");
    op.phase = "joining";
    op.generation = 1;
    await state.storage.put(`op:${old.operationId}`, op);
    await state.storage.put("generation", 1);
  });
  const next = confirmation(await prepare(newTarget.inviteCode));
  expect(await commit(next.operationId)).toMatchObject({
    kind: "ready",
    roomId: newTarget.roomId,
  });
  expect(await account.status(A.sub, old.operationId)).toMatchObject({
    kind: "rejected",
    reason: "stale_operation",
  });
  expect(await listMemberIds(oldTarget.roomId)).not.toContain(A.sub);
  expect(await listMemberIds(source.roomId)).not.toContain(A.sub);
});
it("完了済み操作はdiscardとretainの再送を同じ本人退出として扱う", async () => {
  await createRoomAs(A);
  const target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  expect(await commit(prepared.operationId, "discard")).toMatchObject({
    kind: "ready",
  });
  expect(await commit(prepared.operationId, "retain")).toMatchObject({
    kind: "ready",
    roomId: target.roomId,
  });
});

async function suspendMove(
  operationId: string,
  phase: "leaving" | "joining",
  left: string[] = [],
) {
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  await runInDurableObject(account, async (_account, state) => {
    const key = `op:${operationId}`;
    const op = await state.storage.get<Record<string, unknown>>(key);
    if (!op) throw new Error("opなし");
    op.phase = phase;
    op.generation = 1;
    op.left = left;
    await state.storage.put(key, op);
    await state.storage.put("generation", 1);
    await state.storage.put("active", operationId);
  });
  return account;
}
async function expireAndFill(roomId: string, operationId: string) {
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
  expect(await stub.reserveParticipation(A.sub, operationId, 1)).toBe("ok");
  await runInRoomDO(roomId, (_room, state) =>
    state.storage.sql.exec(
      "UPDATE room_participation_reservations SET expires_at=?",
      Date.now() - 1,
    ),
  );
  for (let i = 0; i < 19; i++)
    expect(await stub.upsertMember(`capacity-${i}`, "在籍者")).toEqual({
      ok: true,
    });
  return stub;
}
it.each(["full", "closed"] as const)(
  "停止中に予約が失効して移動先が%sなら、再開しても元の在籍・招待URLを保つ",
  async (reason) => {
    const source = await createRoomAs(A),
      target = await createRoomAs(C);
    const prepared = confirmation(await prepare(target.inviteCode));
    const account = await suspendMove(prepared.operationId, "leaving");
    if (reason === "full")
      await expireAndFill(target.roomId, prepared.operationId);
    else {
      const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(target.roomId));
      expect(
        await stub.reserveParticipation(A.sub, prepared.operationId, 1),
      ).toBe("ok");
      await stub.disband(C.sub);
    }
    const result = await account.status(A.sub, prepared.operationId);
    const original = env.ROOM_DO.get(env.ROOM_DO.idFromName(source.roomId));
    expect(await original.isMember(A.sub)).toBe(true);
    expect(await original.isJoinable()).toBe(true);

    expect(result).toMatchObject({
      kind: "rejected",
      failure: {
        operationId: prepared.operationId,
        exitedSources: [],
        remainingSources: [{ roomId: source.roomId }],
        currentRoomId: source.roomId,
      },
    });
    const lookup = await exports.default.fetch(
      `https://api.test/api/rooms/lookup?code=${source.inviteCode}`,
      { headers: { Cookie: await sessionCookieFor(A) } },
    );
    expect(lookup.status).toBe(200);
  },
);
it("source退出後の確定満員は終端となり、同ID・遅延RPCで復活せず別移動を許す", async () => {
  const source = await createRoomAs(A),
    target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  const account = await suspendMove(prepared.operationId, "joining", [
    source.roomId,
  ]);
  const original = env.ROOM_DO.get(env.ROOM_DO.idFromName(source.roomId));
  expect(
    await original.leaveForParticipation(
      A.sub,
      prepared.operationId,
      prepared.sources[0],
      A.sub,
      "discard",
      1,
    ),
  ).toBe("left");
  const destination = await expireAndFill(target.roomId, prepared.operationId);
  const result = await account.status(A.sub, prepared.operationId);
  expect(result).toMatchObject({
    kind: "rejected",
    reason: "destination_full",
    failure: {
      exitedSources: [{ roomId: source.roomId, result: "left" }],
      remainingSources: [],
    },
  });
  await runInDurableObject(account, async (_account, state) =>
    expect(await state.storage.get("active")).toBeUndefined(),
  );
  expect(await account.status(A.sub, prepared.operationId)).toEqual(result);
  expect(
    await destination.commitParticipation(
      A.sub,
      A.name,
      prepared.operationId,
      1,
    ),
  ).toBe("stale");
  expect(await destination.isMember(A.sub)).toBe(false);
  const next = await createRoomAs(B);
  expect(
    await account.prepare(A.sub, { kind: "join", code: next.inviteCode }, true),
  ).toMatchObject({ kind: "ready", roomId: next.roomId });
  expect(await account.status(A.sub, prepared.operationId)).toEqual(result);
  expect(await account.mayOperate(A.sub, next.roomId)).toBe(true);
  expect(await original.isMember(A.sub)).toBe(false);
});
it("部分退出のreceiptを照合して、予約失効の満員では残りのsourceを退出させず事実を返す", async () => {
  const first = await createRoomAs(A),
    remaining = await createRoomAs(B),
    target = await createRoomAs(C);
  const survivor = env.ROOM_DO.get(env.ROOM_DO.idFromName(remaining.roomId));
  await survivor.upsertMember(A.sub, A.name);
  // 旧APIで複数在籍になった状態から、初回の照合を行う。
  await backdateBeforeParticipationIndex({
    users: [A.sub],
    rooms: [first.roomId, remaining.roomId],
  });
  await runInDurableObject(
    env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub)),
    async (_account, state) => {
      await state.storage.delete([
        "participation-index",
        "participation-index-ready",
        "participation-index-cursor",
      ]);
    },
  );
  const prepared = confirmation(await prepare(target.inviteCode));
  const account = await suspendMove(prepared.operationId, "leaving");
  const original = env.ROOM_DO.get(env.ROOM_DO.idFromName(first.roomId));
  const expected = prepared.sources.find((s) => s.roomId === first.roomId);
  if (!expected) throw new Error("sourceなし");
  expect(
    await original.leaveForParticipation(
      A.sub,
      prepared.operationId,
      expected,
      A.sub,
      "discard",
      1,
    ),
  ).toBe("left");
  await expireAndFill(target.roomId, prepared.operationId);
  const result = await account.status(A.sub, prepared.operationId);
  expect(await survivor.isMember(A.sub)).toBe(true);
  expect(await survivor.isJoinable()).toBe(true);
  expect(result).toMatchObject({
    kind: "rejected",
    failure: {
      exitedSources: [{ roomId: first.roomId, result: "left" }],
      remainingSources: [{ roomId: remaining.roomId }],
      currentRoomId: remaining.roomId,
    },
  });
  expect(await account.mayOperate(A.sub, remaining.roomId)).toBe(true);
});
it("sourceへ遅れて届いたRPCも予約期限切れなら退出せず、終端取消fence後の旧RPCも拒否する", async () => {
  const source = await createRoomAs(A),
    target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  const account = await suspendMove(prepared.operationId, "leaving");
  const original = env.ROOM_DO.get(env.ROOM_DO.idFromName(source.roomId));
  expect(
    await original.leaveForParticipation(
      A.sub,
      prepared.operationId,
      prepared.sources[0],
      A.sub,
      "discard",
      1,
      Date.now() - 1,
    ),
  ).toBe("reservation-expired");
  expect(await original.isMember(A.sub)).toBe(true);
  await expireAndFill(target.roomId, prepared.operationId);
  expect(await account.status(A.sub, prepared.operationId)).toMatchObject({
    kind: "rejected",
  });
  expect(
    await original.leaveForParticipation(
      A.sub,
      prepared.operationId,
      prepared.sources[0],
      A.sub,
      "discard",
      1,
      Date.now() + 120000,
    ),
  ).toBe("changed");
  expect(await original.isMember(A.sub)).toBe(true);
});
it("取消fenceの途中停止は保存済み終端意図から回復し、source退出へ戻らない", async () => {
  const source = await createRoomAs(A),
    target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  const account = await suspendMove(prepared.operationId, "leaving");
  await runInDurableObject(account, async (_account, state) => {
    const key = `op:${prepared.operationId}`;
    const op = await state.storage.get<Record<string, unknown>>(key);
    if (!op) throw new Error("opなし");
    op.terminalFailure = {
      reason: "destination_closed",
      error: "移動先が終了しました。",
    };
    await state.storage.put(key, op);
  });
  await env.ROOM_DO.get(
    env.ROOM_DO.idFromName(target.roomId),
  ).cancelParticipation(A.sub, prepared.operationId, 1);
  expect(await account.status(A.sub, prepared.operationId)).toMatchObject({
    kind: "rejected",
    reason: "destination_closed",
    failure: { exitedSources: [], currentRoomId: source.roomId },
  });
  expect(
    await env.ROOM_DO.get(env.ROOM_DO.idFromName(source.roomId)).isMember(
      A.sub,
    ),
  ).toBe(true);
  expect(await account.mayOperate(A.sub, source.roomId)).toBe(true);
});
it("参加commitの応答消失後に移動先が完了しても、receiptを結果として取り出し再参加しない", async () => {
  const source = await createRoomAs(A),
    target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  const account = await suspendMove(prepared.operationId, "joining", [
    source.roomId,
  ]);
  expect(
    await env.ROOM_DO.get(
      env.ROOM_DO.idFromName(source.roomId),
    ).leaveForParticipation(
      A.sub,
      prepared.operationId,
      prepared.sources[0],
      A.sub,
      "discard",
      1,
    ),
  ).toBe("left");
  const destination = env.ROOM_DO.get(env.ROOM_DO.idFromName(target.roomId));
  expect(
    await destination.reserveParticipation(A.sub, prepared.operationId, 1),
  ).toBe("ok");
  expect(
    await destination.commitParticipation(
      A.sub,
      A.name,
      prepared.operationId,
      1,
    ),
  ).toBe("ok");
  await runInRoomDO(target.roomId, (_room, state) =>
    state.storage.sql.exec("UPDATE room_state SET outcome_published=1"),
  );
  expect(await account.status(A.sub, prepared.operationId)).toMatchObject({
    kind: "ready",
    roomId: target.roomId,
  });
  expect(await destination.isJoinable()).toBe(false);
});
it("作成publishの応答消失後は受付期限切れでも確定結果を取得し、現在の参加を終了させない", async () => {
  const room = await createRoomAs(A);
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  let operationId = "";
  await runInDurableObject(account, async (_account, state) => {
    const ops = await state.storage.list<Record<string, unknown>>({
      prefix: "op:",
    });
    const entry = [...ops.entries()][0];
    if (!entry) throw new Error("opなし");
    operationId = entry[0].slice(3);
    const op = entry[1];
    delete op.result;
    op.phase = "joining";
    await state.storage.put(entry[0], op);
    await state.storage.put("active", operationId);
  });
  await env.DB.prepare(
    "UPDATE room_creation_policy SET retired_before=? WHERE id=1",
  )
    .bind(Date.now() + 1000)
    .run();
  expect(await account.status(A.sub, operationId)).toMatchObject({
    kind: "ready",
    roomId: room.roomId,
  });
  expect(
    await env.ROOM_DO.get(env.ROOM_DO.idFromName(room.roomId)).isJoinable(),
  ).toBe(true);
});
it("未公開の作成が失効した終端はRoomDOも閉じ、遅延initializeで活動参加を復活させない", async () => {
  const source = await createRoomAs(A),
    issued = issueCreationId();
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  const target = await createRoomAs(C);
  const legacy = confirmation(await prepare(target.inviteCode));
  const prepared = {
    ...legacy,
    target: {
      kind: "create" as const,
      input: {
        expectedPrincipal: A.sub,
        requestId: issued.requestId,
        name: "中断した作成",
      },
    },
  };
  await runInDurableObject(account, async (_account, state) => {
    const op = await state.storage.get<Record<string, unknown>>(
      `op:${legacy.operationId}`,
    );
    await state.storage.put(`op:${legacy.operationId}`, {
      ...op,
      confirmation: prepared,
      destination: undefined,
    });
  });
  const { reserveRoomCreation, creationIdentity } = await import(
    "../lib/room-creation"
  );
  const creation = await reserveRoomCreation(
    env.DB,
    A.sub,
    issued.requestId,
    "中断した作成",
  );
  await suspendMove(prepared.operationId, "joining", [source.roomId]);
  await runInDurableObject(account, async (_account, state) => {
    const key = `op:${prepared.operationId}`;
    const op = await state.storage.get<Record<string, unknown>>(key);
    if (!op) throw new Error("opなし");
    op.destination = {
      roomId: creation.room_id,
      inviteCode: creation.invite_code,
      hostId: A.sub,
    };
    await state.storage.put(key, op);
  });
  expect(
    await env.ROOM_DO.get(
      env.ROOM_DO.idFromName(source.roomId),
    ).leaveForParticipation(
      A.sub,
      prepared.operationId,
      prepared.sources[0],
      A.sub,
      "discard",
      1,
    ),
  ).toBe("left");
  const destination = env.ROOM_DO.get(env.ROOM_DO.idFromName(creation.room_id));
  expect(
    await destination.initializeCreation(
      creationIdentity(creation),
      A.name,
      creation.name,
    ),
  ).toBe("ready");
  await env.DB.prepare(
    "UPDATE room_creation_policy SET retired_before=? WHERE id=1",
  )
    .bind(Date.now() + 1000)
    .run();
  expect(await account.status(A.sub, prepared.operationId)).toMatchObject({
    kind: "rejected",
    reason: "expired",
  });
  expect(await destination.isMember(A.sub)).toBe(false);
  expect(
    await destination.initializeCreation(
      creationIdentity(creation),
      A.name,
      creation.name,
    ),
  ).toBe("closed");
});
it("他の参加者の退出後も同じ決定の再送は確定済みの移動結果を返す", async () => {
  const source = await createRoomAs(A);
  await joinRoomAs(B, source.inviteCode);
  const target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  await env.ROOM_DO.get(env.ROOM_DO.idFromName(source.roomId)).leave(B.sub);
  const result = await commit(prepared.operationId);
  expect(result).toMatchObject({ kind: "ready", roomId: target.roomId });
  expect(await commit(prepared.operationId)).toEqual(result);
});

it("公開commitは確認version欠落を現在versionで補わず拒否する", async () => {
  const source = await createRoomAs(A),
    target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  const response = await exports.default.fetch(
    "https://api.test/api/room-participation/commit",
    {
      method: "POST",
      headers: {
        Cookie: await sessionCookieFor(A),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        operationId: prepared.operationId,
        expectedPrincipal: A.sub,
        outcomeAccess: "discard",
      }),
    },
  );
  expect(response.status).toBe(400);
  expect(
    await env.ROOM_DO.get(env.ROOM_DO.idFromName(source.roomId)).isMember(
      A.sub,
    ),
  ).toBe(true);
});

it("照合済みのアカウントは無関係なルームの障害に影響されず操作・切替できる", async () => {
  const source = await createRoomAs(A);
  const unrelated = await createRoomAs(B);
  const target = await createRoomAs(C);
  await runInRoomDO(unrelated.roomId, (_room, state) => {
    state.storage.sql.exec("DROP TABLE completed_room");
  });
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  await expect(account.mayOperate(A.sub, source.roomId)).resolves.toBe(true);
  const prepared = confirmation(await prepare(target.inviteCode));
  expect(prepared.sources.map((source) => source.roomId)).toEqual([
    source.roomId,
  ]);
  expect(await commit(prepared.operationId)).toMatchObject({
    kind: "ready",
    roomId: target.roomId,
  });
  expect(await account.mayOperate(A.sub, source.roomId)).toBe(false);
  expect(await account.mayOperate(A.sub, target.roomId)).toBe(true);
});

it("アカウント照会の通信障害はWS操作を拒否し、接続を壊さず再試行できる", async () => {
  const source = await createRoomAs(A);
  const socket = await connectRoomAs(A, source.roomId);
  await socket.next();
  await runInRoomDO(source.roomId, async (room, state) => {
    const bindings = Reflect.get(room, "env") as Env;
    const original = bindings.ACCOUNT_DO;
    bindings.ACCOUNT_DO = {
      idFromName: (name: string) => original.idFromName(name),
      get: () => ({
        mayOperate: async () => {
          throw new Error("unavailable");
        },
      }),
    } as unknown as Env["ACCOUNT_DO"];
    try {
      const server = state.getWebSockets()[0];
      await expect(
        room.webSocketMessage(
          server,
          JSON.stringify({
            type: "timer:start",
            durationMs: 60000,
            expectedHostRevision: 0,
          }),
        ),
      ).resolves.toBeUndefined();
    } finally {
      bindings.ACCOUNT_DO = original;
    }
  });
  expect(await socket.next()).toMatchObject({
    type: "error",
    code: "forbidden",
  });
  socket.ws.send(
    JSON.stringify({
      type: "timer:start",
      durationMs: 60000,
      expectedHostRevision: 0,
    }),
  );
  expect(await socket.next()).toMatchObject({ type: "timer:updated" });
  socket.close();
});

/** ルームの参加状況の照会を失敗させる。戻す関数を返す。 */
async function breakParticipationPreview(
  roomId: string,
): Promise<() => Promise<void>> {
  const schema = await runInRoomDO(roomId, (_room, state) => {
    const schema = state.storage.sql
      .exec<{ sql: string }>(
        "SELECT sql FROM sqlite_master WHERE name='completed_room'",
      )
      .one().sql;
    state.storage.sql.exec("DROP TABLE completed_room");
    return schema;
  });
  return () =>
    runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(schema);
    });
}

it("参加の索引より後に作られた利用者は、旧在籍を探して全ルームを照会せずにルームを作れる", async () => {
  // 本番ではルームが増えるほど初回の照会が長くなり、新しい利用者の最初の作成が打ち切られた。
  const unrelated = await createRoomAs(B);
  await backdateBeforeParticipationIndex({ rooms: [unrelated.roomId] });
  const restore = await breakParticipationPreview(unrelated.roomId);
  const newcomer = {
    sub: crypto.randomUUID(),
    email: "newcomer634@example.test",
    name: "はじめての人",
  };
  const created = await createRoomAs(newcomer);
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(newcomer.sub));
  expect(await account.mayOperate(newcomer.sub, created.roomId)).toBe(true);
  await restore();
});

it("索引より前からの利用者の旧在籍照合は、索引より後に作られたルームを照会しない", async () => {
  const source = await createRoomAs(A);
  await backdateBeforeParticipationIndex({
    users: [A.sub],
    rooms: [source.roomId],
  });
  const unrelated = await createRoomAs(B);
  const restore = await breakParticipationPreview(unrelated.roomId);
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  await runInDurableObject(account, async (_account, state) => {
    await state.storage.delete([
      "participation-index",
      "participation-index-ready",
      "participation-index-cursor",
    ]);
  });
  expect(
    await account.prepare(A.sub, { kind: "revisit", roomId: source.roomId }),
  ).toMatchObject({ kind: "ready", roomId: source.roomId });
  expect(await account.mayOperate(A.sub, source.roomId)).toBe(true);
  await restore();
});

it("初回の旧在籍照合が失敗したら操作を許可せず、再照合できる結果を返す", async () => {
  const source = await createRoomAs(A);
  const unrelated = await createRoomAs(B);
  await backdateBeforeParticipationIndex({
    users: [A.sub],
    rooms: [source.roomId, unrelated.roomId],
  });
  const schema = await runInRoomDO(unrelated.roomId, (_room, state) => {
    const schema = state.storage.sql
      .exec<{ sql: string }>(
        "SELECT sql FROM sqlite_master WHERE name='completed_room'",
      )
      .one().sql;
    state.storage.sql.exec("DROP TABLE completed_room");
    return schema;
  });
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  await runInDurableObject(account, async (_account, state) => {
    await state.storage.delete([
      "participation-index",
      "participation-index-ready",
      "participation-index-cursor",
    ]);
  });
  await expect(
    account.prepare(A.sub, { kind: "revisit", roomId: source.roomId }),
  ).resolves.toMatchObject({
    kind: "rejected",
    reason: "participation_unavailable",
  });
  expect(await account.mayOperate(A.sub, source.roomId)).toBe(false);
  await runInRoomDO(unrelated.roomId, (_room, state) => {
    state.storage.sql.exec(schema);
  });
  expect(
    await account.prepare(A.sub, { kind: "revisit", roomId: source.roomId }),
  ).toMatchObject({ kind: "ready", roomId: source.roomId });
  expect(await account.mayOperate(A.sub, source.roomId)).toBe(true);
});

it("複数ページの旧在籍照合を同時に開始しても候補を重複させない", async () => {
  const source = await createRoomAs(A);
  await createRoomAs(B);
  const { insertRoom } = await import("../lib/db");
  const { initializeTestRoom } = await import("../test-helpers");
  for (let i = 0; i < 17; i++) {
    const room = await insertRoom(env.DB, B.sub);
    await initializeTestRoom(
      env.ROOM_DO.get(env.ROOM_DO.idFromName(room.roomId)),
      B.sub,
      B.name,
      { roomId: room.roomId },
    );
  }
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  await runInDurableObject(account, async (_account, state) => {
    await state.storage.delete([
      "participation-index",
      "participation-index-ready",
      "participation-index-cursor",
    ]);
  });
  expect(
    await Promise.all([
      account.inspect(A.sub, source.roomId),
      account.inspect(A.sub, source.roomId),
    ]),
  ).toEqual([null, null]);
  expect(await account.mayOperate(A.sub, source.roomId)).toBe(true);
});

it("保存済み旧操作の開始前に移動先が終了しても、元を退出させずロックを解放する", async () => {
  const source = await createRoomAs(A),
    target = await createRoomAs(C);
  const prepared = confirmation(await prepare(target.inviteCode));
  await env.ROOM_DO.get(env.ROOM_DO.idFromName(target.roomId)).disband(C.sub);
  const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
  expect(await commit(prepared.operationId)).toMatchObject({
    kind: "rejected",
    failure: {
      exitedSources: [],
      remainingSources: [{ roomId: source.roomId }],
    },
  });
  expect(await listMemberIds(source.roomId)).toContain(A.sub);
  expect(await account.mayOperate(A.sub, source.roomId)).toBe(true);
});

it.each(["info", "websocket"] as const)(
  "別タブの移動を再開した%s応答を通常の200にせず、同じ操作の回復へ渡す",
  async (entry) => {
    const source = await createRoomAs(A),
      target = await createRoomAs(C);
    const prepared = confirmation(await prepare(target.inviteCode));
    await suspendMove(prepared.operationId, "leaving");
    const response = await exports.default.fetch(
      `https://api.test/api/rooms/${source.roomId}${entry === "websocket" ? "/ws" : ""}`,
      {
        headers: {
          Cookie: await sessionCookieFor(A),
          ...(entry === "websocket" ? { Upgrade: "websocket" } : {}),
        },
      },
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      kind: "pending",
      operationId: prepared.operationId,
    });
    const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(A.sub));
    expect(await account.status(A.sub, prepared.operationId)).toMatchObject({
      kind: "ready",
      roomId: target.roomId,
    });
    expect(await listMemberIds(source.roomId)).not.toContain(A.sub);
    expect(await listMemberIds(target.roomId)).toContain(A.sub);
  },
);
