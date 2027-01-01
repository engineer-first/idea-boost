// 予告の帯の猶予は、どの移動でも同じ長さ（ADVANCE_NOTICE_MS = 5 秒）。
// 流れを最初から最後まで歩き、隣り合うステップの移動を全部通して、きっかけ（押した・
// 投票がそろった・時間切れ）ごとの予告の長さを確かめる。並びを変えても同じ。
import { afterEach, describe, expect, it } from "vitest";
import { type RoomPhase, stepKindOf } from "../../contracts/phase";
import {
  ADVANCE_NOTICE_MS,
  type ServerMessage,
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
import { setDecision } from "./decisions";
import { getPhase } from "./phase-store";
import { getSharingState, saveSharingState } from "./sharing-state";
import { saveTimerState } from "./timer";

const host = {
  sub: "31111111-1111-4111-8111-111111111111",
  name: "ホスト",
  email: "host@example.test",
};
const member = {
  sub: "32222222-2222-4222-8222-222222222222",
  name: "参加者",
  email: "member@example.test",
};

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

type Notice = NonNullable<
  Extract<ServerMessage, { type: "phase:notice" }>["notice"]
>;
type Seen = { from: string; to: string; trigger: Notice["trigger"] };
type FlowStepRow = { id: string; phase: 1 | 2 | 3; kind: string };

const PHASES = [1, 2, 3] as const;

function keyOf(phase: RoomPhase): string {
  if (phase.kind !== "step") return phase.kind;
  return phase.stepId ?? `${phase.phase}-${phase.step}`;
}

function send(socket: RoomSocket, message: Record<string, unknown>): void {
  socket.ws.send(JSON.stringify(message));
}

// 2 人が入ったルームを、開始待ちで流れを整えてから始める。各フェーズに候補の付箋を 1 枚置く。
async function startRoom(
  arrange: (sql: SqlStorage) => void = () => {},
): Promise<{
  roomId: string;
  a: RoomSocket;
  b: RoomSocket;
  noteIds: Record<number, string>;
}> {
  const room = await createRoomAs(host);
  await joinRoomAs(member, room.inviteCode);
  const noteIds: Record<number, string> = {};
  await runInRoomDO(room.roomId, (_room, state) => {
    const sql = state.storage.sql;
    arrange(sql);
    for (const phase of PHASES) {
      noteIds[phase] = crypto.randomUUID();
      sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'候補','shared','yellow',0,0,?,'now','now')",
        noteIds[phase],
        host.sub,
        phase,
      );
    }
  });
  const a = await connectRoomAs(host, room.roomId, { notices: "deliver" });
  sockets.push(a);
  await a.next();
  const b = await connectRoomAs(member, room.roomId, { notices: "deliver" });
  sockets.push(b);
  await b.next();
  send(a, { type: "start_phase" });
  await nextOfType(b, "phase:updated");
  return { roomId: room.roomId, a, b, noteIds };
}

const phaseOf = (roomId: string) =>
  runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql));

// 予告を 1 つ受け取り、長さが ADVANCE_NOTICE_MS（5 秒）であることを確かめる。
async function expectNotice(
  observer: RoomSocket,
  trigger: Notice["trigger"],
  from: string,
): Promise<Notice> {
  const started = await nextOfType(observer, "phase:notice");
  const notice = started.notice;
  if (!notice) throw new Error(`${from} で予告が取り消されました。`);
  expect({ from, trigger: notice.trigger }).toEqual({ from, trigger });
  expect({
    from,
    trigger,
    lengthMs: notice.endsAt - started.serverNow,
  }).toEqual({ from, trigger, lengthMs: 5_000 });
  // 古い画面へ配る欄も、同じ長さだけを入れる。
  expect(notice.durationMs).toBe(ADVANCE_NOTICE_MS);
  return notice;
}

async function hold(observer: RoomSocket, notice: Notice): Promise<void> {
  send(observer, { type: "phase:hold", noticeId: notice.noticeId });
  expect((await nextOfType(observer, "phase:notice")).notice).toBeNull();
}

async function sendNext(socket: RoomSocket, roomId: string): Promise<void> {
  send(socket, {
    type: "phase:next",
    ...(await currentPhaseExpectation(roomId)),
  });
}

// 流れを最後のステップまで歩き、出た予告を全部返す。1 つのステップで、出せるきっかけを全部出す。
async function walk(
  roomId: string,
  a: RoomSocket,
  b: RoomSocket,
  noteIds: Record<number, string>,
  moves: number,
): Promise<Seen[]> {
  const seen: Seen[] = [];
  for (let move = 0; move < moves; move++) {
    const current = await phaseOf(roomId);
    const from = keyOf(current);
    const kind = stepKindOf(current);
    const here: Notice["trigger"][] = [];
    await startTimerForTest(roomId);

    if (current.kind === "step" && kind === "share")
      await runInRoomDO(roomId, (_room, state) => {
        const sharing = getSharingState(state.storage.sql);
        if (sharing && sharing.status !== "complete")
          saveSharingState(state.storage.sql, {
            ...sharing,
            status: "complete",
            currentIndex: null,
            startsAt: null,
            results: sharing.order.map(() => "done"),
          });
      });
    if (current.kind === "step" && kind === "decide")
      await runInRoomDO(roomId, (_room, state) =>
        setDecision(
          state.storage.sql,
          current.phase,
          noteIds[current.phase],
          host.sub,
          "候補",
        ),
      );
    if (current.kind === "step" && kind === "vote") {
      // 最後の 1 票で全員の投票がそろうと、押した人のいない予告が出る。
      const noteId = noteIds[current.phase];
      await runInRoomDO(roomId, (_room, state) => {
        for (const userId of [host.sub, member.sub]) {
          const objective = userId === member.sub ? 2 : 3;
          for (const voteKind of [
            "subjective",
            ...Array.from({ length: objective }, () => "objective"),
          ])
            state.storage.sql.exec(
              "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,?,0.2,0.3,'now')",
              crypto.randomUUID(),
              noteId,
              userId,
              voteKind,
            );
        }
      });
      send(b, { type: "note:vote", noteId, kind: "objective" });
      await hold(b, await expectNotice(b, "votes", from));
      here.push("votes");
    }

    // 誰かが「次のステップへ」を押した予告。「まって！」で止まり、工程はそのまま。
    await sendNext(a, roomId);
    await hold(b, await expectNotice(b, "member", from));
    here.push("member");
    expect(keyOf(await phaseOf(roomId))).toBe(from);

    // 時間切れの予告（共有とフリーボードには無い）。止めなければ次へ進む。
    if (current.kind === "step" && kind !== "share") {
      await runInRoomDO(roomId, async (room, state) => {
        saveTimerState(state.storage.sql, {
          status: "running",
          endsAt: Date.now() - 1,
          durationMs: 60_000,
        });
        await room.alarm();
      });
      await expectNotice(b, "timer", from);
      here.push("timer");
    } else {
      await sendNext(a, roomId);
      await expectNotice(b, "member", from);
    }
    await elapseAdvanceNoticeForTest(roomId);
    const to = keyOf((await nextOfType(b, "phase:updated")).phase);
    for (const trigger of here) seen.push({ from, to, trigger });
  }
  return seen;
}

