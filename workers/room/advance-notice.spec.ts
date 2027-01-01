import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import { ADVANCE_NOTICE_MS } from "../../contracts/room-protocol";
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
import { RoomBroadcaster } from "./broadcast";
import { phaseHandlers } from "./phase";
import { getPhase, getPhaseRevision } from "./phase-store";
import { getTimerState, saveTimerState } from "./timer";

const host = {
  sub: "11111111-1111-4111-8111-111111111111",
  name: "ホスト",
  email: "host@example.test",
};
const member = {
  sub: "22222222-2222-4222-8222-222222222222",
  name: "参加者",
  email: "member@example.test",
};

// このファイルは予告そのものを検証するので、受信列に予告を入れる。
const DELIVER = { notices: "deliver" } as const;

const step = (phase: 1 | 2 | 3, s: number): RoomPhase =>
  ({ kind: "step", phase, step: s }) as RoomPhase;

async function setup(phase: RoomPhase = step(1, 1)): Promise<string> {
  const room = await createRoomAs(host);
  await joinRoomAs(member, room.inviteCode);
  await env.ROOM_DO.get(env.ROOM_DO.idFromName(room.roomId)).setPhase(
    phase,
    host.sub,
  );
  await startTimerForTest(room.roomId);
  return room.roomId;
}

async function connectBoth(roomId: string): Promise<[RoomSocket, RoomSocket]> {
  const a = await connectRoomAs(host, roomId, DELIVER);
  await a.next();
  const b = await connectRoomAs(member, roomId, DELIVER);
  await b.next();
  return [a, b];
}

function phaseOf(roomId: string): Promise<RoomPhase> {
  return runInRoomDO(roomId, (_room, state) => getPhase(state.storage.sql));
}

function noticeRows(roomId: string): Promise<Record<string, unknown>[]> {
  return runInRoomDO(roomId, (_room, state) =>
    state.storage.sql.exec("SELECT * FROM advance_notice").toArray(),
  );
}

async function sendNext(socket: RoomSocket, roomId: string): Promise<void> {
  socket.ws.send(
    JSON.stringify({
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    }),
  );
}

// 投票対象の付箋を1枚置き、指定した人の票を上限の手前まで（remaining 票を残して）入れる。
async function arrangeVotes(
  roomId: string,
  remainingByUser: Record<string, number>,
): Promise<string> {
  const noteId = crypto.randomUUID();
  await runInRoomDO(roomId, (_room, state) => {
    const sql = state.storage.sql;
    sql.exec(
      "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'投票対象','shared','yellow',0,0,1,'now','now')",
      noteId,
      host.sub,
    );
    for (const [userId, remaining] of Object.entries(remainingByUser)) {
      sql.exec(
        "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,'subjective',0.2,0.3,'now')",
        crypto.randomUUID(),
        noteId,
        userId,
      );
      for (let i = 0; i < 3 - remaining; i++)
        sql.exec(
          "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,'objective',0.2,0.3,'now')",
          crypto.randomUUID(),
          noteId,
          userId,
        );
    }
  });
  return noteId;
}

