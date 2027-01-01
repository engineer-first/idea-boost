import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SharingState } from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  sessionCookieFor,
  startTimerForTest,
} from "../test-helpers";
import { syncRoomAlarm } from "./alarms";
import { RoomBroadcaster } from "./broadcast";
import { phaseHandlers } from "./phase";
import { getPhase, savePhase } from "./phase-store";
import { broadcastSharing, sharingHandlers } from "./sharing";
import { resetSharingForPhase } from "./sharing-state";
import { resetTimerState } from "./timer";

// 発表者の操作を検証するテストでは抽選結果を固定する。
beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.999);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const host = {
  sub: "11111111-1111-4111-8111-111111111111",
  name: "Ken Mori",
  email: "host@example.test",
};
const guest = {
  sub: "22222222-2222-4222-8222-222222222222",
  name: "参加者",
  email: "guest@example.test",
};
const roomIdBySocket = new WeakMap<RoomSocket, string>();
async function setup() {
  const { roomId, inviteCode } = await createRoomAs(host);
  await joinRoomAs(guest, inviteCode);
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
  await stub.setPhase({ kind: "step", phase: 1, step: 1 }, host.sub);
  const owner = await connectRoomAs(host, roomId);
  await owner.next();
  const member = await connectRoomAs(guest, roomId);
  await member.next();
  roomIdBySocket.set(owner, roomId);
  roomIdBySocket.set(member, roomId);
  return { roomId, inviteCode, owner, member, stub };
}
describe("一人ずつの共有", () => {
  it("発表順の抽選に作成者も含める", async () => {
    const { roomId } = await createRoomAs(host);
    const room = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
    await room.upsertMember(guest.sub, guest.name);
    await runInRoomDO(roomId, (_, state) => {
      const random = vi.spyOn(Math, "random").mockReturnValue(0);
      try {
        resetSharingForPhase(state.storage.sql, {
          kind: "step",
          phase: 1,
          step: 2,
        });
        const row = state.storage.sql
          .exec("SELECT state_json FROM sharing_state WHERE id=1")
          .one();
        const sharing = JSON.parse(String(row.state_json)) as SharingState;
        expect(sharing.order.map(({ userId }) => userId)).toEqual([
          guest.sub,
          host.sub,
        ]);
      } finally {
        random.mockRestore();
      }
    });
  });

  it("開始前の共有進行を拒否する", async () => {
    const { owner, member } = await setup();
    member.ws.send(
      JSON.stringify({
        type: "sharing:start",
        revision: crypto.randomUUID(),
        durationMs: 180000,
      }),
    );
    expect(await member.next()).toMatchObject({
      type: "error",
      code: "forbidden",
    });
    owner.close();
    member.close();
  });
  it("共有へ入ると誰の操作も待たずに1人目の発表を予約し、予告後に計時する", async () => {
    const { owner, member, roomId } = await setup();
    owner.ws.send(
      JSON.stringify({
        type: "phase:next",
        ...(await currentPhaseExpectation(roomId)),
      }),
    );
    await nextOfType(owner, "phase:updated");
    const reconnect = await connectRoomAs(host, roomId);
    expect(await reconnect.next()).toMatchObject({
      type: "snapshot",
      timer: { status: "idle" },
      sharing: {
        status: "active",
        order: [{ userId: host.sub }, { userId: guest.sub }],
        results: [],
        currentIndex: 0,
        startsAt: expect.any(Number),
      },
    });
    await makeTurnDue(roomId);
    expect(await currentSnapshot(roomId)).toMatchObject({
      timer: { status: "running", durationMs: 180000 },
      sharing: { status: "active", currentIndex: 0, startsAt: null },
    });
    owner.close();
    member.close();
    reconnect.close();
  });

  it("自動で始める1人目が退出済みなら、パスとして次の人から始める", async () => {
    const { roomId } = await createRoomAs(host);
    const room = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
    await room.upsertMember(guest.sub, guest.name);
    await runInRoomDO(roomId, (_, state) => {
      const sql = state.storage.sql;
      const departed = {
        userId: "33333333-3333-4333-8333-333333333333",
        name: "退出済み",
        color: "yellow" as const,
      };
      resetSharingForPhase(sql, { kind: "step", phase: 1, step: 2 });
      const previous = JSON.parse(
        String(
          sql.exec("SELECT state_json FROM sharing_state WHERE id=1").one()
            .state_json,
        ),
      ) as SharingState;
      sql.exec(
        "UPDATE sharing_state SET state_json = ?1 WHERE id = 1",
        JSON.stringify({ ...previous, order: [departed, ...previous.order] }),
      );
      resetSharingForPhase(sql, { kind: "step", phase: 2, step: 2 }, true);
      const sharing = JSON.parse(
        String(
          sql.exec("SELECT state_json FROM sharing_state WHERE id=1").one()
            .state_json,
        ),
      ) as SharingState;
      expect(sharing).toMatchObject({
        status: "active",
        results: ["passed"],
        currentIndex: 1,
        startsAt: expect.any(Number),
      });
    });
  });

  it("最後の発表者が完了しても共有画面に留まり、次の操作を選べる", async () => {
    const { owner, member, roomId } = await setup();
    await runInRoomDO(roomId, async (_, state) => {
      const sharingPhase = {
        kind: "step" as const,
        phase: 1 as const,
        step: 2 as const,
      };
      await state.storage.transaction(async () => {
        savePhase(state.storage.sql, sharingPhase);
        resetSharingForPhase(state.storage.sql, sharingPhase);
        resetTimerState(state.storage.sql);
        await syncRoomAlarm(state.storage, state.storage.sql);
      });
      broadcastSharing({
        sql: state.storage.sql,
        broadcaster: new RoomBroadcaster(state),
      });
    });
    const ready = (await nextOfType(owner, "sharing:updated")).sharing;
    member.ws.send(
      JSON.stringify({
        type: "sharing:start",
        revision: ready.revision,
        durationMs: 30000,
      }),
    );
    await nextOfType(owner, "sharing:updated");
    await makeTurnDue(roomId);
    const firstTurn = (await nextOfType(owner, "sharing:updated")).sharing;
    await expireTurn(roomId);
    owner.ws.send(
      JSON.stringify({
        type: "sharing:advance",
        revision: firstTurn.revision,
        outcome: "done",
      }),
    );
    await nextOfType(owner, "sharing:updated");
    await makeTurnDue(roomId);
    const finalTurn = (await nextOfType(owner, "sharing:updated")).sharing;
    await expireTurn(roomId);

    member.ws.send(
      JSON.stringify({
        type: "sharing:advance",
        revision: finalTurn.revision,
        outcome: "done",
      }),
    );
    let completed = await nextOfType(member, "sharing:updated");
    while (
      completed.type === "sharing:updated" &&
      (completed.sharing as SharingState).status !== "complete"
    )
      completed = await nextOfType(member, "sharing:updated");
    if (completed.type !== "sharing:updated") {
      throw new Error(`sharing:updatedを期待: ${completed.type}`);
    }
    expect(completed).toMatchObject({
      type: "sharing:updated",
      sharing: { status: "complete" },
    });
    expect(await currentSnapshot(roomId)).toMatchObject({
      phase: { kind: "step", phase: 1, step: 2 },
      timer: { status: "ended" },
    });
    owner.ws.send(
      JSON.stringify({
        type: "phase:restart-writing",
        ...(await currentPhaseExpectation(roomId)),
      }),
    );
    expect(await nextOfType(owner, "phase:updated")).toMatchObject({
      phase: { kind: "step", phase: 1, step: 1 },
      isAdditionalWriting: true,
    });
    expect(await currentSnapshot(roomId)).toMatchObject({
      phase: { kind: "step", phase: 1, step: 1 },
      timer: { status: "idle" },
    });
    owner.close();
    member.close();
  });
});

