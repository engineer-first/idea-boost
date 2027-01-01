// 展示のデモのルーム：作った人が「見本を入れる」「次へ」だけで最後まで進められ、ほかのルームは変わらない。
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { NOTE_HEIGHT, NOTE_WIDTH } from "../../contracts/board";
import {
  DEMO_NOTICE_MS,
  DEMO_SKIPPED_STEPS,
  DEMO_THEMES,
} from "../../contracts/demo-room";
import { DEMO_THEME_IDS } from "../../contracts/demo-theme-id";
import { stepKindOf } from "../../contracts/phase";
import type { ServerMessage } from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  elapseAdvanceNoticeForTest,
  endTimerForTest,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  sessionCookieFor,
  startTimerForTest,
} from "../test-helpers";
import { getDecision } from "./decisions";
import { isDemoRoom } from "./demo-room-store";
import { listSharedNotes } from "./notes";
import { getPhase, getPhaseRevision } from "./phase-store";
import { getSharingState } from "./sharing-state";

const creator = {
  sub: "41111111-1111-4111-8111-111111111111",
  name: "作った人",
  email: "creator@example.test",
};
const visitor = {
  sub: "42222222-2222-4222-8222-222222222222",
  name: "来た人",
  email: "visitor@example.test",
};

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

const send = (socket: RoomSocket, message: Record<string, unknown>) =>
  socket.ws.send(JSON.stringify(message));

const inspect = <T>(roomId: string, read: (sql: SqlStorage) => T) =>
  runInRoomDO(roomId, (_room, state) => read(state.storage.sql));

const allContents = (sql: SqlStorage) =>
  sql.exec<{ content: string }>("SELECT content FROM notes").toArray();

const positionOf = (roomId: string) =>
  inspect(roomId, (sql) => {
    const phase = getPhase(sql);
    return phase.kind === "step" ? `${phase.phase}-${phase.step}` : phase.kind;
  });

async function openRoom(demo = true) {
  const room = await createRoomAs(creator);
  await joinRoomAs(visitor, room.inviteCode);
  const a = await connectRoomAs(creator, room.roomId, { notices: "deliver" });
  sockets.push(a);
  await nextOfType(a, "snapshot");
  const b = await connectRoomAs(visitor, room.roomId, { notices: "deliver" });
  sockets.push(b);
  await nextOfType(b, "snapshot");
  if (demo) {
    send(a, { type: "demo:setup", theme: "lunch" });
    await nextOfType(a, "snapshot");
    await nextOfType(b, "snapshot");
  }
  return { ...room, a, b };
}

async function start(a: RoomSocket) {
  send(a, { type: "start_phase" });
  await nextOfType(a, "phase:updated");
}

async function fill(
  a: RoomSocket,
  roomId: string,
  done: () => Promise<boolean>,
) {
  const expectedPhaseRevision = await inspect(roomId, getPhaseRevision);
  send(a, { type: "demo:fill", expectedPhaseRevision });
  await expect.poll(done).toBe(true);
}

async function advance(a: RoomSocket, roomId: string) {
  const before = await positionOf(roomId);
  send(a, { type: "phase:next", ...(await currentPhaseExpectation(roomId)) });
  const { notice, serverNow } = (await nextOfType(
    a,
    "phase:notice",
  )) as Extract<ServerMessage, { type: "phase:notice" }>;
  if (!notice) throw new Error("予告がありません。");
  expect(notice.endsAt - serverNow).toBeLessThanOrEqual(DEMO_NOTICE_MS);
  await elapseAdvanceNoticeForTest(roomId);
  await expect.poll(() => positionOf(roomId)).not.toBe(before);
}

describe("見本の中身", () => {
  it("どのテーマも短く、人の呼び名を含まない", () => {
    for (const id of DEMO_THEME_IDS)
      for (const texts of Object.values(DEMO_THEMES[id].notes)) {
        expect(new Set(texts).size).toBe(texts.length);
        for (const text of texts) {
          expect(text.length).toBeLessThanOrEqual(40);
          expect(text).not.toMatch(/さん|くん|ちゃん/);
        }
      }
  });
});