describe("次のステップへ進む前の予告", () => {
  it("接続中が2人のとき phase:next は工程を進めず、押した人と5秒の終了時刻を持つ予告を全員へ配る", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      for (const socket of [a, b]) {
        const message = await nextOfType(socket, "phase:notice");
        expect(message.notice).toMatchObject({
          trigger: "member",
          initiatorUserId: host.sub,
          durationMs: ADVANCE_NOTICE_MS,
        });
        expect(message.notice?.endsAt).toBe(
          message.serverNow + ADVANCE_NOTICE_MS,
        );
      }
      expect(await phaseOf(roomId)).toEqual(step(1, 1));
    } finally {
      a.close();
      b.close();
    }
  });

  it("予告の時間が過ぎると次の工程へ進み、進行の記録は確定した時だけ残る", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    const countHistory = () =>
      runInRoomDO(roomId, (_room, state) =>
        Number(
          state.storage.sql
            .exec("SELECT COUNT(*) AS count FROM progress_history")
            .one().count,
        ),
      );
    try {
      const before = await countHistory();
      await sendNext(a, roomId);
      await nextOfType(b, "phase:notice");
      expect(await countHistory()).toBe(before);
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(b, "phase:updated")).phase).toEqual(step(1, 2));
      expect(await countHistory()).toBeGreaterThan(before);
      expect(await noticeRows(roomId)).toEqual([]);
    } finally {
      a.close();
      b.close();
    }
  });

  it("押した人以外の phase:hold は予告を取り消し、止めた人の userId を誰にも配らない", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    const raw: string[] = [];
    a.ws.addEventListener("message", (event) => raw.push(String(event.data)));
    try {
      await sendNext(a, roomId);
      const started = await nextOfType(b, "phase:notice");
      await nextOfType(a, "phase:notice");
      b.ws.send(
        JSON.stringify({
          type: "phase:hold",
          noticeId: started.notice?.noticeId,
        }),
      );
      for (const socket of [a, b])
        expect(await nextOfType(socket, "phase:notice")).toMatchObject({
          notice: null,
          reason: "held",
        });
      const cancelled = raw.filter(
        (data) => data.includes('"phase:notice"') && data.includes('"held"'),
      );
      expect(cancelled).toHaveLength(1);
      expect(cancelled[0]).not.toContain(member.sub);
      await elapseAdvanceNoticeForTest(roomId);
      expect(await phaseOf(roomId)).toEqual(step(1, 1));
    } finally {
      a.close();
      b.close();
    }
  });

  it("押した本人の phase:hold は withdrawn として取り消す", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      const started = await nextOfType(a, "phase:notice");
      a.ws.send(
        JSON.stringify({
          type: "phase:hold",
          noticeId: started.notice?.noticeId,
        }),
      );
      await nextOfType(b, "phase:notice");
      expect(await nextOfType(b, "phase:notice")).toMatchObject({
        notice: null,
        reason: "withdrawn",
      });
    } finally {
      a.close();
      b.close();
    }
  });

  it("進行中の予告と違う noticeId の phase:hold は拒否し、予告を続ける", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      await nextOfType(b, "phase:notice");
      b.ws.send(
        JSON.stringify({ type: "phase:hold", noticeId: crypto.randomUUID() }),
      );
      expect(await nextOfType(b, "error")).toMatchObject({ code: "forbidden" });
      expect(await noticeRows(roomId)).toHaveLength(1);
    } finally {
      a.close();
      b.close();
    }
  });

  it("取り消し済みの古い noticeId の phase:hold では、次に出た別の予告を止められない", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      const first = await nextOfType(b, "phase:notice");
      const hold = JSON.stringify({
        type: "phase:hold",
        noticeId: first.notice?.noticeId,
      });
      b.ws.send(hold);
      await nextOfType(b, "phase:notice");
      await sendNext(a, roomId);
      expect((await nextOfType(b, "phase:notice")).notice).not.toBeNull();
      b.ws.send(hold);
      expect(await nextOfType(b, "error")).toMatchObject({ code: "forbidden" });
      expect(await noticeRows(roomId)).toHaveLength(1);
    } finally {
      a.close();
      b.close();
    }
  });

  it("在籍していない人の phase:hold は予告を取り消さない", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      const started = await nextOfType(b, "phase:notice");
      // 接続は残ったまま、在籍だけが無くなった状態。
      await runInRoomDO(roomId, (_room, state) => {
        state.storage.sql.exec(
          "DELETE FROM members WHERE user_id = ?1",
          member.sub,
        );
      });
      b.ws.send(
        JSON.stringify({
          type: "phase:hold",
          noticeId: started.notice?.noticeId,
        }),
      );
      expect(await nextOfType(b, "error")).toMatchObject({ code: "forbidden" });
      expect(await noticeRows(roomId)).toHaveLength(1);
    } finally {
      a.close();
      b.close();
    }
  });

  it("確定前の再検査で送信者の操作権が失われていた phase:next は、予告を作らない", async () => {
    const roomId = await setup();
    const rows = await runInRoomDO(roomId, async (_room, state) => {
      const sql = state.storage.sql;
      const broadcaster = new RoomBroadcaster(state);
      broadcaster.connectedUserIds = () => [host.sub, member.sub];
      // 失効した接続を閉じる処理は、接続の検査（room-do.spec.ts）で確かめる。
      broadcaster.authorize = () => false;
      await phaseHandlers["phase:next"](
        {
          sql,
          storage: state.storage,
          userId: host.sub,
          ws: new WebSocketPair()[0],
          reply: () => {},
          broadcaster,
          refreshSnapshots: () => {},
          // 前段の await の間にセッションが期限を過ぎた状態。
          authorizeMutation: () => false,
        },
        {
          type: "phase:next",
          expectedPhase: getPhase(sql),
          expectedRevision: getPhaseRevision(sql),
        },
      );
      return sql.exec("SELECT * FROM advance_notice").toArray();
    });
    expect(rows).toEqual([]);
  });

  it("接続中が0人に見える間に操作権が失われていた phase:next は、予告なしでも工程を進めない", async () => {
    const roomId = await setup();
    const phase = await runInRoomDO(roomId, async (_room, state) => {
      const sql = state.storage.sql;
      const broadcaster = new RoomBroadcaster(state);
      // 前段の await の間に送信者のセッションが期限を過ぎ、接続一覧から外れた状態。
      broadcaster.connectedUserIds = () => [];
      broadcaster.authorize = () => false;
      await phaseHandlers["phase:next"](
        {
          sql,
          storage: state.storage,
          userId: host.sub,
          ws: new WebSocketPair()[0],
          reply: () => {},
          broadcaster,
          refreshSnapshots: () => {},
          authorizeMutation: () => false,
        },
        {
          type: "phase:next",
          expectedPhase: getPhase(sql),
          expectedRevision: getPhaseRevision(sql),
        },
      );
      return getPhase(sql);
    });
    expect(phase).toEqual(step(1, 1));
  });

  it("押した人がルームから外れたら、その人の予告を取り消す", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      await nextOfType(b, "phase:notice");
      await env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId)).leave(host.sub);
      expect(await nextOfType(b, "phase:notice")).toMatchObject({
        notice: null,
        reason: "withdrawn",
      });
      expect(await noticeRows(roomId)).toEqual([]);
    } finally {
      a.close();
      b.close();
    }
  });

  it("予告の時間が過ぎた時に接続中の人がいなければ、工程を進めずに予告を消す", async () => {
    const roomId = await setup();
    const phase = await runInRoomDO(roomId, async (room, state) => {
      const sql = state.storage.sql;
      // 切断の通知が届かないまま全員の接続が無効になった状態。
      sql.exec(
        "INSERT INTO advance_notice(id,notice_id,phase_revision,cause,initiator_user_id,ends_at,duration_ms) VALUES(1,?,(SELECT phase_revision FROM room_state WHERE id=1),'member',?,0,5000)",
        crypto.randomUUID(),
        host.sub,
      );
      await room.alarm();
      return getPhase(sql);
    });
    expect(phase).toEqual(step(1, 1));
    expect(await noticeRows(roomId)).toEqual([]);
  });

  it("予告中の2回目の phase:next は終了時刻を延ばさない", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      await nextOfType(b, "phase:notice");
      const [first] = await noticeRows(roomId);
      await sendNext(b, roomId);
      // 2回目が処理された後の状態を、後続の応答（タイマー拒否）で待ち合わせる。
      b.ws.send(JSON.stringify({ type: "timer:pause" }));
      await nextOfType(b, "error");
      expect(await noticeRows(roomId)).toEqual([first]);
    } finally {
      a.close();
      b.close();
    }
  });

  it("接続中が1人でも phase:next は予告を出し、時間が過ぎてから次の工程へ進む", async () => {
    const roomId = await setup();
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await sendNext(a, roomId);
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "member",
        initiatorUserId: host.sub,
      });
      expect(await phaseOf(roomId)).toEqual(step(1, 1));
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(a, "phase:updated")).phase).toEqual(step(1, 2));
    } finally {
      a.close();
    }
  });

  it("再接続した人の snapshot に進行中の予告を含める", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      const started = await nextOfType(a, "phase:notice");
      const c = await connectRoomAs(member, roomId, DELIVER);
      try {
        expect(await c.next()).toMatchObject({
          type: "snapshot",
          // 開いたままの古い画面は長さの欄を必須として検証するので、snapshot にも同じ定数を入れる。
          advanceNotice: {
            noticeId: started.notice?.noticeId,
            endsAt: started.notice?.endsAt,
            durationMs: ADVANCE_NOTICE_MS,
          },
        });
      } finally {
        c.close();
      }
    } finally {
      a.close();
      b.close();
    }
  });

  it("予告中に直前のステップへ戻すと予告を消し、時間が過ぎても進めない", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      // 1-1 → 1-2 へ進めて、戻り先を作る。
      await sendNext(a, roomId);
      await nextOfType(a, "phase:notice");
      await elapseAdvanceNoticeForTest(roomId);
      await nextOfType(a, "phase:updated");
      await nextOfType(b, "phase:updated");
      await runInRoomDO(roomId, (_room, state) => {
        state.storage.sql.exec(
          "INSERT INTO advance_notice(id,notice_id,phase_revision,cause,initiator_user_id,ends_at,duration_ms) VALUES(1,?,(SELECT phase_revision FROM room_state WHERE id=1),'member',?,?,5000)",
          crypto.randomUUID(),
          host.sub,
          Date.now() + 5000,
        );
      });
      b.ws.send(
        JSON.stringify({
          type: "phase:rollback",
          ...(await currentPhaseExpectation(roomId)),
        }),
      );
      // 戻した後は snapshot だけを配り直す。予告は含まれない。
      expect(await nextOfType(b, "snapshot")).toMatchObject({
        phase: step(1, 1),
        advanceNotice: null,
      });
      expect(await noticeRows(roomId)).toEqual([]);
      await elapseAdvanceNoticeForTest(roomId);
      expect(await phaseOf(roomId)).toEqual(step(1, 1));
    } finally {
      a.close();
      b.close();
    }
  });

  it("予告中に接続中の全員が切断すると予告を止め、工程を進めない", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    await sendNext(a, roomId);
    await nextOfType(b, "phase:notice");
    a.close();
    b.close();
    await expect.poll(() => noticeRows(roomId), { timeout: 3000 }).toEqual([]);
    await elapseAdvanceNoticeForTest(roomId);
    expect(await phaseOf(roomId)).toEqual(step(1, 1));
  });

  it("phase:ready を受け取っても状態を変えず、エラーも返さない", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      a.ws.send(
        JSON.stringify({
          type: "phase:ready",
          ...(await currentPhaseExpectation(roomId)),
          ready: true,
        }),
      );
      a.ws.send(JSON.stringify({ type: "timer:pause" }));
      // 先に送った phase:ready がエラーを返していれば、ここで code が一致しない。
      expect(await nextOfType(a, "error")).toMatchObject({
        message: "この状態ではその操作はできません。",
      });
      expect(
        await runInRoomDO(roomId, (_room, state) =>
          state.storage.sql
            .exec("SELECT * FROM phase_progress_ready")
            .toArray(),
        ),
      ).toEqual([]);
    } finally {
      a.close();
      b.close();
    }
  });
});

