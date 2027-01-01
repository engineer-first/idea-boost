import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ClientMessage,
  SHARING_GUIDE_WAIT_MAX_MS,
} from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
} from "../test-helpers";
import { getSharingState } from "./sharing-state";
import { getTimerState } from "./timer";

// 抽選を固定し、作成者を1人目の発表者にする。
beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.999);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const host = {
  sub: "11111111-1111-4111-8111-111111111111",
  name: "作成者",
  email: "host@example.test",
};
const guest = {
  sub: "22222222-2222-4222-8222-222222222222",
  name: "参加者",
  email: "guest@example.test",
};

function send(socket: RoomSocket, message: ClientMessage) {
  socket.ws.send(JSON.stringify(message));
}

async function enterSharing() {
  const { roomId, inviteCode } = await createRoomAs(host);
  await joinRoomAs(guest, inviteCode);
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
  await stub.setPhase({ kind: "step", phase: 1, step: 1 }, host.sub);
  const owner = await connectRoomAs(host, roomId);
  await owner.next();
  const member = await connectRoomAs(guest, roomId);
  await member.next();
  send(owner, {
    type: "phase:next",
    ...(await currentPhaseExpectation(roomId)),
  });
  await nextOfType(owner, "phase:updated");
  await nextOfType(member, "phase:updated");
  const { revision } = await sharingOf(roomId);
  return { roomId, owner, member, revision };
}

function sharingOf(roomId: string) {
  return runInRoomDO(roomId, (_, state) => {
    const sharing = getSharingState(state.storage.sql);
    if (!sharing) throw new Error("共有状態がありません");
    return { ...sharing, timer: getTimerState(state.storage.sql) };
  });
}

// 予約した時刻が来たことにして、アラームを動かす。
async function reachStart(roomId: string) {
  await runInRoomDO(roomId, async (room, state) => {
    state.storage.sql.exec(
      "UPDATE sharing_state SET state_json = json_set(state_json, '$.startsAt', ?1) WHERE id = 1",
      Date.now() - 1,
    );
    await room.alarm();
  });
}

const reading = (revision: string): ClientMessage => ({
  type: "sharing:guide",
  revision,
  reading: true,
});
const finished = (revision: string): ClientMessage => ({
  type: "sharing:guide",
  revision,
  reading: false,
});

