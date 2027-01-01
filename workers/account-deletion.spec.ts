// 本人による退会（アカウントとデータの削除）と、使われなくなったゲストの自動削除。
// 消えるもの：本人の連絡先・名前・Google の識別子・表示名、権限、見返しの権利と索引、
// 参加状況の索引、参加中ルームの在籍と未共有メモ。残るもの：共有した付箋の本文
// （作者が分からない形でほかの参加者の成果に残る）、ID だけの墓標。
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "../contracts/access";
import { GUEST_IDENTITY_RETENTION_MS } from "../contracts/account-deletion";
import { handleDeleteAccount, purgeInactiveGuests } from "./account-deletion";
import worker, { type ApiWorkerEnv } from "./api-worker";
import { upsertUserFromAssertion } from "./lib/db";
import { namedDurableObject } from "./lib/durable-object-location";
import {
  createRoomAs,
  joinRoomAs,
  listMemberIds,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "./test-helpers";

function accountUser(): TestUser {
  const id = crypto.randomUUID();
  return { sub: id, name: "退会する人", email: `${id}@example.test` };
}

async function call(
  path: string,
  user: TestUser | null,
  method = "GET",
  body?: unknown,
) {
  return worker.fetch(
    new Request(`https://api.test${path}`, {
      method,
      headers: {
        ...(user ? { Cookie: await sessionCookieFor(user) } : {}),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
}

function deleteAccount(user: TestUser | null, expectedPrincipal?: string) {
  return call("/api/me/account", user, "DELETE", {
    expectedPrincipal: expectedPrincipal ?? user?.sub ?? "",
  });
}

async function userRow(id: string) {
  return env.DB.prepare(
    "SELECT id,email,name,google_sub,display_name,deleted_at FROM users WHERE id=?",
  )
    .bind(id)
    .first<{
      email: string | null;
      name: string | null;
      google_sub: string | null;
      display_name: string | null;
      deleted_at: number | null;
    }>();
}

async function insertNote(
  roomId: string,
  authorId: string,
  visibility: "private" | "shared",
  content: string,
) {
  await runInRoomDO(roomId, (_room, state) => {
    state.storage.sql.exec(
      "INSERT INTO notes(id,author_id,content,x,y,created_at,updated_at,visibility,phase) VALUES(?,?,?,10,20,'2026-11-30','2026-11-30',?,1)",
      crypto.randomUUID(),
      authorId,
      content,
      visibility,
    );
  });
}

async function noteContents(roomId: string): Promise<string[]> {
  return runInRoomDO(roomId, (_room, state) =>
    state.storage.sql
      .exec<{ content: string }>("SELECT content FROM notes ORDER BY content")
      .toArray()
      .map((row) => row.content),
  );
}

async function publish(roomId: string, by: string) {
  await runInRoomDO(roomId, async (instance, state) => {
    await instance.setPhase({ kind: "step", phase: 3, step: 5 }, by);
    for (const phase of [1, 2, 3])
      state.storage.sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?,?,?,?,?)",
        phase,
        crypto.randomUUID(),
        `決定${phase}`,
        by,
        new Date().toISOString(),
      );
    await (
      instance as unknown as {
        preserveSharedOutcome(
          confirmed: boolean,
          now: number,
          participant: boolean,
        ): Promise<void>;
      }
    ).preserveSharedOutcome(true, Date.now(), true);
    await instance.alarm();
  });
}

describe("本人による退会", () => {
  it("未ログインは401、別の本人を指定した要求は403で何も消さない", async () => {
    const user = accountUser();
    await createRoomAs(user);
    expect((await deleteAccount(null, user.sub)).status).toBe(401);
    expect((await deleteAccount(user, crypto.randomUUID())).status).toBe(403);
    expect((await userRow(user.sub))?.email).toBe(user.email);
  });

  it("連絡先・名前・権限・見返しの権利・参加状況を消し、共有した付箋の本文はほかの参加者のルームに残す", async () => {
    const user = accountUser();
    const other = accountUser();
    await env.DB.prepare(
      "INSERT INTO users(id,email,name,google_sub,display_name) VALUES(?,?,?,?,'表示名')",
    )
      .bind(user.sub, user.email, user.name, `google-${user.sub}`)
      .run();
    await env.DB.prepare(
      "INSERT INTO user_permissions(user_id,permission) VALUES(?,?)",
    )
      .bind(user.sub, PERMISSIONS.readSharedOutcomes)
      .run();
    await env.DB.prepare(
      "INSERT INTO voice_input_usage(day,scope,seconds) VALUES('2026-12-28',?1,3),('2026-12-28',?1||':'||?2,3),('2026-12-28',?3,3)",
    )
      .bind(user.sub, crypto.randomUUID(), other.sub)
      .run();
    await env.DB.prepare(
      "INSERT INTO completed_room_deletion_notices(user_id,room_id,deleted_at,expires_at) VALUES(?,?,?,?)",
    )
      .bind(user.sub, crypto.randomUUID(), Date.now(), Date.now() + 60_000)
      .run();
    const completed = await createRoomAs(other);
    await joinRoomAs(user, completed.inviteCode);
    await publish(completed.roomId, other.sub);
    expect(
      (await call(`/api/completed-rooms/${completed.roomId}`, user)).status,
    ).toBe(200);
    const active = await createRoomAs(other);
    await joinRoomAs(user, active.inviteCode);
    await insertNote(active.roomId, user.sub, "private", "本人の未共有メモ");
    await insertNote(active.roomId, user.sub, "shared", "本人が共有した付箋");
    // フリーボードで本人が消した付箋の控えは、戻せるのが本人だけなので消す。ほかの人の控えは残す。
    await runInRoomDO(active.roomId, (_room, state) => {
      for (const deletedBy of [user.sub, other.sub])
        state.storage.sql.exec(
          "INSERT INTO deleted_notes(note_id,deleted_by,deleted_at,payload) VALUES(?,?,?,'{}')",
          crypto.randomUUID(),
          deletedBy,
          Date.now(),
        );
    });

    const response = await deleteAccount(user);
    expect(response.status).toBe(200);

    const row = await userRow(user.sub);
    expect(row).toMatchObject({
      email: null,
      name: null,
      google_sub: null,
      display_name: null,
    });
    expect(row?.deleted_at).toEqual(expect.any(Number));
    for (const table of [
      "user_permissions",
      "completed_room_viewers",
      "completed_room_deletion_notices",
    ])
      expect(
        await env.DB.prepare(`SELECT 1 FROM ${table} WHERE user_id=?`)
          .bind(user.sub)
          .first(),
      ).toBeNull();
    expect(
      await env.DB.prepare(
        "SELECT 1 FROM voice_input_usage WHERE scope LIKE ?||'%'",
      )
        .bind(user.sub)
        .first(),
    ).toBeNull();
    expect(
      await env.DB.prepare("SELECT 1 FROM voice_input_usage WHERE scope=?")
        .bind(other.sub)
        .first(),
    ).not.toBeNull();
    expect(await listMemberIds(active.roomId)).toEqual([other.sub]);
    expect(await noteContents(active.roomId)).toEqual(["本人が共有した付箋"]);
    expect(
      await runInRoomDO(active.roomId, (_room, state) =>
        state.storage.sql
          .exec("SELECT deleted_by FROM deleted_notes")
          .toArray()
          .map((row) => row.deleted_by),
      ),
    ).toEqual([other.sub]);
    const viewer = await runInRoomDO(completed.roomId, (room) =>
      room.getCompletedRoom(user.sub),
    );
    expect(viewer).toBeNull();
    expect(
      (await call(`/api/completed-rooms/${completed.roomId}`, other)).status,
    ).toBe(200);
    const account = env.ACCOUNT_DO.get(env.ACCOUNT_DO.idFromName(user.sub));
    expect(
      await runInDurableObject(
        account,
        async (_account, state) => (await state.storage.list()).size,
      ),
    ).toBe(0);
  });

  it("退会した本人のCookieは以後使えず、同じGoogleで入り直すと別の新しいアカウントになる", async () => {
    const user = accountUser();
    await env.DB.prepare(
      "INSERT INTO users(id,email,name,google_sub) VALUES(?,?,?,?)",
    )
      .bind(user.sub, user.email, user.name, `google-${user.sub}`)
      .run();
    expect((await deleteAccount(user)).status).toBe(200);

    expect((await call("/api/recent-rooms", user)).status).toBe(401);
    expect((await call("/api/rooms", user, "POST", {})).status).toBe(401);
    expect((await deleteAccount(user)).status).toBe(401);
    expect((await userRow(user.sub))?.email).toBeNull();

    const again = await upsertUserFromAssertion(env.DB, {
      kind: "google",
      googleSub: `google-${user.sub}`,
      email: user.email as string,
      name: "戻ってきた人",
    });
    expect(again).toEqual(expect.any(String));
    expect(again).not.toBe(user.sub);
  });

  it.each(["Google の識別子", "メール"])(
    "%sで本人の行を見つけた直後に退会が終わっても、ログインは消した行に戻さず、新しいアカウントになる",
    async (found) => {
      const user = accountUser();
      const assertion = {
        kind: "google",
        googleSub: `google-${user.sub}`,
        email: user.email ?? "",
        name: user.name,
      } as const;
      await env.DB.prepare(
        "INSERT INTO users(id,email,name,google_sub) VALUES(?,?,?,?)",
      )
        .bind(
          user.sub,
          user.email,
          user.name,
          found === "メール" ? null : assertion.googleSub,
        )
        .run();
      let deleted = false;
      const db = new Proxy(env.DB, {
        get(target, property) {
          if (property === "batch")
            return async (statements: D1PreparedStatement[]) => {
              if (!deleted) {
                deleted = true;
                expect((await deleteAccount(user)).status).toBe(200);
              }
              return target.batch(statements);
            };
          const value = Reflect.get(target, property);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
      const next = await upsertUserFromAssertion(db, assertion);
      expect(next).not.toBe(user.sub);
      expect(await upsertUserFromAssertion(env.DB, assertion)).toBe(next);
      expect(await userRow(user.sub)).toMatchObject({
        email: null,
        name: null,
        google_sub: null,
      });
    },
  );

  it("D1 で消すのに失敗しても、外す前につないだ AI は使えるようにならない", async () => {
    const user = accountUser();
    await createRoomAs(user);
    const account = namedDurableObject(
      (env as ApiWorkerEnv).ACCOUNT_DO,
      user.sub,
    );
    const connectedAt = Date.now();
    await account.markAiDisconnected();
    expect(await account.aiConnectionAllowed(connectedAt - 1)).toBe(false);
    const db = new Proxy(env.DB, {
      get(target, property) {
        if (property === "batch")
          return async () => {
            throw new Error("D1 を使えません");
          };
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const response = await handleDeleteAccount(
      new Request("https://api.test/api/me/account", {
        method: "DELETE",
        body: JSON.stringify({ expectedPrincipal: user.sub }),
      }),
      { ...(env as ApiWorkerEnv), DB: db },
      {
        kind: "account",
        sub: user.sub,
        email: user.email ?? "",
        exp: Math.floor(Date.now() / 1000) + 60,
      },
    );
    expect(response.status).toBe(503);
    expect(await account.aiConnectionAllowed(connectedAt - 1)).toBe(false);
    // やり直すと最後まで消える。
    expect((await deleteAccount(user)).status).toBe(200);
  });

  it("ゲストも退会でき、同じIDのゲストとしては戻れない", async () => {
    const guest: TestUser = {
      kind: "guest",
      sub: crypto.randomUUID(),
      email: null,
      name: "ゲスト",
    };
    await upsertUserFromAssertion(env.DB, {
      kind: "guest",
      userId: guest.sub,
      displayName: guest.name,
    });
    expect((await deleteAccount(guest)).status).toBe(200);
    expect((await userRow(guest.sub))?.display_name).toBeNull();
    expect(
      await upsertUserFromAssertion(env.DB, {
        kind: "guest",
        userId: guest.sub,
        displayName: "もう一度",
      }),
    ).toEqual({ ok: false, reason: "identity_conflict" });
  });
});

describe("使われなくなったゲストの自動削除", () => {
  it("最後にセッションを発行してから保持期間を過ぎたゲストだけを消し、アカウントと最近のゲストは残す", async () => {
    const now = Date.now();
    const stale = crypto.randomUUID();
    const recent = crypto.randomUUID();
    for (const id of [stale, recent])
      await upsertUserFromAssertion(env.DB, {
        kind: "guest",
        userId: id,
        displayName: "ゲスト",
      });
    const account = accountUser();
    await env.DB.prepare("INSERT INTO users(id,email,name) VALUES(?,?,?)")
      .bind(account.sub, account.email, account.name)
      .run();
    await env.DB.prepare(
      "UPDATE users SET session_issued_at=? WHERE id IN (?,?)",
    )
      .bind(now - GUEST_IDENTITY_RETENTION_MS - 1, stale, account.sub)
      .run();
    await env.DB.prepare(
      "INSERT INTO completed_room_viewers(user_id,room_id,completed_at,expires_at) VALUES(?,?,?,?)",
    )
      .bind(stale, crypto.randomUUID(), now, now + 1000)
      .run();

    await purgeInactiveGuests(env, now);

    expect(await userRow(stale)).toMatchObject({
      display_name: null,
      deleted_at: now,
    });
    expect(
      await env.DB.prepare(
        "SELECT 1 FROM completed_room_viewers WHERE user_id=?",
      )
        .bind(stale)
        .first(),
    ).toBeNull();
    expect((await userRow(recent))?.display_name).toBe("ゲスト");
    expect((await userRow(account.sub))?.email).toBe(account.email);
  });

  it("対象を選んだ後にセッションを発行し直したゲストは消さない", async () => {
    const now = Date.now();
    const id = crypto.randomUUID();
    await upsertUserFromAssertion(env.DB, {
      kind: "guest",
      userId: id,
      displayName: "使い直したゲスト",
    });
    await env.DB.prepare("UPDATE users SET session_issued_at=? WHERE id=?")
      .bind(now - GUEST_IDENTITY_RETENTION_MS - 1, id)
      .run();
    // 選んだ直後に入室前の更新が届いた状態を、選ぶ処理の後に差し込んで再現する。
    const db = {
      prepare: (sql: string) =>
        sql.startsWith("SELECT id FROM users")
          ? {
              bind: (...values: unknown[]) => ({
                all: async () => {
                  const rows = await env.DB.prepare(sql)
                    .bind(...values)
                    .all();
                  await env.DB.prepare(
                    "UPDATE users SET session_issued_at=? WHERE id=?",
                  )
                    .bind(now, id)
                    .run();
                  return rows;
                },
              }),
            }
          : env.DB.prepare(sql),
      batch: (statements: D1PreparedStatement[]) => env.DB.batch(statements),
    } as unknown as D1Database;
    await purgeInactiveGuests({ ...env, DB: db }, now);
    expect((await userRow(id))?.display_name).toBe("使い直したゲスト");
    expect((await userRow(id))?.deleted_at).toBeNull();
  });

  it("1人の削除に失敗しても、残りのゲストは消し、例外を投げない", async () => {
    const now = Date.now();
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    for (const id of ids) {
      await upsertUserFromAssertion(env.DB, {
        kind: "guest",
        userId: id,
        displayName: "ゲスト",
      });
      await env.DB.prepare("UPDATE users SET session_issued_at=? WHERE id=?")
        .bind(now - GUEST_IDENTITY_RETENTION_MS - 1, id)
        .run();
    }
    const failing = new Set([ids[0]]);
    const accounts = {
      idFromName: (name: string) => env.ACCOUNT_DO.idFromName(name),
      get: (
        id: DurableObjectId,
        options?: DurableObjectNamespaceGetDurableObjectOptions,
      ) => {
        const stub = env.ACCOUNT_DO.get(id, options);
        return {
          forgetAccount: () =>
            [...failing].some((name) =>
              id.equals(env.ACCOUNT_DO.idFromName(name)),
            )
              ? Promise.reject(new Error("AccountDO unavailable"))
              : stub.forgetAccount(),
        };
      },
    } as unknown as typeof env.ACCOUNT_DO;
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(
      purgeInactiveGuests({ ...env, ACCOUNT_DO: accounts }, now),
    ).resolves.toBeUndefined();
    // 失敗は見張りが気づけるように残す。どのゲストかは残さない。
    expect(log.mock.calls).toEqual([
      [{ event: "guest_purge_failed", operation: "delete" }],
    ]);
    log.mockRestore();
    expect((await userRow(ids[1]))?.deleted_at).toBe(now);
  });

  it("ゲストの保持期間は、セッションの最長7日より長い", () => {
    expect(GUEST_IDENTITY_RETENTION_MS).toBeGreaterThan(
      7 * 24 * 60 * 60 * 1000,
    );
  });
});