// 完成台帳 C04：各フェーズの個人ワークで、作成者でない人も「次のステップへ」を押せ、5秒の予告で進む。
describe("個人ワークの「次のステップへ」", () => {
  it.each([1, 2, 3] as const)(
    "%i-1 で作成者でない参加者の phase:next は全員へ5秒の予告を出し、止めなければ共有へ進む",
    async (phase) => {
      const roomId = await setup(step(phase, 1));
      const [a, b] = await connectBoth(roomId);
      try {
        await sendNext(b, roomId);
        for (const socket of [a, b]) {
          const message = await nextOfType(socket, "phase:notice");
          expect(message.notice).toMatchObject({
            trigger: "member",
            initiatorUserId: member.sub,
            durationMs: 5_000,
          });
        }
        expect(await phaseOf(roomId)).toEqual(step(phase, 1));
        await elapseAdvanceNoticeForTest(roomId);
        expect((await nextOfType(a, "phase:updated")).phase).toEqual(
          step(phase, 2),
        );
      } finally {
        a.close();
        b.close();
      }
    },
  );
});

describe("投票がそろった時の予告", () => {
  it("最後の1票で全員が票を使い切ると、押した人のいない votes の予告を自動で出す", async () => {
    const roomId = await setup(step(1, 4));
    const noteId = await arrangeVotes(roomId, {
      [host.sub]: 0,
      [member.sub]: 1,
    });
    const [a, b] = await connectBoth(roomId);
    try {
      b.ws.send(
        JSON.stringify({ type: "note:vote", noteId, kind: "objective" }),
      );
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "votes",
        initiatorUserId: null,
        durationMs: ADVANCE_NOTICE_MS,
      });
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(a, "phase:updated")).phase).toEqual(step(1, 5));
    } finally {
      a.close();
      b.close();
    }
  });

  it("票が残っている人がいても phase:next で予告を出し、時間が過ぎると結果へ進む", async () => {
    const roomId = await setup(step(1, 4));
    await arrangeVotes(roomId, { [host.sub]: 0, [member.sub]: 1 });
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      expect((await nextOfType(b, "phase:notice")).notice).toMatchObject({
        trigger: "member",
        initiatorUserId: host.sub,
        durationMs: ADVANCE_NOTICE_MS,
      });
      expect(await phaseOf(roomId)).toEqual(step(1, 4));
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(b, "phase:updated")).phase).toEqual(step(1, 5));
    } finally {
      a.close();
      b.close();
    }
  });

  it("誰も票を入れていなくても phase:next で結果へ進み、0票の候補を候補外にしない", async () => {
    const roomId = await setup(step(1, 4));
    await runInRoomDO(roomId, (_room, state) => {
      for (const content of ["候補1", "候補2"])
        state.storage.sql.exec(
          "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,?,'shared','yellow',0,0,1,'now','now')",
          crypto.randomUUID(),
          host.sub,
          content,
        );
    });
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(b, roomId);
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "member",
        initiatorUserId: member.sub,
      });
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(a, "phase:updated")).phase).toEqual(step(1, 5));
      expect(
        await runInRoomDO(roomId, (_room, state) =>
          state.storage.sql
            .exec("SELECT excluded FROM notes ORDER BY content")
            .toArray(),
        ),
      ).toEqual([{ excluded: 0 }, { excluded: 0 }]);
    } finally {
      a.close();
      b.close();
    }
  });

  it("一部の人だけが票を入れて進むと、票のある候補を残し、0票の候補を候補外にする", async () => {
    const roomId = await setup(step(1, 4));
    const votedNoteId = await arrangeVotes(roomId, { [host.sub]: 2 });
    const zeroNoteId = crypto.randomUUID();
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'票なし','shared','yellow',0,0,1,'now','now')",
        zeroNoteId,
        member.sub,
      );
    });
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      await nextOfType(b, "phase:notice");
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(b, "phase:updated")).phase).toEqual(step(1, 5));
      expect(
        await runInRoomDO(roomId, (_room, state) =>
          Object.fromEntries(
            state.storage.sql
              .exec("SELECT id, excluded FROM notes")
              .toArray()
              .map((row) => [String(row.id), Number(row.excluded)]),
          ),
        ),
      ).toEqual({ [votedNoteId]: 0, [zeroNoteId]: 1 });
    } finally {
      a.close();
      b.close();
    }
  });

  it("候補の付箋が無い投票では phase:next を拒否し、予告を出さない", async () => {
    const roomId = await setup(step(1, 4));
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      expect(await nextOfType(a, "error")).toMatchObject({ code: "forbidden" });
      expect(await noticeRows(roomId)).toEqual([]);
    } finally {
      a.close();
      b.close();
    }
  });

  it("押した人の予告は、予告の間に票を外しても取り消さない", async () => {
    const roomId = await setup(step(1, 4));
    const noteId = await arrangeVotes(roomId, {
      [host.sub]: 0,
      [member.sub]: 0,
    });
    const [a, b] = await connectBoth(roomId);
    try {
      await sendNext(a, roomId);
      const started = await nextOfType(b, "phase:notice");
      b.ws.send(
        JSON.stringify({ type: "note:vote-remove", noteId, kind: "objective" }),
      );
      // 票を外した処理が終わった後の状態を、後続の応答で待ち合わせる。
      b.ws.send(JSON.stringify({ type: "timer:pause" }));
      await nextOfType(b, "error");
      expect(await noticeRows(roomId)).toMatchObject([
        { notice_id: started.notice?.noticeId },
      ]);
    } finally {
      a.close();
      b.close();
    }
  });

  it("予告中に票を外すと unmet で取り消し、入れ直すともう一度予告を出す", async () => {
    const roomId = await setup(step(1, 4));
    const noteId = await arrangeVotes(roomId, {
      [host.sub]: 0,
      [member.sub]: 1,
    });
    const [a, b] = await connectBoth(roomId);
    try {
      b.ws.send(
        JSON.stringify({ type: "note:vote", noteId, kind: "objective" }),
      );
      await nextOfType(a, "phase:notice");
      b.ws.send(
        JSON.stringify({ type: "note:vote-remove", noteId, kind: "objective" }),
      );
      expect(await nextOfType(a, "phase:notice")).toMatchObject({
        notice: null,
        reason: "unmet",
      });
      b.ws.send(
        JSON.stringify({ type: "note:vote", noteId, kind: "objective" }),
      );
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "votes",
      });
    } finally {
      a.close();
      b.close();
    }
  });

  it("votes の予告を止めた工程では、票がそろい直しても自動で出さず、phase:next で予告を出せる", async () => {
    const roomId = await setup(step(1, 4));
    const noteId = await arrangeVotes(roomId, {
      [host.sub]: 0,
      [member.sub]: 1,
    });
    const [a, b] = await connectBoth(roomId);
    try {
      b.ws.send(
        JSON.stringify({ type: "note:vote", noteId, kind: "objective" }),
      );
      const started = await nextOfType(a, "phase:notice");
      a.ws.send(
        JSON.stringify({
          type: "phase:hold",
          noticeId: started.notice?.noticeId,
        }),
      );
      expect(await nextOfType(a, "phase:notice")).toMatchObject({
        notice: null,
        reason: "held",
      });
      b.ws.send(
        JSON.stringify({ type: "note:vote-remove", noteId, kind: "objective" }),
      );
      b.ws.send(
        JSON.stringify({ type: "note:vote", noteId, kind: "objective" }),
      );
      // 2つの投票が処理された後の状態を、後続の応答で待ち合わせる。
      b.ws.send(JSON.stringify({ type: "timer:pause" }));
      await nextOfType(b, "error");
      expect(await noticeRows(roomId)).toEqual([]);
      await sendNext(a, roomId);
      expect((await nextOfType(b, "phase:notice")).notice).toMatchObject({
        trigger: "member",
        initiatorUserId: host.sub,
      });
    } finally {
      a.close();
      b.close();
    }
  });

  it("接続中が1人でも、票を使い切った時点で予告を出してから結果へ進む", async () => {
    const roomId = await setup(step(1, 4));
    const noteId = await arrangeVotes(roomId, { [host.sub]: 1 });
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      a.ws.send(
        JSON.stringify({ type: "note:vote", noteId, kind: "objective" }),
      );
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "votes",
      });
      expect(await phaseOf(roomId)).toEqual(step(1, 4));
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(a, "phase:updated")).phase).toEqual(step(1, 5));
    } finally {
      a.close();
    }
  });

  it("票を使い切った人だけが残る切断では、自動の予告も進行も起こさない", async () => {
    const roomId = await setup(step(1, 4));
    await arrangeVotes(roomId, { [host.sub]: 0, [member.sub]: 1 });
    const [a, b] = await connectBoth(roomId);
    try {
      b.close();
      await expect
        .poll(
          () =>
            runInRoomDO(roomId, (_room, state) =>
              JSON.parse(
                String(
                  state.storage.sql
                    .exec(
                      "SELECT progress_connected_user_ids AS ids FROM room_state WHERE id=1",
                    )
                    .one().ids,
                ),
              ),
            ),
          { timeout: 3000 },
        )
        .toEqual([host.sub]);
      expect(await noticeRows(roomId)).toEqual([]);
      expect(await phaseOf(roomId)).toEqual(step(1, 4));
    } finally {
      a.close();
    }
  });
});

