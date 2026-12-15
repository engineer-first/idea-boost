// 保存期間の設定（OUTCOME_RETENTION_DAYS）、削除の記録、運営の即時削除。
// RoomDO は起動時に環境の保存期間を data_retention へ写し、期限はそこから計算する。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { outcomeRetentionMs } from "../contracts/access-controls";
import { CompletedRoomDeletedSchema } from "../contracts/completed-rooms";
import { SHARED_OUTCOME_RETENTION_MS } from "../contracts/shared-outcomes";
import worker from "./api-worker";
import {
  connectRoomAs,
  createRoomAs,
  endTimerForTest,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "./test-helpers";

const DAY = 24 * 60 * 60 * 1000;

function user(n: number): TestUser {
  const id = String(n).padStart(12, "0");
  return {
    sub: `d7000000-0000-4000-8000-${id}`,
    email: `retention-${n}@test.invalid`,
    name: `R${n}`,
  };
}

async function request(
  path: string,
  as: TestUser,
  method = "GET",
): Promise<Response> {
  return worker.fetch(
    new Request(`https://api.test/api/${path}`, {
      method,
      headers: { Cookie: await sessionCookieFor(as) },
    }),
    env,
  );
}

async function setRetention(roomId: string, days: 0 | 30 | 90 | 180) {
  await runInRoomDO(roomId, (_room, state) => {
    state.storage.sql.exec(
      "UPDATE data_retention SET retention_ms=? WHERE id=1",
      outcomeRetentionMs(days),
    );
  });
}

async function complete(creator: TestUser, participant: TestUser) {
  const room = await createRoomAs(creator);
  await joinRoomAs(participant, room.inviteCode);
  await runInRoomDO(room.roomId, async (instance, state) => {
    await instance.setPhase({ kind: "step", phase: 3, step: 5 }, creator.sub);
    for (const phase of [1, 2, 3])
      state.storage.sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?,?,?,?,?)",
        phase,
        crypto.randomUUID(),
        `決定${phase}`,
        creator.sub,
        new Date().toISOString(),
      );
  });
  return room;
}

async function publish(roomId: string, creator: TestUser): Promise<RoomSocket> {
  await endTimerForTest(roomId);
  const socket = await connectRoomAs(creator, roomId);
  await socket.next();
  socket.ws.send(JSON.stringify({ type: "outcome:publish" }));
  expect(await socket.next()).toMatchObject({ type: "outcome:published" });
  return socket;
}

async function deletionRecords(roomId: string) {
  const rows = await env.DB.prepare(
    "SELECT * FROM data_deletion_records WHERE room_id=? ORDER BY id",
  )
    .bind(roomId)
    .all<Record<string, unknown>>();
  return rows.results;
}

describe("保存期間", () => {
  it("未設定の環境では今の 180 日を RoomDO に写す", async () => {
    const room = await createRoomAs(user(1));
    const row = await runInRoomDO(room.roomId, (_room, state) =>
      state.storage.sql.exec("SELECT * FROM data_retention").one(),
    );
    expect(row.retention_ms).toBe(SHARED_OUTCOME_RETENTION_MS);
    expect(row.deletion_requested_at).toBeNull();
  });

  it("30 日にすると、利用と完了の期限を 30 日で数える", async () => {
    const creator = user(2);
    const room = await complete(creator, user(3));
    await setRetention(room.roomId, 30);
    const before = Date.now();
    const socket = await publish(room.roomId, creator);
    const { outcome, completion } = await runInRoomDO(
      room.roomId,
      (_room, state) => ({
        outcome: state.storage.sql
          .exec("SELECT expires_at FROM shared_outcome_state")
          .one(),
        completion: state.storage.sql
          .exec("SELECT completed_at, expires_at FROM completed_room")
          .one(),
      }),
    );
    socket.close();
    expect(
      Number(completion.expires_at) - Number(completion.completed_at),
    ).toBe(30 * DAY);
    expect(Number(outcome.expires_at)).toBeGreaterThanOrEqual(
      before + 30 * DAY,
    );
    expect(Number(outcome.expires_at)).toBeLessThan(before + 31 * DAY);
  });
});

describe("削除の記録", () => {
  it("期限で消したとき、何をいつ消したかだけを記録し、本文は記録しない", async () => {
    const creator = user(4);
    const room = await complete(creator, user(5));
    const socket = await publish(room.roomId, creator);
    const before = Date.now();
    await runInRoomDO(room.roomId, async (instance, state) => {
      state.storage.sql.exec("UPDATE completed_room SET expires_at=?", before);
      state.storage.sql.exec(
        "UPDATE shared_outcome_state SET expires_at=?",
        before,
      );
      await instance.alarm();
    });
    socket.close();
    const displayId = await runInRoomDO(room.roomId, (_room, state) =>
      String(
        state.storage.sql
          .exec("SELECT display_id FROM shared_outcome_identity")
          .one().display_id,
      ),
    );
    const records = await deletionRecords(room.roomId);
    expect(records.map((record) => record.target).sort()).toEqual([
      "completed_room",
      "progress_history",
      "shared_outcome",
    ]);
    for (const record of records)
      expect(record).toEqual({
        id: expect.any(Number),
        room_id: room.roomId,
        // 共有成果の一覧と同じ表示 ID。ルーム名は残さない。
        room_display_id: displayId,
        target: expect.any(String),
        cause: "expired",
        requested_by: null,
        deleted_at: expect.any(Number),
      });
    expect(Number(records[0]?.deleted_at)).toBeGreaterThanOrEqual(before);
    expect(JSON.stringify(records)).not.toContain("決定");
  });
});