const movesOf = (seen: Seen[]) => [
  ...new Set(seen.map(({ from, to }) => `${from}→${to}`)),
];
const triggersAt = (seen: Seen[], from: string) =>
  seen.filter((item) => item.from === from).map(({ trigger }) => trigger);

describe("予告の長さは、どの移動でも 5 秒", () => {
  it("長さを決める定数は 1 つで、5 秒", () => {
    expect(ADVANCE_NOTICE_MS).toBe(5_000);
  });

  it("既定の流れの全 13 の移動（フェーズ内・フェーズまたぎ）で、押した・投票がそろった・時間切れの予告がどれも 5 秒", async () => {
    const { roomId, a, b, noteIds } = await startRoom();
    const seen = await walk(roomId, a, b, noteIds, 13);
    expect(movesOf(seen)).toEqual([
      "1-1→1-2",
      "1-2→1-3",
      "1-3→1-4",
      "1-4→1-5",
      "1-5→2-1",
      "2-1→2-2",
      "2-2→2-3",
      "2-3→2-4",
      "2-4→3-1",
      "3-1→3-2",
      "3-2→3-3",
      "3-3→3-4",
      "3-4→3-5",
    ]);
    // 書く・決定は時間切れでも、投票は票がそろっても予告が出る。共有は押した時だけ。
    expect(triggersAt(seen, "1-5")).toEqual(["member", "timer"]);
    expect(triggersAt(seen, "2-1")).toEqual(["member", "timer"]);
    expect(triggersAt(seen, "2-2")).toEqual(["member"]);
    expect(triggersAt(seen, "1-4")).toEqual(["votes", "member", "timer"]);
  }, 60_000);

  it("ステップを外した流れ（グループ化・投票・2軸評価なし）でも、全部の移動で 5 秒", async () => {
    const { roomId, a, b, noteIds } = await startRoom((sql) => {
      for (const key of ["1-3", "1-4", "2-3", "3-3", "3-4"])
        sql.exec("INSERT INTO skipped_steps(step_key) VALUES(?)", key);
    });
    const seen = await walk(roomId, a, b, noteIds, 8);
    expect(movesOf(seen)).toEqual([
      "1-1→1-2",
      "1-2→1-5",
      "1-5→2-1",
      "2-1→2-2",
      "2-2→2-4",
      "2-4→3-1",
      "3-1→3-2",
      "3-2→3-5",
    ]);
  }, 60_000);

  it("並べ替えた流れ（ADR 0045）でも、全部の移動で 5 秒", async () => {
    const steps: FlowStepRow[] = [
      { id: "1-1", phase: 1, kind: "write" },
      { id: "1-2", phase: 1, kind: "share" },
      { id: "1-4", phase: 1, kind: "vote" },
      { id: "1-3", phase: 1, kind: "group" },
      { id: "1-5", phase: 1, kind: "decide" },
      { id: "2-1", phase: 2, kind: "write" },
      { id: "2-4", phase: 2, kind: "decide" },
      { id: "3-1", phase: 3, kind: "write" },
      { id: "3-4", phase: 3, kind: "vote" },
      { id: "3-2", phase: 3, kind: "share" },
      { id: "3-5", phase: 3, kind: "decide" },
    ];
    const { roomId, a, b, noteIds } = await startRoom((sql) => {
      for (const [position, step] of steps.entries())
        sql.exec(
          "INSERT INTO flow_steps(position, step_id, phase, kind) VALUES(?, ?, ?, ?)",
          position,
          step.id,
          step.phase,
          step.kind,
        );
    });
    const seen = await walk(roomId, a, b, noteIds, steps.length - 1);
    expect(movesOf(seen)).toEqual(
      steps.slice(1).map((step, index) => `${steps[index].id}→${step.id}`),
    );
    expect(triggersAt(seen, "1-4")).toEqual(["votes", "member", "timer"]);
  }, 60_000);

  it("フリーボードから決定へ進む予告も 5 秒", async () => {
    const { roomId, a, b, noteIds } = await startRoom((sql) => {
      sql.exec("INSERT INTO board_mode(id, mode) VALUES(1, 'free')");
    });
    const seen = await walk(roomId, a, b, noteIds, 1);
    expect(movesOf(seen)).toEqual(["free→3-5"]);
  }, 60_000);
});