describe("時間切れの予告", () => {
  async function expireTimer(roomId: string, extensionUsed = false) {
    await runInRoomDO(roomId, async (room, state) => {
      saveTimerState(state.storage.sql, {
        status: "running",
        endsAt: Date.now() - 1,
        durationMs: 60_000,
        ...(extensionUsed ? { extensionUsed: true } : {}),
      });
      await room.alarm();
    });
  }

  // 予告の猶予は、きっかけ（押した・投票がそろった・時間切れ）によらず 5 秒にそろえる。
  it("最初の時間切れで timer の5秒の予告を出し、時間が過ぎると次の工程へ進む", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await expireTimer(roomId);
      const started = await nextOfType(a, "phase:notice");
      expect(started.notice).toMatchObject({
        trigger: "timer",
        initiatorUserId: null,
        durationMs: 5_000,
      });
      expect(started.notice?.endsAt).toBe(started.serverNow + 5_000);
      expect(await phaseOf(roomId)).toEqual(step(1, 1));
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(a, "phase:updated")).phase).toEqual(step(1, 2));
    } finally {
      a.close();
      b.close();
    }
  });

  it.each([1, 2, 3] as const)(
    "%i-1 の時間切れは5秒の予告を出し、時間が過ぎると共有へ進む",
    async (phase) => {
      const roomId = await setup(step(phase, 1));
      const [a, b] = await connectBoth(roomId);
      try {
        await expireTimer(roomId);
        const started = await nextOfType(b, "phase:notice");
        expect(started.notice).toMatchObject({
          trigger: "timer",
          initiatorUserId: null,
          durationMs: 5_000,
        });
        expect(await phaseOf(roomId)).toEqual(step(phase, 1));
        await elapseAdvanceNoticeForTest(roomId);
        expect((await nextOfType(b, "phase:updated")).phase).toEqual(
          step(phase, 2),
        );
      } finally {
        a.close();
        b.close();
      }
    },
  );

  // フェーズをまたぐ移動（1-5 → 2-1 など）。時間切れの後に採用がそろうと時間切れの予告が出る。
  it.each([
    [1, 5],
    [2, 4],
  ] as const)(
    "%i-%i で時間切れの後に採用がそろうと、次のフェーズへの予告も5秒で出て、時間が過ぎると進む",
    async (phase, decideStep) => {
      const roomId = await setup(step(phase, decideStep));
      const noteId = crypto.randomUUID();
      await runInRoomDO(roomId, (_room, state) => {
        state.storage.sql.exec(
          "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'採用対象','shared','yellow',0,0,?,'now','now')",
          noteId,
          host.sub,
          phase,
        );
      });
      const [a, b] = await connectBoth(roomId);
      try {
        await expireTimer(roomId);
        expect(await noticeRows(roomId)).toEqual([]);
        a.ws.send(JSON.stringify({ type: "note:decide", noteId }));
        const started = await nextOfType(b, "phase:notice");
        expect(started.notice).toMatchObject({
          trigger: "timer",
          durationMs: 5_000,
        });
        expect(started.notice?.endsAt).toBe(started.serverNow + 5_000);
        expect(await phaseOf(roomId)).toEqual(step(phase, decideStep));
        await elapseAdvanceNoticeForTest(roomId);
        expect((await nextOfType(b, "phase:updated")).phase).toEqual(
          step((phase + 1) as 2 | 3, 1),
        );
      } finally {
        a.close();
        b.close();
      }
    },
  );

  it("timer の予告中の timer:extend は extended で予告を取り消し、1分の計時を始める", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await expireTimer(roomId);
      await nextOfType(b, "phase:notice");
      a.ws.send(JSON.stringify({ type: "timer:extend" }));
      expect(await nextOfType(b, "phase:notice")).toMatchObject({
        notice: null,
        reason: "extended",
      });
      expect(
        await runInRoomDO(roomId, (_room, state) =>
          getTimerState(state.storage.sql),
        ),
      ).toMatchObject({ status: "running", extensionUsed: true });
      await elapseAdvanceNoticeForTest(roomId);
      expect(await phaseOf(roomId)).toEqual(step(1, 1));
    } finally {
      a.close();
      b.close();
    }
  });

  it("timer の予告は phase:hold で止められない", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await expireTimer(roomId);
      const started = await nextOfType(b, "phase:notice");
      b.ws.send(
        JSON.stringify({
          type: "phase:hold",
          noticeId: started.notice?.noticeId,
        }),
      );
      expect(await nextOfType(b, "error")).toMatchObject({ code: "forbidden" });
      expect(await noticeRows(roomId)).toHaveLength(1);
    } finally {
      a.close();
      b.close();
    }
  });

  it("延長した1分が終わると予告を出し、延長も取り消しもできずに次の工程へ進む", async () => {
    const roomId = await setup();
    const [a, b] = await connectBoth(roomId);
    try {
      await expireTimer(roomId, true);
      await nextOfType(a, "phase:notice");
      a.ws.send(JSON.stringify({ type: "timer:extend" }));
      expect(await nextOfType(a, "error")).toMatchObject({ code: "forbidden" });
      expect(await noticeRows(roomId)).toHaveLength(1);
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(a, "phase:updated")).phase).toEqual(step(1, 2));
    } finally {
      a.close();
      b.close();
    }
  });

  it("接続中が1人でも時間切れの予告を出す", async () => {
    const roomId = await setup();
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await expireTimer(roomId);
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "timer",
      });
      expect(await phaseOf(roomId)).toEqual(step(1, 1));
    } finally {
      a.close();
    }
  });

  it("時間切れの時に票が残っていれば予告を出さず、そろった時点で出す", async () => {
    const roomId = await setup(step(1, 4));
    const noteId = await arrangeVotes(roomId, {
      [host.sub]: 0,
      [member.sub]: 1,
    });
    const [a, b] = await connectBoth(roomId);
    try {
      await expireTimer(roomId);
      expect(await noticeRows(roomId)).toEqual([]);
      b.ws.send(
        JSON.stringify({ type: "note:vote", noteId, kind: "objective" }),
      );
      expect((await nextOfType(a, "phase:notice")).notice).not.toBeNull();
    } finally {
      a.close();
      b.close();
    }
  });

  it("投票の時間切れの予告は、予告の間に票を外すと unmet で取り消す", async () => {
    const roomId = await setup(step(1, 4));
    const noteId = await arrangeVotes(roomId, {
      [host.sub]: 0,
      [member.sub]: 0,
    });
    const [a, b] = await connectBoth(roomId);
    try {
      await expireTimer(roomId);
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "timer",
      });
      b.ws.send(
        JSON.stringify({ type: "note:vote-remove", noteId, kind: "objective" }),
      );
      expect(await nextOfType(a, "phase:notice")).toMatchObject({
        notice: null,
        reason: "unmet",
      });
      expect(await phaseOf(roomId)).toEqual(step(1, 4));
    } finally {
      a.close();
      b.close();
    }
  });

  it("接続中の人がいない間の時間切れでは予告を出さず、誰かが接続した時に出す", async () => {
    const roomId = await setup();
    await expireTimer(roomId);
    expect(await noticeRows(roomId)).toEqual([]);
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "timer",
      });
    } finally {
      a.close();
    }
  });

  it("共有（1-2）の時間切れでは工程を進める予告を出さない", async () => {
    const roomId = await setup(step(1, 2));
    const [a, b] = await connectBoth(roomId);
    try {
      await runInRoomDO(roomId, async (room, state) => {
        state.storage.sql.exec("DELETE FROM sharing_state");
        saveTimerState(state.storage.sql, {
          status: "running",
          endsAt: Date.now() - 1,
          durationMs: 60_000,
        });
        await room.alarm();
      });
      expect(await noticeRows(roomId)).toEqual([]);
    } finally {
      a.close();
      b.close();
    }
  });
});

