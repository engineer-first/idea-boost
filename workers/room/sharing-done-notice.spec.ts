import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import {
  ADVANCE_NOTICE_MS,
  type SharingState,
} from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  elapseAdvanceNoticeForTest,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  startTimerForTest,
} from "../test-helpers";
import { listMembers } from "./members";
import { getPhase } from "./phase-store";
import { getSharingState, saveSharingState } from "./sharing-state";
import { saveTimerState } from "./timer";

// 共有のステップで全員の発表が終わったら、誰も押さなくても次のステップへの予告を出す。

const A = {
  sub: "11111111-1111-4111-8111-111111111111",
  email: "a@test.example",
  name: "Ken Mori",
};
const B = {
  sub: "22222222-2222-4222-8222-222222222222",
  email: "b@test.example",
  name: "Hana Sato",
};

// このファイルは予告そのものを検証するので、受信列に予告を入れる。
const DELIVER = { notices: "deliver" } as const;

const SHARING_STEP = { kind: "step", phase: 1, step: 2 } as const;

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

async function connect(user: typeof A, roomId: string): Promise<RoomSocket> {
  const socket = await connectRoomAs(user, roomId, DELIVER);
  sockets.push(socket);
  await nextOfType(socket, "snapshot");
  return socket;
}

// 2 人のルームで、A → B の順の共有を、B の番の発表中まで進めておく。
async function setupLastTurn() {
  const { roomId, inviteCode } = await createRoomAs(A);
  await joinRoomAs(B, inviteCode);
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
  await stub.setPhase(SHARING_STEP, A.sub);
  await runInRoomDO(roomId, (_room, state) => {
    const members = listMembers(state.storage.sql);
    saveSharingState(state.storage.sql, {
      revision: crypto.randomUUID(),
      order: [A.sub, B.sub].map((id) => {
        const member = members.find((entry) => entry.userId === id);
        if (!member) throw new Error("発表順の参加者が在籍していません。");
        return member;
      }),
      status: "active",
      currentIndex: 1,
      results: ["done"],
      durationMs: 180000,
      startsAt: null,
    });
  });
  await startTimerForTest(roomId);
  const a = await connect(A, roomId);
  const b = await connect(B, roomId);
  const sharing = await currentSharing(roomId);
  return { roomId, a, b, sharing };
}

function currentSharing(roomId: string): Promise<SharingState> {
  return runInRoomDO(roomId, (_room, state) => {
    const sharing = getSharingState(state.storage.sql);
    if (!sharing) throw new Error("共有状態がない");
    return sharing;
  });
}

function phaseOf(roomId: string): Promise<RoomPhase> {
  return runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql));
}

function noticeRows(roomId: string): Promise<Record<string, unknown>[]> {
  return runInRoomDO(roomId, (_room, state) =>
    state.storage.sql.exec("SELECT * FROM advance_notice").toArray(),
  );
}

function advanceTurn(
  socket: RoomSocket,
  sharing: SharingState,
  outcome: "done" | "passed",
): void {
  socket.ws.send(
    JSON.stringify({
      type: "sharing:advance",
      revision: sharing.revision,
      outcome,
    }),
  );
}