describe("demo:setup", () => {
  it("作った人が開始待ちでデモにすると、通すステップがしぼられ、本人だけが進行役になる", async () => {
    const { roomId, inviteCode } = await createRoomAs(creator);
    await joinRoomAs(visitor, inviteCode);
    const a = await connectRoomAs(creator, roomId);
    const b = await connectRoomAs(visitor, roomId);
    sockets.push(a, b);
    expect(await nextOfType(a, "snapshot")).not.toHaveProperty("demo");
    await nextOfType(b, "snapshot");
    send(a, { type: "demo:setup", theme: "expo" });
    expect(await nextOfType(a, "snapshot")).toMatchObject({
      demo: { theme: "expo", isFacilitator: true },
      skippedSteps: DEMO_SKIPPED_STEPS,
    });
    expect(await nextOfType(b, "snapshot")).toMatchObject({
      demo: { theme: "expo", isFacilitator: false },
    });
  });

  it("作った人でない参加者と、始まった後は断る", async () => {
    const { roomId, a, b } = await openRoom(false);
    send(b, { type: "demo:setup", theme: "lunch" });
    expect(await nextOfType(b, "error")).toMatchObject({ code: "forbidden" });
    await start(a);
    send(a, { type: "demo:setup", theme: "lunch" });
    expect(await nextOfType(a, "error")).toMatchObject({ code: "forbidden" });
    expect(await inspect(roomId, isDemoRoom)).toBe(false);
  });
});