describe("最終ステップ（3-5）の成果の公開", () => {
  async function setupDecided(): Promise<string> {
    const roomId = await setup(step(3, 5));
    await runInRoomDO(roomId, (_room, state) => {
      for (const phase of [1, 2, 3])
        state.storage.sql.exec(
          "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?,?,?,?,?)",
          phase,
          crypto.randomUUID(),
          `決定${phase}`,
          host.sub,
          new Date().toISOString(),
        );
    });
    return roomId;
  }
  const publish = (socket: RoomSocket) =>
    socket.ws.send(JSON.stringify({ type: "outcome:publish" }));
  const isPublished = (roomId: string) =>
    runInRoomDO(
      roomId,
      (_room, state) =>
        state.storage.sql
          .exec("SELECT outcome_published FROM room_state WHERE id = 1")
          .one().outcome_published === 1,
    );

  it("採用が決まっていれば、タイマーが動作中でも完了の予告を全員へ配り、時間が過ぎたら公開する", async () => {
    const roomId = await setupDecided();
    const [a, b] = await connectBoth(roomId);
    try {
      publish(b);
      for (const socket of [a, b]) {
        const { notice, serverNow } = await nextOfType(socket, "phase:notice");
        expect(notice).toMatchObject({
          trigger: "member",
          initiatorUserId: member.sub,
          completes: true,
        });
        expect(notice?.endsAt).toBe(serverNow + ADVANCE_NOTICE_MS);
      }
      expect(await isPublished(roomId)).toBe(false);

      await elapseAdvanceNoticeForTest(roomId);
      for (const socket of [a, b])
        expect(await nextOfType(socket, "outcome:published")).toMatchObject({
          published: true,
        });
      expect(await isPublished(roomId)).toBe(true);
      expect(await noticeRows(roomId)).toEqual([]);
    } finally {
      a.close();
      b.close();
    }
  });

  it("「まって！」で止めると公開せず、もう一度押せば予告を出し直す", async () => {
    const roomId = await setupDecided();
    const [a, b] = await connectBoth(roomId);
    try {
      publish(b);
      const { notice } = await nextOfType(a, "phase:notice");
      a.ws.send(
        JSON.stringify({ type: "phase:hold", noticeId: notice?.noticeId }),
      );
      expect(await nextOfType(a, "phase:notice")).toMatchObject({
        notice: null,
        reason: "held",
      });
      await elapseAdvanceNoticeForTest(roomId);
      expect(await isPublished(roomId)).toBe(false);
      publish(a);
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        completes: true,
        initiatorUserId: host.sub,
      });
    } finally {
      a.close();
      b.close();
    }
  });

  it("予告の間に 2 回目が届いても、残り時間を延ばさない", async () => {
    const roomId = await setupDecided();
    const [a, b] = await connectBoth(roomId);
    try {
      publish(a);
      await nextOfType(a, "phase:notice");
      const before = await noticeRows(roomId);
      publish(b);
      publish(b);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(await noticeRows(roomId)).toEqual(before);
    } finally {
      a.close();
      b.close();
    }
  });

  it("予告の間に決定を取り消したら、予告を消して公開しない", async () => {
    const roomId = await setupDecided();
    const [a, b] = await connectBoth(roomId);
    try {
      publish(a);
      await nextOfType(b, "phase:notice");
      const noteId = await runInRoomDO(roomId, (_room, state) =>
        String(
          state.storage.sql
            .exec("SELECT note_id FROM decisions WHERE phase = 3")
            .one().note_id,
        ),
      );
      b.ws.send(JSON.stringify({ type: "decision:clear", noteId }));
      expect(await nextOfType(b, "phase:notice")).toMatchObject({
        notice: null,
        reason: "unmet",
      });
      await elapseAdvanceNoticeForTest(roomId);
      expect(await isPublished(roomId)).toBe(false);
    } finally {
      a.close();
      b.close();
    }
  });
});