async function enterSharing(owner: RoomSocket, roomId: string) {
  owner.ws.send(
    JSON.stringify({
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    }),
  );
  await nextOfType(owner, "phase:updated");
  const connection = await connectRoomAs(host, roomId);
  const snapshot = await connection.next();
  connection.close();
  if (snapshot.type !== "snapshot" || !snapshot.sharing)
    throw new Error("共有状態がない");
  return snapshot.sharing;
}
// 更新前の共有待機状態を再現し、開始ボタンの互換経路も引き続き検証する。
async function prepareLegacySharing(_owner: RoomSocket, roomId: string) {
  await runInRoomDO(roomId, async (_, state) => {
    await state.storage.transaction(async () => {
      const phase = getPhase(state.storage.sql);
      if (phase.kind !== "step") throw new Error("作業フェーズではない");
      const sharingPhase = { ...phase, step: 2 };
      savePhase(state.storage.sql, sharingPhase);
      resetSharingForPhase(state.storage.sql, sharingPhase);
      resetTimerState(state.storage.sql);
      await syncRoomAlarm(state.storage, state.storage.sql);
    });
  });
  return (await currentSnapshot(roomId)).sharing;
}
async function makeTurnDue(roomId: string) {
  await runInRoomDO(roomId, async (instance, state) => {
    state.storage.sql.exec(
      "UPDATE sharing_state SET state_json = json_set(state_json, '$.startsAt', ?1) WHERE id = 1",
      Date.now() - 1,
    );
    await instance.alarm();
  });
}
async function expireTurn(roomId: string) {
  await runInRoomDO(roomId, async (instance, state) => {
    state.storage.sql.exec(
      "UPDATE timer_state SET ends_at = ?1 WHERE id = 1",
      Date.now() - 1,
    );
    await instance.alarm();
  });
}
async function currentSnapshot(roomId: string) {
  const connection = await connectRoomAs(host, roomId);
  const snapshot = await connection.next();
  connection.close();
  if (snapshot.type !== "snapshot" || !snapshot.sharing)
    throw new Error("共有状態がない");
  return { ...snapshot, sharing: snapshot.sharing };
}