describe("demo:fill", () => {
  it("ふつうのルームでは断る", async () => {
    const normal = await openRoom(false);
    await start(normal.a);
    send(normal.a, {
      type: "demo:fill",
      expectedPhaseRevision: await inspect(normal.roomId, getPhaseRevision),
    });
    expect(await nextOfType(normal.a, "error")).toMatchObject({
      code: "forbidden",
    });
    expect(await inspect(normal.roomId, allContents)).toEqual([]);
  });

  it("作った人でない参加者は断る", async () => {
    const demo = await openRoom();
    await start(demo.a);
    send(demo.b, {
      type: "demo:fill",
      expectedPhaseRevision: await inspect(demo.roomId, getPhaseRevision),
    });
    expect(await nextOfType(demo.b, "error")).toMatchObject({
      code: "forbidden",
    });
    expect(await inspect(demo.roomId, allContents)).toEqual([]);
  });

  it("前のステップの押し直しは入れない", async () => {
    const { roomId, a } = await openRoom();
    await start(a);
    const revision = await inspect(roomId, getPhaseRevision);
    send(a, { type: "demo:fill", expectedPhaseRevision: revision + 1 });
    await fill(
      a,
      roomId,
      async () => (await inspect(roomId, allContents)).length > 0,
    );
    expect(await inspect(roomId, allContents)).toHaveLength(
      DEMO_THEMES.lunch.notes[1].length,
    );
  });

  it("入れる・次へを繰り返すと、困りごとから決めたアイデアまで通り、来た人の付箋と票も混ざる", async () => {
    const { roomId, a, b } = await openRoom();
    await start(a);
    const seen: string[] = [];
    for (let guard = 0; guard < 12; guard++) {
      const phase = await inspect(roomId, getPhase);
      if (phase.kind !== "step") break;
      seen.push(`${phase.phase}-${phase.step}`);
      const kind = stepKindOf(phase);
      const samples = DEMO_THEMES.lunch.notes[phase.phase];
      // 画面はステップの初めにタイマーを始める。
      await startTimerForTest(roomId);
      if (kind === "write") {
        send(b, {
          type: "note:create",
          content: `来た人の付箋${phase.phase}`,
        });
        await fill(a, roomId, () =>
          inspect(
            roomId,
            (sql) =>
              sql
                .exec("SELECT 1 FROM notes WHERE phase = ?1", phase.phase)
                .toArray().length > samples.length,
          ),
        );
      } else if (kind === "share") {
        // 全員の付箋が、発表の番なしで出ている。
        const shared = await inspect(roomId, (sql) =>
          listSharedNotes(sql, phase.phase).map(({ content }) => content),
        );
        expect(shared).toEqual(
          expect.arrayContaining([...samples, `来た人の付箋${phase.phase}`]),
        );
        if (phase.phase === 3) {
          // 2 軸マップでは、見本を重ねずに散らして置く。
          const places = await inspect(roomId, (sql) =>
            listSharedNotes(sql, 3)
              .filter(({ content }) => samples.includes(content))
              .map(({ x, y }) => `${x},${y}`),
          );
          expect(new Set(places).size).toBe(samples.length);
        }
        expect((await inspect(roomId, getSharingState))?.status).toBe(
          "complete",
        );
      } else if (kind === "vote") {
        const votes = () =>
          inspect(
            roomId,
            (sql) =>
              sql
                .exec<{ count: number }>(
                  "SELECT COUNT(*) AS count FROM note_vote_stickers v JOIN notes n ON n.id = v.note_id WHERE n.phase = ?1",
                  phase.phase,
                )
                .one().count,
          );
        await fill(a, roomId, async () => (await votes()) === 16);
        expect(await nextOfType(a, "member_vote_status")).toMatchObject({
          userId: creator.sub,
          isComplete: true,
        });
      } else if (kind === "decide") {
        await fill(a, roomId, () =>
          inspect(roomId, (sql) => getDecision(sql, phase.phase) !== null),
        );
        if (phase.phase === 3) break;
      }
      await advance(a, roomId);
    }
    expect(seen.at(0)).toBe("1-1");
    expect(seen.at(-1)).toBe("3-5");
    expect(seen).toHaveLength(10);
    expect(
      await inspect(
        roomId,
        (sql) =>
          sql
            .exec<{ content: string }>(
              "SELECT content FROM notes WHERE id = ?1",
              getDecision(sql, 3)?.noteId ?? "",
            )
            .one().content,
      ),
    ).toBe(DEMO_THEMES.lunch.notes[3][0]);
  });

  it("1 人だけのときは、スマホでも読めるよう共有した付箋を重ねずに 2 列で並べる", async () => {
    const { roomId } = await createRoomAs(creator);
    const a = await connectRoomAs(creator, roomId, { notices: "deliver" });
    sockets.push(a);
    await nextOfType(a, "snapshot");
    send(a, { type: "demo:setup", theme: "lunch" });
    await nextOfType(a, "snapshot");
    await start(a);
    send(a, { type: "note:create", content: "自分で書いた付箋" });
    const samples = DEMO_THEMES.lunch.notes[1];
    await fill(a, roomId, () =>
      inspect(roomId, (sql) => allContents(sql).length === samples.length + 1),
    );
    await advance(a, roomId);
    const notes = await inspect(roomId, (sql) => listSharedNotes(sql, 1));
    expect(notes).toHaveLength(samples.length + 1);
    const columns = [...new Set(notes.map(({ x }) => x))].sort((l, r) => l - r);
    expect(columns).toHaveLength(2);
    expect((columns[1] ?? 0) - (columns[0] ?? 0)).toBeGreaterThan(NOTE_WIDTH);
    expect(new Set(notes.map(({ x, y }) => `${x},${y}`)).size).toBe(
      notes.length,
    );
    const rows = [...new Set(notes.map(({ y }) => y))].sort((l, r) => l - r);
    expect(rows).toHaveLength(3);
    for (const [index, y] of rows.slice(1).entries())
      expect(y - (rows[index] ?? 0)).toBeGreaterThanOrEqual(NOTE_HEIGHT);
  });

  it("来た人がいるときは、共有した付箋を 2 列に並べ直さない", async () => {
    const { roomId, a } = await openRoom();
    await start(a);
    const samples = DEMO_THEMES.lunch.notes[1];
    await fill(a, roomId, () =>
      inspect(roomId, (sql) => allContents(sql).length === samples.length),
    );
    await advance(a, roomId);
    const notes = await inspect(roomId, (sql) => listSharedNotes(sql, 1));
    expect(notes).toHaveLength(samples.length);
    expect(new Set(notes.map(({ x }) => x)).size).toBeGreaterThan(2);
  });

  it("説明している間に時間が切れても、次のステップへ進めない", async () => {
    const { roomId, a } = await openRoom();
    await start(a);
    await endTimerForTest(roomId);
    expect(
      await inspect(
        roomId,
        (sql) => sql.exec("SELECT 1 FROM advance_notice").toArray().length,
      ),
    ).toBe(0);
    expect(await positionOf(roomId)).toBe("1-1");
  });

  it.each([1, 2, 3] as const)(
    "見本が入る前に次へ進んでも、フェーズ %d の書くステップの見本が共有に出て、先へ進める",
    async (target) => {
      const { roomId } = await createRoomAs(creator);
      const a = await connectRoomAs(creator, roomId, { notices: "deliver" });
      sockets.push(a);
      await nextOfType(a, "snapshot");
      send(a, { type: "demo:setup", theme: "lunch" });
      await nextOfType(a, "snapshot");
      await start(a);
      while ((await positionOf(roomId)) !== `${target}-1`) {
        const phase = await inspect(roomId, getPhase);
        if (phase.kind !== "step") throw new Error("ステップではありません。");
        if (stepKindOf(phase) === "decide")
          await fill(a, roomId, () =>
            inspect(roomId, (sql) => getDecision(sql, phase.phase) !== null),
          );
        else if (stepKindOf(phase) === "write")
          await fill(
            a,
            roomId,
            async () =>
              (
                await inspect(roomId, (sql) =>
                  sql
                    .exec("SELECT 1 FROM notes WHERE phase = ?1", phase.phase)
                    .toArray(),
                )
              ).length > 0,
          );
        await advance(a, roomId);
      }

      // 見本を入れずに、盤面側の「次のステップへ」を押す。
      await advance(a, roomId);
      expect(await positionOf(roomId)).toBe(`${target}-2`);
      const shared = await inspect(roomId, (sql) =>
        listSharedNotes(sql, target).map(({ content }) => content),
      );
      expect(shared.sort()).toEqual(
        [...DEMO_THEMES.lunch.notes[target]].sort(),
      );
      await advance(a, roomId);
      expect(await positionOf(roomId)).not.toBe(`${target}-2`);
    },
  );

  it("書いた人が抜けていて付箋が共有に出ないときは、見本を入れて先へ進める", async () => {
    const { roomId, a, b } = await openRoom();
    await start(a);
    send(b, { type: "note:create", content: "抜けた人の付箋" });
    await expect
      .poll(async () => (await inspect(roomId, allContents)).length)
      .toBe(1);
    const left = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/leave`,
      { method: "POST", headers: { Cookie: await sessionCookieFor(visitor) } },
    );
    expect(left.status).toBe(204);
    await advance(a, roomId);
    const shared = await inspect(roomId, (sql) =>
      listSharedNotes(sql, 1).map(({ content }) => content),
    );
    expect(shared.sort()).toEqual([...DEMO_THEMES.lunch.notes[1]].sort());
    await advance(a, roomId);
    expect(await positionOf(roomId)).not.toBe("1-2");
  });

  it("自分で書いた付箋があるときは、見本を入れずに進んでも足さない", async () => {
    const { roomId, a, b } = await openRoom();
    await start(a);
    send(b, { type: "note:create", content: "来た人の付箋" });
    await expect
      .poll(async () => (await inspect(roomId, allContents)).length)
      .toBe(1);
    await advance(a, roomId);
    expect(await inspect(roomId, allContents)).toEqual([
      { content: "来た人の付箋" },
    ]);
  });

  it("ふつうのルームでは、空のまま進んでも見本を入れない", async () => {
    const { roomId, a } = await openRoom(false);
    await start(a);
    send(a, { type: "phase:next", ...(await currentPhaseExpectation(roomId)) });
    await nextOfType(a, "phase:notice");
    await elapseAdvanceNoticeForTest(roomId);
    await expect.poll(() => positionOf(roomId)).toBe("1-2");
    expect(await inspect(roomId, allContents)).toEqual([]);
  });
});