describe("期限で消す中身", () => {
  it("付箋のコメントと、消した付箋の控えも残さない", async () => {
    const creator = user(14);
    const room = await complete(creator, user(15));
    const socket = await publish(room.roomId, creator);
    const counts = await runInRoomDO(room.roomId, async (instance, state) => {
      const sql = state.storage.sql;
      sql.exec(
        "INSERT INTO note_comments(id,note_id,author_id,body,created_at) VALUES(?,?,?,?,?)",
        crypto.randomUUID(),
        crypto.randomUUID(),
        creator.sub,
        "検証用の補足",
        1,
      );
      sql.exec(
        "INSERT INTO deleted_notes(note_id,deleted_by,deleted_at,payload) VALUES(?,?,?,?)",
        crypto.randomUUID(),
        creator.sub,
        Date.now(),
        "{}",
      );
      sql.exec("UPDATE completed_room SET expires_at=?", Date.now());
      sql.exec("UPDATE shared_outcome_state SET expires_at=?", Date.now());
      await instance.alarm();
      return ["note_comments", "deleted_notes"].map((table) =>
        Number(sql.exec(`SELECT COUNT(*) AS n FROM ${table}`).one().n),
      );
    });
    socket.close();
    expect(counts).toEqual([0, 0]);
  });
});