describe("共有の遷移と同期", () => {
  it("開始で即座に発表者を揃え、2秒間計時せず、その後同じ持ち時間で開始する", async () => {
    const { owner, member, roomId, stub } = await setup();
    const ready = await prepareLegacySharing(owner, roomId);
    const before = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(before);
    try {
      owner.ws.send(
        JSON.stringify({
          type: "sharing:start",
          revision: ready.revision,
          durationMs: 180000,
        }),
      );
      const pending = await nextOfType(owner, "sharing:updated");
      expect(pending.sharing).toMatchObject({
        status: "active",
        currentIndex: 0,
        durationMs: 180000,
      });
      expect(pending.sharing.startsAt).toBe(before + 2000);
      clock.mockReturnValue(before + 1999);
      expect(pending.timer).toEqual({ status: "idle" });
      expect(await nextOfType(member, "sharing:updated")).toEqual(pending);
      await runInRoomDO(roomId, (instance) => instance.alarm());
      expect(await stub.getTimerState()).toEqual({ status: "idle" });
      expect((await currentSnapshot(roomId)).sharing).toEqual(pending.sharing);
      // 実際のAlarm経路で、予告期限ちょうどに持ち時間が始まることを検証する。
      clock.mockReturnValue(before + 2000);
      await runInRoomDO(roomId, (instance) => instance.alarm());
      const running = await nextOfType(owner, "sharing:updated");
      expect(running.timer).toMatchObject({
        status: "running",
        durationMs: 180000,
      });
      if (running.timer.status !== "running")
        throw new Error("計時が開始していない");
      expect(running.serverNow).toBe(before + 2000);
      expect(running.timer.endsAt).toBe(before + 2000 + 180000);
      expect(running.timer.endsAt - running.serverNow).toBe(180000);
      expect(running.sharing.startsAt).toBeNull();
      expect(await nextOfType(member, "sharing:updated")).toEqual(running);
    } finally {
      clock.mockRestore();
      owner.close();
      member.close();
    }
  });

  it("延長終了の自動交代を全員に同期し、次の発表に延長を持ち越さない", async () => {
    const { owner, member, roomId } = await setup();
    const ready = await prepareLegacySharing(owner, roomId);
    owner.ws.send(
      JSON.stringify({
        type: "sharing:start",
        revision: ready.revision,
        durationMs: 30000,
      }),
    );
    const pending = await nextOfType(owner, "sharing:updated");
    owner.ws.send(
      JSON.stringify({
        type: "sharing:advance",
        revision: pending.sharing.revision,
        outcome: "done",
      }),
    );
    expect((await nextOfType(owner, "sharing:updated")).sharing).toEqual(
      pending.sharing,
    );
    await makeTurnDue(roomId);
    let state = (await nextOfType(owner, "sharing:updated")).sharing;
    member.ws.send(
      JSON.stringify({
        type: "sharing:advance",
        revision: state.revision,
        outcome: "done",
      }),
    );
    expect(await nextOfType(member, "error")).toMatchObject({
      code: "forbidden",
    });
    await expireTurn(roomId);
    expect(await nextOfType(owner, "timer:updated")).toMatchObject({
      timer: { status: "ended" },
    });
    expect(await nextOfType(member, "timer:updated")).toMatchObject({
      timer: { status: "ended" },
    });
    owner.ws.send(JSON.stringify({ type: "timer:extend" }));
    const extended = await nextOfType(owner, "timer:updated");
    expect(extended).toMatchObject({
      timer: { status: "running", durationMs: 60000, extensionUsed: true },
    });
    expect(await nextOfType(member, "timer:updated")).toEqual(extended);
    await expireTurn(roomId);
    expect(await nextOfType(owner, "timer:updated")).toMatchObject({
      timer: { status: "ended", extensionUsed: true },
    });
    const advance = {
      type: "sharing:advance",
      revision: state.revision,
      outcome: "passed",
    };
    owner.ws.send(JSON.stringify(advance));
    owner.ws.send(JSON.stringify(advance));
    state = (await nextOfType(owner, "sharing:updated")).sharing;
    expect(state).toMatchObject({
      currentIndex: 1,
      results: ["done"],
      durationMs: 30000,
    });
    expect((await nextOfType(member, "sharing:updated")).sharing).toEqual(
      state,
    );
    expect((await nextOfType(owner, "sharing:updated")).sharing).toEqual(state);
    expect((await nextOfType(owner, "sharing:updated")).sharing).toEqual(state);
    await makeTurnDue(roomId);
    const second = await nextOfType(owner, "sharing:updated");
    expect(second.timer).toMatchObject({
      status: "running",
      durationMs: 30000,
    });
    expect(second.timer).not.toHaveProperty("extensionUsed");
    owner.ws.send(JSON.stringify(advance));
    expect(
      (await nextOfType(owner, "sharing:updated")).sharing.currentIndex,
    ).toBe(1);
    await expireTurn(roomId);
    member.ws.send(
      JSON.stringify({
        type: "sharing:advance",
        revision: state.revision,
        outcome: "done",
      }),
    );
    const completed = await nextOfType(owner, "sharing:updated");
    expect(completed.sharing).toMatchObject({
      status: "complete",
      currentIndex: null,
      startsAt: null,
      results: ["done", "done"],
    });
    expect(completed.timer).toMatchObject({
      status: "ended",
      durationMs: 30000,
    });
    const snapshot = await currentSnapshot(roomId);
    expect(snapshot.phase).toEqual({ kind: "step", phase: 1, step: 2 });
    expect(snapshot.timer).toMatchObject({ status: "ended" });
    owner.close();
    member.close();
  });

  it("途中参加は末尾へ一度追加し、再接続と3フェーズの共有で順番を維持する", async () => {
    const { owner, member, roomId, inviteCode, stub } = await setup();
    const ready = await prepareLegacySharing(owner, roomId);
    const late = {
      sub: "33333333-3333-4333-8333-333333333333",
      name: "途中参加",
      email: "late@example.test",
    };
    await joinRoomAs(late, inviteCode);
    await joinRoomAs(late, inviteCode);
    const joined = (await nextOfType(owner, "sharing:updated")).sharing;
    expect(joined.order.map(({ userId }) => userId)).toEqual([
      ...ready.order.map(({ userId }) => userId),
      late.sub,
    ]);
    owner.ws.send(
      JSON.stringify({
        type: "sharing:start",
        revision: joined.revision,
        durationMs: 30000,
      }),
    );
    const pending = await nextOfType(owner, "sharing:updated");
    const returned = await currentSnapshot(roomId);
    expect(returned).toMatchObject({
      sharing: pending.sharing,
      timer: pending.timer,
    });
    for (const phase of [2, 3] as const) {
      await stub.setPhase({ kind: "step", phase, step: 1 }, host.sub);
      const reset = await enterSharing(owner, roomId);
      expect(reset.order).toEqual(joined.order);
      expect(reset).toMatchObject({
        status: "active",
        results: [],
        currentIndex: 0,
        startsAt: expect.any(Number),
      });
      expect((await currentSnapshot(roomId)).timer).toEqual({ status: "idle" });
    }
    owner.close();
    member.close();
  });

  it("参加者は有効な版で開始・交代でき、非メンバーは接続できない", async () => {
    const { owner, member, roomId } = await setup();
    const ready = await prepareLegacySharing(owner, roomId);
    member.ws.send(
      JSON.stringify({
        type: "sharing:start",
        durationMs: 30000,
        revision: ready.revision,
      }),
    );
    const startedMessage = await nextOfType(member, "sharing:updated");
    if (startedMessage.type !== "sharing:updated") {
      throw new Error(`sharing:updatedを期待: ${startedMessage.type}`);
    }
    const started = startedMessage.sharing as SharingState;
    member.ws.send(
      JSON.stringify({
        type: "sharing:advance",
        outcome: "passed",
        revision: started.revision,
      }),
    );
    expect(await nextOfType(member, "sharing:updated")).toMatchObject({
      type: "sharing:updated",
    });
    const outsider = {
      sub: "44444444-4444-4444-8444-444444444444",
      name: "外部",
      email: "outside@example.test",
    };
    const response = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/ws`,
      {
        headers: {
          Upgrade: "websocket",
          Cookie: await sessionCookieFor(outsider),
        },
      },
    );
    expect(response.status).toBe(404);
    expect(
      (
        await exports.default.fetch(`https://api.test/api/rooms/${roomId}/ws`, {
          headers: { Upgrade: "websocket" },
        })
      ).status,
    ).toBe(401);
    owner.close();
    member.close();
  });
});