describe("全員の発表が終わった時の予告", () => {
  it("最後の人が発表を終えると、全員へ 5 秒の予告を配り、止めなければ次のステップへ進む", async () => {
    const { roomId, a, b, sharing } = await setupLastTurn();
    advanceTurn(b, sharing, "done");
    for (const socket of [a, b]) {
      const message = await nextOfType(socket, "phase:notice");
      expect(message.notice).toMatchObject({
        trigger: "sharing",
        initiatorUserId: null,
      });
      expect(message.notice?.endsAt).toBe(
        message.serverNow + ADVANCE_NOTICE_MS,
      );
    }
    expect(await phaseOf(roomId)).toEqual(SHARING_STEP);

    await elapseAdvanceNoticeForTest(roomId);
    expect(await phaseOf(roomId)).toEqual({
      kind: "step",
      phase: 1,
      step: 3,
    });
  });

  it("「まって！」で止めると、同じステップでは出し直さず、手で進められる", async () => {
    const { roomId, a, b, sharing } = await setupLastTurn();
    advanceTurn(b, sharing, "done");
    const shown = await nextOfType(a, "phase:notice");
    a.ws.send(
      JSON.stringify({ type: "phase:hold", noticeId: shown.notice?.noticeId }),
    );
    expect(await nextOfType(b, "phase:notice")).toMatchObject({
      notice: { trigger: "sharing" },
    });
    expect(await nextOfType(b, "phase:notice")).toMatchObject({
      notice: null,
      reason: "held",
    });

    // 入り直し（接続の増減）で予告を合わせ直しても、止めた予告は出し直さない。
    await connect(B, roomId);
    expect(await noticeRows(roomId)).toEqual([]);

    a.ws.send(
      JSON.stringify({
        type: "phase:next",
        ...(await currentPhaseExpectation(roomId)),
      }),
    );
    expect((await nextOfType(b, "phase:notice")).notice).toMatchObject({
      trigger: "member",
      initiatorUserId: A.sub,
    });
  });

  it("最後の人の番をパスで飛ばしても、全員が終わった時に 1 回だけ出す", async () => {
    const { roomId, a, sharing } = await setupLastTurn();
    advanceTurn(a, sharing, "passed");
    const shown = await nextOfType(a, "phase:notice");
    expect(shown.notice).toMatchObject({ trigger: "sharing" });

    // 入り直しても同じ予告のまま（作り直して残り時間を延ばさない）。
    await connect(A, roomId);
    expect(await noticeRows(roomId)).toEqual([
      expect.objectContaining({ notice_id: shown.notice?.noticeId }),
    ]);
  });

  it("発表の番の人がルームから抜けて全員が終わった時も出す", async () => {
    const { a } = await setupLastTurn();
    a.ws.send(
      JSON.stringify({
        type: "member:remove",
        targetUserId: B.sub,
        operationId: crypto.randomUUID(),
      }),
    );
    expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
      trigger: "sharing",
    });
  });

  it("延長した最後の番の時間が切れ、次の操作で交代して一巡しても、その場で出す", async () => {
    const { roomId, a, b } = await setupLastTurn();
    // 延長を使った 1 分が切れたまま、alarm より先にほかの操作が届く。
    await runInRoomDO(roomId, (_room, state) => {
      saveTimerState(state.storage.sql, {
        status: "running",
        endsAt: Date.now() - 1,
        durationMs: 60000,
        extensionUsed: true,
      });
    });
    b.ws.send(JSON.stringify({ type: "cursor:update", x: 10, y: 10 }));
    // 交代の配信を受け取った時点で、同じ操作の中で予告も出ている（後の alarm を待たない）。
    const completed = await nextOfType(a, "sharing:updated");
    expect(completed.sharing.status).toBe("complete");
    expect(await noticeRows(roomId)).toEqual([
      expect.objectContaining({ cause: "sharing" }),
    ]);
  });

  it("1 人のルームでは、共有のステップに入っても出さない", async () => {
    const { roomId } = await createRoomAs(A);
    const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
    await stub.setPhase({ kind: "step", phase: 1, step: 1 }, A.sub);
    await startTimerForTest(roomId);
    const a = await connect(A, roomId);
    a.ws.send(
      JSON.stringify({
        type: "phase:next",
        ...(await currentPhaseExpectation(roomId)),
      }),
    );
    await nextOfType(a, "phase:notice");
    await elapseAdvanceNoticeForTest(roomId);
    expect(await phaseOf(roomId)).toEqual(SHARING_STEP);
    expect(await currentSharing(roomId)).toMatchObject({ status: "complete" });

    await connect(A, roomId);
    expect(await noticeRows(roomId)).toEqual([]);
  });
});