describe("運営の即時削除", () => {
  it("管理の権限が無ければ消せない", async () => {
    const room = await createRoomAs(user(6));
    const res = await request(
      `admin/rooms/${room.roomId}/data`,
      user(6),
      "DELETE",
    );
    expect(res.status).toBe(403);
    expect(await deletionRecords(room.roomId)).toEqual([]);
  });

  it("進行中のルームを、参加者を切断して作業中の付箋・共有成果・招待ごと消し、記録する", async () => {
    const admin = user(7);
    await env.DB.prepare(
      "INSERT INTO users(id,email,name) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
    )
      .bind(admin.sub, admin.email, admin.name)
      .run();
    await env.DB.prepare(
      "INSERT INTO user_permissions(user_id,permission) VALUES(?, 'shared_outcomes:manage_access')",
    )
      .bind(admin.sub)
      .run();
    const creator = user(8);
    const room = await createRoomAs(creator);
    const socket = await connectRoomAs(creator, room.roomId);
    await socket.next();
    await runInRoomDO(room.roomId, (_room, state) => {
      state.storage.sql.exec(
        "INSERT INTO notes(id,author_id,content,x,y,color,phase,visibility,created_at,updated_at) SELECT ?,?,'社外秘',0,0,'yellow',1,'shared',datetime('now'),datetime('now')",
        crypto.randomUUID(),
        creator.sub,
      );
    });

    const res = await request(
      `admin/rooms/${room.roomId}/data`,
      admin,
      "DELETE",
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });

    const state = await runInRoomDO(room.roomId, (_room, s) => ({
      notes: s.storage.sql.exec("SELECT * FROM notes").toArray(),
      members: s.storage.sql.exec("SELECT * FROM members").toArray(),
      outcome: s.storage.sql
        .exec("SELECT pending_json, saved_json FROM shared_outcome_state")
        .one(),
    }));
    expect(state.notes).toEqual([]);
    expect(state.members).toEqual([]);
    expect(state.outcome).toEqual({ pending_json: null, saved_json: null });
    expect(
      await env.DB.prepare("SELECT * FROM shared_outcomes WHERE room_id=?")
        .bind(room.roomId)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare("SELECT * FROM rooms WHERE id=?")
        .bind(room.roomId)
        .first(),
    ).toBeNull();
    expect(await deletionRecords(room.roomId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: "shared_outcome",
          cause: "requested",
          requested_by: admin.sub,
        }),
      ]),
    );
    socket.close();

    // 同じルームをもう一度消しても失敗しない（記録は増やさない）。
    const count = (await deletionRecords(room.roomId)).length;
    const again = await request(
      `admin/rooms/${room.roomId}/data`,
      admin,
      "DELETE",
    );
    expect(again.status).toBe(200);
    expect(await deletionRecords(room.roomId)).toHaveLength(count);
  });

  describe("管理者が消した完了ルームを開いたとき", () => {
    async function grantAdmin(admin: TestUser) {
      await env.DB.prepare(
        "INSERT INTO users(id,email,name) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
      )
        .bind(admin.sub, admin.email, admin.name)
        .run();
      await env.DB.prepare(
        "INSERT INTO user_permissions(user_id,permission) VALUES(?, 'shared_outcomes:manage_access') ON CONFLICT DO NOTHING",
      )
        .bind(admin.sub)
        .run();
    }

    it("閲覧できた本人にだけ、管理者が消したことと日時を返し、本文・消した人は返さない", async () => {
      const admin = user(20);
      await grantAdmin(admin);
      const creator = user(21);
      const participant = user(22);
      const room = await complete(creator, participant);
      const socket = await publish(room.roomId, creator);
      socket.close();
      expect(
        (await request(`completed-rooms/${room.roomId}`, participant)).status,
      ).toBe(200);

      const before = Date.now();
      expect(
        (await request(`admin/rooms/${room.roomId}/data`, admin, "DELETE"))
          .status,
      ).toBe(200);

      for (const viewer of [creator, participant]) {
        const res = await request(`completed-rooms/${room.roomId}`, viewer);
        expect(res.status).toBe(410);
        const body = CompletedRoomDeletedSchema.parse(await res.json());
        expect(body.reason).toBe("deleted_by_admin");
        expect(body.deletedAt).toBeGreaterThanOrEqual(before);
        const text = JSON.stringify(body);
        expect(text).not.toContain("決定");
        expect(text).not.toContain(admin.sub);
        expect(text).not.toContain(admin.email);
      }
      const scene = await request(
        `completed-rooms/${room.roomId}/scenes/idea-decision`,
        participant,
      );
      expect(scene.status).toBe(410);

      // 閲覧できなかった人には、今までどおり不存在と同じ 404 を返す。
      const stranger = await request(
        `completed-rooms/${room.roomId}`,
        user(23),
      );
      expect(stranger.status).toBe(404);
      expect(await stranger.json()).not.toHaveProperty("reason");

      // 何度消しても、最初に消した日時のまま。
      const first = await (
        await request(`completed-rooms/${room.roomId}`, participant)
      ).json();
      await request(`admin/rooms/${room.roomId}/data`, admin, "DELETE");
      expect(
        await (
          await request(`completed-rooms/${room.roomId}`, participant)
        ).json(),
      ).toEqual(first);
    });

    it("退会済みの人（自動削除されたゲストを含む）には印を残さない", async () => {
      const admin = user(29);
      await grantAdmin(admin);
      const creator = user(30);
      const participant = user(31);
      const room = await complete(creator, participant);
      const socket = await publish(room.roomId, creator);
      socket.close();
      await env.DB.prepare("UPDATE users SET deleted_at=? WHERE id=?")
        .bind(Date.now(), participant.sub)
        .run();
      await request(`admin/rooms/${room.roomId}/data`, admin, "DELETE");
      const notices = await env.DB.prepare(
        "SELECT user_id FROM completed_room_deletion_notices WHERE room_id=?",
      )
        .bind(room.roomId)
        .all<{ user_id: string }>();
      expect(notices.results.map((row) => row.user_id)).toEqual([creator.sub]);
    });

    it("保存期限で消えた完了ルームは、閲覧できた本人にも今までどおり 404 を返す", async () => {
      const creator = user(24);
      const participant = user(25);
      const room = await complete(creator, participant);
      const socket = await publish(room.roomId, creator);
      socket.close();
      await runInRoomDO(room.roomId, async (instance, state) => {
        const now = Date.now();
        state.storage.sql.exec("UPDATE completed_room SET expires_at=?", now);
        state.storage.sql.exec(
          "UPDATE shared_outcome_state SET expires_at=?",
          now,
        );
        await instance.alarm();
      });
      const res = await request(`completed-rooms/${room.roomId}`, participant);
      expect(res.status).toBe(404);
      expect(await res.json()).not.toHaveProperty("reason");
    });

    it("元の見返しの期限を過ぎたら、消したことも返さない", async () => {
      const admin = user(26);
      await grantAdmin(admin);
      const creator = user(27);
      const participant = user(28);
      const room = await complete(creator, participant);
      const socket = await publish(room.roomId, creator);
      socket.close();
      await request(`admin/rooms/${room.roomId}/data`, admin, "DELETE");
      await env.DB.prepare(
        "UPDATE completed_room_deletion_notices SET expires_at=? WHERE room_id=?",
      )
        .bind(Date.now() - 1, room.roomId)
        .run();
      const res = await request(`completed-rooms/${room.roomId}`, participant);
      expect(res.status).toBe(404);
    });
  });

  it("ルーム ID の形が違えば 404", async () => {
    const admin = user(7);
    const res = await request("admin/rooms/not-a-room/data", admin, "DELETE");
    expect(res.status).toBe(404);
  });
});