describe("押し間違えた発表者が自分の番に戻す", () => {
  // 1 人目（host）が「次の人へ」を押し、2 人目（guest）の予告に入った所から始める。
  async function handedOff() {
    const room = await setup();
    await enterSharing(room.owner, room.roomId);
    await makeTurnDue(room.roomId);
    const before = await currentSnapshot(room.roomId);
    room.owner.ws.send(
      JSON.stringify({
        type: "sharing:advance",
        outcome: "done",
        revision: before.sharing.revision,
      }),
    );
    await vi.waitFor(async () =>
      expect((await currentSnapshot(room.roomId)).sharing.currentIndex).toBe(1),
    );
    return { ...room, handed: (await currentSnapshot(room.roomId)).sharing };
  }
  const reclaim = (socket: RoomSocket, revision: string) =>
    socket.ws.send(JSON.stringify({ type: "sharing:reclaim", revision }));
  // 拒否されたことは、後から送った要求の返事が届いた時点で状態が変わっていないことで確かめる。
  async function expectUnchanged(
    socket: RoomSocket,
    roomId: string,
    revision: string,
  ) {
    socket.ws.send(
      JSON.stringify({
        type: "sharing:start",
        durationMs: 30000,
        revision: crypto.randomUUID(),
      }),
    );
    await nextOfType(socket, "sharing:updated");
    expect((await currentSnapshot(roomId)).sharing.revision).toBe(revision);
  }

  it("次の人の予告中に戻すと、自分の番の予告からやり直し、全員へ届く", async () => {
    const { owner, member, roomId, handed } = await handedOff();
    reclaim(owner, handed.revision);
    await vi.waitFor(async () =>
      expect(await currentSnapshot(roomId)).toMatchObject({
        timer: { status: "idle" },
        sharing: {
          status: "active",
          currentIndex: 0,
          results: [],
          startsAt: expect.any(Number),
        },
      }),
    );
    await makeTurnDue(roomId);
    expect(await currentSnapshot(roomId)).toMatchObject({
      timer: { status: "running", durationMs: 180000 },
      sharing: { currentIndex: 0, startsAt: null },
    });
    owner.close();
    member.close();
  });

  it("次の人が始まってすぐは戻せ、しばらくたつと戻せない", async () => {
    const { owner, member, roomId, handed } = await handedOff();
    await makeTurnDue(roomId);
    await runInRoomDO(roomId, (_, state) => {
      state.storage.sql.exec(
        "UPDATE timer_state SET ends_at = ends_at - 8000 WHERE id = 1",
      );
    });
    reclaim(owner, handed.revision);
    await expectUnchanged(owner, roomId, handed.revision);
    await runInRoomDO(roomId, (_, state) => {
      state.storage.sql.exec(
        "UPDATE timer_state SET ends_at = ends_at + 7000 WHERE id = 1",
      );
    });
    reclaim(owner, handed.revision);
    await vi.waitFor(async () =>
      expect((await currentSnapshot(roomId)).sharing).toMatchObject({
        currentIndex: 0,
        results: [],
      }),
    );
    owner.close();
    member.close();
  });

  it("次の人が時間切れの後に 1 分延長した直後は、前の発表者が戻せない", async () => {
    const { owner, member, roomId, handed } = await handedOff();
    await makeTurnDue(roomId);
    await runInRoomDO(roomId, (_, state) => {
      state.storage.sql.exec("UPDATE timer_state SET ends_at = 1 WHERE id = 1");
    });
    member.ws.send(JSON.stringify({ type: "timer:extend" }));
    await vi.waitFor(async () =>
      expect((await currentSnapshot(roomId)).timer).toMatchObject({
        status: "running",
        extensionUsed: true,
      }),
    );
    reclaim(owner, handed.revision);
    await expectUnchanged(owner, roomId, handed.revision);
    owner.close();
    member.close();
  });

  it("次の発表者は、前の人の番に戻せない", async () => {
    const { owner, member, roomId, handed } = await handedOff();
    reclaim(member, handed.revision);
    await expectUnchanged(member, roomId, handed.revision);
    owner.close();
    member.close();
  });

  it("古い版では戻せない", async () => {
    const { owner, member, roomId, handed } = await handedOff();
    reclaim(owner, crypto.randomUUID());
    await expectUnchanged(owner, roomId, handed.revision);
    owner.close();
    member.close();
  });
});