describe("接続中が1人の投票（ADR 0037 の 1 人の例外）", () => {
  async function arrangeOneVote(roomId: string): Promise<void> {
    await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      const noteId = crypto.randomUUID();
      sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'投票対象','shared','yellow',0,0,1,'now','now')",
        noteId,
        host.sub,
      );
      sql.exec(
        "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,'objective',0.2,0.3,'now')",
        crypto.randomUUID(),
        noteId,
        host.sub,
      );
    });
  }

  async function arrangeCandidate(roomId: string): Promise<void> {
    await runInRoomDO(roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'投票対象','shared','yellow',0,0,1,'now','now')",
        crypto.randomUUID(),
        host.sub,
      );
    });
  }

  async function expireTimer(roomId: string) {
    await runInRoomDO(roomId, async (room, state) => {
      saveTimerState(state.storage.sql, {
        status: "running",
        endsAt: Date.now() - 1,
        durationMs: 60_000,
      });
      await room.alarm();
    });
  }

  it("1 票入れていれば phase:next で予告を出し、時間が過ぎると結果へ進む", async () => {
    const roomId = await setup(step(1, 4));
    await arrangeOneVote(roomId);
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await sendNext(a, roomId);
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "member",
      });
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(a, "phase:updated")).phase).toEqual(step(1, 5));
    } finally {
      a.close();
    }
  });

  it("まだ 1 票も入れていなくても phase:next で予告を出し、時間が過ぎると結果へ進む", async () => {
    const roomId = await setup(step(1, 4));
    await arrangeCandidate(roomId);
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await sendNext(a, roomId);
      expect((await nextOfType(a, "phase:notice")).notice).toMatchObject({
        trigger: "member",
      });
      await elapseAdvanceNoticeForTest(roomId);
      expect((await nextOfType(a, "phase:updated")).phase).toEqual(step(1, 5));
    } finally {
      a.close();
    }
  });

  it("時間切れで 1 票以上あれば、「まって！」で止められる予告を出す", async () => {
    const roomId = await setup(step(1, 4));
    await arrangeOneVote(roomId);
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await expireTimer(roomId);
      const started = await nextOfType(a, "phase:notice");
      expect(started.notice).toMatchObject({ trigger: "timer" });
      a.ws.send(
        JSON.stringify({
          type: "phase:hold",
          noticeId: started.notice?.noticeId,
        }),
      );
      expect(await nextOfType(a, "phase:notice")).toMatchObject({
        notice: null,
      });
      // 止めた後は、時間切れの処理が走り直しても自動では出し直さない。
      await runInRoomDO(roomId, async (room) => {
        await room.alarm();
      });
      expect(await noticeRows(roomId)).toEqual([]);
      expect(await phaseOf(roomId)).toEqual(step(1, 4));
    } finally {
      a.close();
    }
  });

  it("時間切れの予告の間に「＋1分」を押すと、予告を消して 1 分の計時を始める", async () => {
    const roomId = await setup(step(1, 4));
    await arrangeOneVote(roomId);
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await expireTimer(roomId);
      await nextOfType(a, "phase:notice");
      a.ws.send(JSON.stringify({ type: "timer:extend" }));
      expect(await nextOfType(a, "phase:notice")).toMatchObject({
        notice: null,
        reason: "extended",
      });
      expect(await phaseOf(roomId)).toEqual(step(1, 4));
    } finally {
      a.close();
    }
  });

  it("時間切れでも 0 票なら予告を出さず、止まったままにする", async () => {
    const roomId = await setup(step(1, 4));
    await arrangeCandidate(roomId);
    const a = await connectRoomAs(host, roomId, DELIVER);
    try {
      await a.next();
      await expireTimer(roomId);
      expect(await noticeRows(roomId)).toEqual([]);
      expect(await phaseOf(roomId)).toEqual(step(1, 4));
    } finally {
      a.close();
    }
  });

  it("接続中が 2 人で票が残っていれば、時間切れでは予告を出さず、phase:next で予告を出す", async () => {
    const roomId = await setup(step(1, 4));
    await arrangeOneVote(roomId);
    const [a, b] = await connectBoth(roomId);
    try {
      await expireTimer(roomId);
      expect(await noticeRows(roomId)).toEqual([]);
      await sendNext(a, roomId);
      expect((await nextOfType(b, "phase:notice")).notice).toMatchObject({
        trigger: "member",
        initiatorUserId: host.sub,
      });
    } finally {
      a.close();
      b.close();
    }
  });
});