describe("1人目の発表は、案内を読み終えてから計時する", () => {
  it("案内を読んでいる人がいる間は計時を始めず、最後の人が閉じたら2秒の予告を経て始める", async () => {
    const { roomId, owner, member, revision } = await enterSharing();
    send(owner, reading(revision));
    await nextOfType(owner, "sharing:updated");
    send(member, reading(revision));
    send(owner, finished(revision));
    // まだ参加者が読んでいるので待つ。
    await vi.waitFor(async () => {
      const waiting = await sharingOf(roomId);
      expect(waiting).toMatchObject({
        guide: "reading",
        timer: { status: "idle" },
      });
      expect(waiting.startsAt).toBeGreaterThan(Date.now() + 5_000);
    });

    send(member, finished(revision));
    await vi.waitFor(async () => {
      const released = await sharingOf(roomId);
      expect(released.guide).toBeUndefined();
      expect(released.startsAt).toBeLessThanOrEqual(Date.now() + 2_000);
    });
    await reachStart(roomId);
    expect(await sharingOf(roomId)).toMatchObject({
      startsAt: null,
      currentIndex: 0,
      timer: { status: "running", durationMs: 180_000 },
    });
    owner.close();
    member.close();
  });

  it("読み終えない人がいても、上限まで待ったら予告を出して始め、もう待たせられない", async () => {
    const { roomId, owner, member, revision } = await enterSharing();
    send(member, reading(revision));
    const held = await nextOfType(owner, "sharing:updated");
    expect(held.sharing.startsAt).toBeLessThanOrEqual(
      Date.now() + SHARING_GUIDE_WAIT_MAX_MS,
    );
    await reachStart(roomId);
    const notice = await sharingOf(roomId);
    expect(notice).toMatchObject({ guide: "done", timer: { status: "idle" } });
    expect(notice.startsAt).toBeLessThanOrEqual(Date.now() + 2_000);

    send(member, reading(revision));
    await reachStart(roomId);
    expect(await sharingOf(roomId)).toMatchObject({
      startsAt: null,
      timer: { status: "running" },
    });
    owner.close();
    member.close();
  });

  it("読んでいる人の接続が切れたら、上限を待たずに始める", async () => {
    const { roomId, owner, member, revision } = await enterSharing();
    send(member, reading(revision));
    await nextOfType(owner, "sharing:updated");
    member.close();
    await vi.waitFor(async () => {
      expect((await sharingOf(roomId)).guide).toBeUndefined();
    });
    owner.close();
  });

  it("読んでいる人がルームを抜けたら、上限を待たずに始める", async () => {
    const { roomId, owner, member, revision } = await enterSharing();
    send(member, reading(revision));
    await nextOfType(owner, "sharing:updated");
    await env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId)).leave(guest.sub);
    await vi.waitFor(async () => {
      expect((await sharingOf(roomId)).guide).toBeUndefined();
    });
    owner.close();
  });

  it("先に閉じた人がいても、後から届いた読んでいる人を待つ。上限は延ばさない", async () => {
    const { roomId, owner, member, revision } = await enterSharing();
    send(owner, reading(revision));
    const first = await nextOfType(member, "sharing:updated");
    send(owner, finished(revision));
    await nextOfType(member, "sharing:updated");
    send(member, reading(revision));
    await vi.waitFor(async () => {
      const waiting = await sharingOf(roomId);
      expect(waiting.guide).toBe("reading");
      expect(waiting.startsAt).toBe(first.sharing.startsAt);
    });
    owner.close();
    member.close();
  });

  it("待つ間に1人目が抜けて番が移っても、最初に決めた上限より長くは待たない", async () => {
    const { roomId, owner, member, revision } = await enterSharing();
    const [first] = (await sharingOf(roomId)).order;
    const [leaver, stayer] =
      first?.userId === host.sub ? [host, member] : [guest, owner];
    send(stayer, reading(revision));
    const held = await nextOfType(stayer, "sharing:updated");
    await env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId)).leave(leaver.sub);
    const next = await sharingOf(roomId);
    expect(next.revision).not.toBe(revision);
    send(stayer, reading(next.revision));
    await vi.waitFor(async () => {
      expect(await sharingOf(roomId)).toMatchObject({
        guide: "reading",
        startsAt: held.sharing.startsAt,
      });
    });
    owner.close();
    member.close();
  });

  it("一度始まったら、番が移っても戻っても、案内で待たせられない", async () => {
    const { roomId, owner, member, revision } = await enterSharing();
    await reachStart(roomId);
    send(owner, { type: "sharing:advance", revision, outcome: "passed" });
    await vi.waitFor(async () => {
      expect((await sharingOf(roomId)).currentIndex).toBe(1);
    });
    const second = await sharingOf(roomId);
    send(member, reading(second.revision));
    // 断られる操作の返事が来たら、その前の「読んでいる」も届き終えている。
    send(member, { type: "sharing:reclaim", revision: second.revision });
    await nextOfType(member, "error");
    await reachStart(roomId);
    expect(await sharingOf(roomId)).toMatchObject({
      startsAt: null,
      timer: { status: "running" },
    });
    owner.close();
    member.close();
  });

  it("2人目以降の番・始まった番・古い番は、案内で止められない", async () => {
    const { roomId, owner, member, revision } = await enterSharing();
    send(member, reading(crypto.randomUUID()));
    await reachStart(roomId);
    send(member, reading(revision));
    send(owner, { type: "sharing:advance", revision, outcome: "done" });
    await vi.waitFor(async () => {
      expect((await sharingOf(roomId)).currentIndex).toBe(1);
    });
    const second = await sharingOf(roomId);
    send(member, reading(second.revision));
    await reachStart(roomId);
    expect(await sharingOf(roomId)).toMatchObject({
      startsAt: null,
      timer: { status: "running" },
    });
    owner.close();
    member.close();
  });
});