it("計時予約の保存に失敗したら発表者もタイマーも変更しない", async () => {
  const { owner, member, roomId } = await setup();
  const ready = await prepareLegacySharing(owner, roomId);
  await runInRoomDO(roomId, async (_, state) => {
    const storage = new Proxy(state.storage, {
      get(target, key) {
        if (key === "setAlarm")
          return () => Promise.reject(new Error("予約失敗"));
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    await expect(
      sharingHandlers["sharing:start"](
        {
          sql: state.storage.sql,
          storage,
          userId: host.sub,
          ws: new WebSocketPair()[1],
          broadcaster: new RoomBroadcaster(state),
          reply: vi.fn(),
          refreshSnapshots: vi.fn(),
        },
        { type: "sharing:start", revision: ready.revision, durationMs: 30000 },
      ),
    ).rejects.toThrow("予約失敗");
  });
  expect((await currentSnapshot(roomId)).sharing).toEqual(ready);
  owner.close();
  member.close();
});

it("更新前から共有ステップにいるルームも接続時に順番を復元できる", async () => {
  const { owner, member, roomId, stub } = await setup();
  await stub.setPhase({ kind: "step", phase: 1, step: 2 }, host.sub);
  const snapshot = await currentSnapshot(roomId);
  expect(snapshot.sharing).toMatchObject({
    status: "ready",
    order: [{ userId: host.sub }, { userId: guest.sub }],
  });
  expect(snapshot.timer).toEqual({ status: "idle" });
  owner.close();
  member.close();
});

it.each([
  [1, false],
  [2, false],
  [3, false],
  [1, true],
  [2, true],
  [3, true],
] as const)(
  "フェーズ%iの発表者だけが共有でき、交代・再接続でも同期する（receipt=%s）",
  async (phase, receipt) => {
    const { owner, member, roomId, stub } = await setup();
    await stub.setPhase({ kind: "step", phase, step: 1 }, host.sub);
    await startTimerForTest(roomId);
    owner.ws.send(
      JSON.stringify({ type: "note:create", content: "ホストだけの下書き" }),
    );
    const hostInserted = await nextOfType(owner, "note:inserted");
    const hostNoteId = (hostInserted.note as { id: string }).id;
    member.ws.send(
      JSON.stringify({ type: "note:create", content: "参加者の説明" }),
    );
    const inserted = await nextOfType(member, "note:inserted");
    const noteId = (inserted.note as { id: string }).id;
    const ready = await prepareLegacySharing(owner, roomId);
    const publish = async (socket: RoomSocket, id: string) => {
      // 発表者認可の検証時は、タイマー停止による拒否を先に発生させない。
      await startTimerForTest(roomId);
      const snapshot = await currentSnapshot(roomId);
      socket.ws.send(
        JSON.stringify({
          type: "note:publish",
          noteId: id,
          x: 30,
          y: 40,
          ...(receipt
            ? {
                operationId: crypto.randomUUID(),
                expectedPhaseRevision: snapshot.phaseRevision,
                expectedPositionRevision: 0,
                expectedVisibilityRevision: 0,
              }
            : {}),
        }),
      );
      return nextOfType(socket, receipt ? "note:share:result" : "error");
    };
    const rejected = receipt ? { status: "rejected" } : { code: "forbidden" };
    expect(await publish(member, noteId)).toMatchObject(rejected);
    owner.ws.send(
      JSON.stringify({
        type: "sharing:start",
        revision: ready.revision,
        durationMs: 30000,
      }),
    );
    await nextOfType(owner, "sharing:updated");
    expect(await publish(owner, hostNoteId)).toMatchObject(rejected);
    await makeTurnDue(roomId);
    await nextOfType(owner, "sharing:updated");
    expect(await publish(member, noteId)).toMatchObject(rejected);
    const running = await currentSnapshot(roomId);
    await expireTurn(roomId);
    owner.ws.send(
      JSON.stringify({
        type: "sharing:advance",
        revision: running.sharing.revision,
        outcome: "done",
      }),
    );
    await nextOfType(owner, "sharing:updated");
    await makeTurnDue(roomId);
    await nextOfType(owner, "sharing:updated");
    expect(await publish(owner, hostNoteId)).toMatchObject(rejected);
    const memberTurn = await currentSnapshot(roomId);
    expect(memberTurn.sharing).toMatchObject({
      currentIndex: 1,
      startsAt: null,
    });
    member.ws.send(
      JSON.stringify({
        type: "note:publish",
        noteId,
        x: 30,
        y: 40,
        ...(receipt
          ? {
              operationId: crypto.randomUUID(),
              expectedPhaseRevision: memberTurn.phaseRevision,
              expectedPositionRevision: 0,
              expectedVisibilityRevision: 0,
            }
          : {}),
      }),
    );
    expect(
      await nextOfType(member, receipt ? "note:share:result" : "note:inserted"),
    ).toMatchObject(
      receipt
        ? { status: "committed" }
        : { note: { id: noteId, visibility: "shared" } },
    );
    const reconnect = await connectRoomAs(guest, roomId);
    const snapshot = await reconnect.next();
    expect(snapshot).toMatchObject({
      sharing: { status: "active", currentIndex: 1, startsAt: null },
      notes: [expect.objectContaining({ id: noteId, visibility: "shared" })],
    });
    expect(JSON.stringify(snapshot)).not.toContain("ホストだけの下書き");
    expect((await currentSnapshot(roomId)).notes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          content: "ホストだけの下書き",
          visibility: "private",
        }),
      ]),
    );
    reconnect.close();
    owner.close();
    member.close();
  },
);

// 共有の2秒待機と反復操作を組み合わせても、前の周回を再開しない。
it.each([1, 2, 3] as const)(
  "フェーズ%iで追加執筆へ戻ると計時予約を解除し同じ順番で共有をやり直せる",
  async (phase) => {
    const { owner, member, roomId, stub } = await setup();
    await stub.setPhase({ kind: "step", phase, step: 1 }, host.sub);
    const ready = await prepareLegacySharing(owner, roomId);
    owner.ws.send(
      JSON.stringify({
        type: "sharing:start",
        revision: ready.revision,
        durationMs: 30000,
      }),
    );
    const pending = await nextOfType(owner, "sharing:updated");
    expect(pending.sharing.startsAt).not.toBeNull();
    expect(pending.timer).toEqual({ status: "idle" });
    owner.ws.send(
      JSON.stringify({
        type: "phase:restart-writing",
        ...(await currentPhaseExpectation(roomId)),
        expectedHostRevision: 0,
      }),
    );
    await owner.next();
    await nextOfType(owner, "phase:updated");
    await runInRoomDO(roomId, async (_, state) => {
      const row = state.storage.sql
        .exec(
          "SELECT retry_at, expires_at FROM shared_outcome_state WHERE id=1",
        )
        .one();
      const deadline = row.retry_at ?? row.expires_at;
      // 工程更新後の成果記録がexpires_atを数ms延長することがある。
      // 発表開始予約は解除され、alarmは成果記録の期限を指す。
      expect(await state.storage.getAlarm()).toBeLessThanOrEqual(
        Number(deadline),
      );
      expect(await state.storage.getAlarm()).not.toBe(
        Number(pending.sharing.startsAt),
      );
      expect(
        state.storage.sql.exec("SELECT status FROM timer_state").one().status,
      ).toBe("idle");
    });
    const writing = await currentSnapshot(roomId);
    expect(writing).toMatchObject({
      phase: { kind: "step", phase, step: 1 },
      timer: { status: "idle" },
      sharing: {
        status: "inactive",
        currentIndex: null,
        results: [],
        startsAt: null,
      },
    });
    // 既にキューに載った古いアラームも個人作業の計時を始めない。
    await runInRoomDO(roomId, (instance) => instance.alarm());
    expect(await stub.getTimerState()).toEqual({ status: "idle" });
    const again = await enterSharing(owner, roomId);
    expect(again).toMatchObject({
      status: "active",
      currentIndex: 0,
      results: [],
      startsAt: expect.any(Number),
      order: ready.order,
      // 共有ステップに入り直すと、発表時間は待機室で決めた時間（既定 1 人 3 分）に戻る。
      durationMs: 180000,
    });
    expect(again.revision).not.toBe(ready.revision);
    owner.ws.send(
      JSON.stringify({
        type: "sharing:start",
        revision: ready.revision,
        durationMs: 30000,
      }),
    );
    expect((await nextOfType(owner, "sharing:updated")).sharing).toEqual(again);
    owner.close();
    member.close();
  },
);

it.each([1, 2, 3] as const)(
  "フェーズ%iの共有への遷移は1人目の発表を自動で予約し、開始を全員へ同期する",
  async (phase) => {
    const { owner, member, roomId, stub } = await setup();
    await stub.setPhase({ kind: "step", phase, step: 1 }, host.sub);
    const request = {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    };
    member.ws.send(JSON.stringify(request));
    expect(await nextOfType(member, "phase:updated")).toMatchObject({
      phase: { kind: "step", phase, step: 2 },
    });
    const snapshot = await currentSnapshot(roomId);
    if (!snapshot.sharing) throw new Error("共有状態がない");
    const scheduled = snapshot.sharing;
    expect(scheduled).toMatchObject({
      status: "active",
      currentIndex: 0,
      results: [],
      durationMs: 180000,
      order: [{ userId: host.sub }, { userId: guest.sub }],
      startsAt: expect.any(Number),
    });
    expect(snapshot.timer).toEqual({ status: "idle" });
    // 予告中に届いた旧クライアントの開始要求は、予約を二重にしない。
    owner.ws.send(
      JSON.stringify({
        type: "sharing:start",
        revision: scheduled.revision,
        durationMs: 180000,
      }),
    );
    expect((await nextOfType(owner, "sharing:updated")).sharing).toEqual(
      scheduled,
    );
    await makeTurnDue(roomId);
    const started = await nextOfType(owner, "sharing:updated");
    expect(started.sharing).toMatchObject({
      status: "active",
      currentIndex: 0,
      startsAt: null,
      results: [],
    });
    expect(started.timer).toMatchObject({
      status: "running",
      durationMs: 180000,
    });
    expect((await nextOfType(member, "sharing:updated")).sharing).toEqual(
      started.sharing,
    );
    expect((await currentSnapshot(roomId)).timer).toEqual(started.timer);
    owner.close();
    member.close();
  },
);

it("共有への自動開始の予約に失敗したら遷移・共有状態・タイマーをまとめて戻し配信しない", async () => {
  const { owner, member, roomId } = await setup();
  const expectation = await currentPhaseExpectation(roomId);
  await runInRoomDO(roomId, async (_, state) => {
    const broadcaster = new RoomBroadcaster(state);
    const ctx = {
      sql: state.storage.sql,
      storage: state.storage,
      userId: host.sub,
      ws: owner.ws,
      broadcaster,
      reply: vi.fn(),
      refreshSnapshots: vi.fn(),
    };
    const request = { type: "phase:next" as const, ...expectation };
    const broadcast = vi.spyOn(broadcaster, "broadcastToAll");
    const storage = new Proxy(state.storage, {
      get(target, key) {
        if (key === "setAlarm")
          return () => Promise.reject(new Error("予約失敗"));
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    await expect(
      phaseHandlers["phase:next"]({ ...ctx, storage }, request),
    ).rejects.toThrow("予約失敗");
    expect(getPhase(state.storage.sql)).toEqual(expectation.expectedPhase);
    expect(
      state.storage.sql.exec("SELECT state_json FROM sharing_state").toArray(),
    ).toHaveLength(0);
    expect(
      state.storage.sql.exec("SELECT status FROM timer_state").one().status,
    ).toBe("idle");
    expect(
      state.storage.sql
        .exec("SELECT * FROM pending_phase_transition")
        .toArray(),
    ).toEqual([]);
    expect(broadcast).not.toHaveBeenCalled();
    expect(ctx.refreshSnapshots).not.toHaveBeenCalled();
  });
  owner.close();
  member.close();
});
