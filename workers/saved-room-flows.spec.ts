// 本人が名前をつけて残した流れ。持ち主はセッションだけで決め、ほかの人の流れは見えず・消せない。
// 退会・ゲストの自動削除でいっしょに消える。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { GUEST_IDENTITY_RETENTION_MS } from "../contracts/account-deletion";
import { DEFAULT_ROOM_SETUP, type RoomSetup } from "../contracts/room-setup";
import {
  SAVED_ROOM_FLOWS_LIMIT,
  SavedRoomFlowsResponseSchema,
} from "../contracts/saved-room-flows";
import { purgeInactiveGuests } from "./account-deletion";
import worker from "./api-worker";
import { upsertUserFromAssertion } from "./lib/db";
import { sessionCookieFor, type TestUser } from "./test-helpers";

function someone(): TestUser {
  const id = crypto.randomUUID();
  return { sub: id, name: "流れを残す人", email: `${id}@example.test` };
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

const QUICK: RoomSetup = {
  ...DEFAULT_ROOM_SETUP,
  skippedSteps: ["1-3", "3-4"],
  stepMinutes: { "1-1": 5 },
};

function save(user: TestUser, name = "定例", setup: unknown = QUICK) {
  return call("/api/me/room-flows", user, "POST", {
    expectedPrincipal: user.sub,
    name,
    setup,
  });
}

async function list(user: TestUser) {
  const response = await call("/api/me/room-flows", user);
  expect(response.status).toBe(200);
  return SavedRoomFlowsResponseSchema.parse(await response.json()).flows;
}

function remove(user: TestUser, id: string, expectedPrincipal = user.sub) {
  return call(`/api/me/room-flows/${id}`, user, "DELETE", {
    expectedPrincipal,
  });
}

describe("残した流れ", () => {
  it("ログインしていなければ、見る・残す・消すのどれもできない", async () => {
    const id = crypto.randomUUID();
    expect((await call("/api/me/room-flows", null)).status).toBe(401);
    expect(
      (
        await call("/api/me/room-flows", null, "POST", {
          expectedPrincipal: id,
          name: "定例",
          setup: QUICK,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await call(`/api/me/room-flows/${id}`, null, "DELETE", {
          expectedPrincipal: id,
        })
      ).status,
    ).toBe(401);
  });

  it("別の人として残そうとしても残らない", async () => {
    const a = someone();
    const b = someone();
    const response = await call("/api/me/room-flows", a, "POST", {
      expectedPrincipal: b.sub,
      name: "定例",
      setup: QUICK,
    });
    expect(response.status).toBe(403);
    expect(await list(a)).toEqual([]);
    expect(await list(b)).toEqual([]);
  });

  it("持ち主や ID を送っても受け付けない", async () => {
    const a = someone();
    const b = someone();
    for (const extra of [{ userId: b.sub }, { id: crypto.randomUUID() }]) {
      const response = await call("/api/me/room-flows", a, "POST", {
        expectedPrincipal: a.sub,
        name: "定例",
        setup: QUICK,
        ...extra,
      });
      expect(response.status).toBe(400);
    }
    expect(await list(a)).toEqual([]);
    expect(await list(b)).toEqual([]);
  });

  it("形の違う設定は残さない", async () => {
    const a = someone();
    const response = await save(a, "定例", {
      ...QUICK,
      skippedSteps: ["1-1"],
    });
    expect(response.status).toBe(400);
    expect(await list(a)).toEqual([]);
  });

  it("ほかの人の流れは見えず、消せない", async () => {
    const a = someone();
    const b = someone();
    expect((await save(a, "Aの定例")).status).toBe(201);
    const [flow] = await list(a);
    expect(await list(b)).toEqual([]);
    expect((await remove(b, flow.id)).status).toBe(404);
    expect((await remove(a, flow.id, b.sub)).status).toBe(403);
    expect(await list(a)).toHaveLength(1);
  });

  it("残した流れを新しい順に返し、本人は消せる", async () => {
    const a = someone();
    const first = await save(a, "定例");
    expect(first.status).toBe(201);
    expect(await first.json()).toMatchObject({
      flow: { name: "定例", setup: QUICK },
    });
    expect((await save(a, "振り返り", DEFAULT_ROOM_SETUP)).status).toBe(201);
    const flows = await list(a);
    expect(flows.map((flow) => flow.name)).toEqual(["振り返り", "定例"]);
    expect(flows[1].setup).toEqual(QUICK);
    expect((await remove(a, flows[0].id)).status).toBe(200);
    expect((await list(a)).map((flow) => flow.name)).toEqual(["定例"]);
    // 2 回目は、もう無いので 404。
    expect((await remove(a, flows[0].id)).status).toBe(404);
  });

  it(`${SAVED_ROOM_FLOWS_LIMIT} 件まで残せる。それより多くは、消してからにしてもらう`, async () => {
    const a = someone();
    for (let index = 0; index < SAVED_ROOM_FLOWS_LIMIT; index += 1)
      expect((await save(a, `流れ${index}`)).status).toBe(201);
    const over = await save(a, "多すぎる");
    expect(over.status).toBe(409);
    expect(await list(a)).toHaveLength(SAVED_ROOM_FLOWS_LIMIT);
  });

  it("応答を失って押し直しても、同じ操作は 1 つだけ残す", async () => {
    const a = someone();
    const b = someone();
    const operationId = crypto.randomUUID();
    const press = (user: TestUser, name = "定例") =>
      call("/api/me/room-flows", user, "POST", {
        expectedPrincipal: user.sub,
        operationId,
        name,
        setup: QUICK,
      });
    const first = await press(a);
    expect(first.status).toBe(201);
    const again = await press(a);
    expect(again.status).toBe(201);
    // 押し直しにも、最初に残した流れをそのまま返す。
    expect(await again.json()).toEqual(await first.json());
    expect(await list(a)).toHaveLength(1);
    // 名前を変えて押し直したら、別の流れとして残す。
    expect((await press(a, "振り返り")).status).toBe(201);
    expect((await list(a)).map((flow) => flow.name).sort()).toEqual(
      ["定例", "振り返り"].sort(),
    );
    // ほかの人が同じ値を送っても、その人の流れとして残り、元の人の流れは見えない。
    const other = (await (await press(b)).json()) as { flow: { id: string } };
    expect((await list(b)).map((flow) => flow.id)).toEqual([other.flow.id]);
    expect((await list(a)).some((flow) => flow.id === other.flow.id)).toBe(
      false,
    );
  });

  it("上限の最後の 1 件も、押し直しを断らずに残した流れを返す", async () => {
    const a = someone();
    for (let index = 1; index < SAVED_ROOM_FLOWS_LIMIT; index += 1)
      expect((await save(a, `流れ${index}`)).status).toBe(201);
    const input = {
      expectedPrincipal: a.sub,
      operationId: crypto.randomUUID(),
      name: "最後",
      setup: QUICK,
    };
    for (let press = 0; press < 2; press += 1)
      expect((await call("/api/me/room-flows", a, "POST", input)).status).toBe(
        201,
      );
    expect(await list(a)).toHaveLength(SAVED_ROOM_FLOWS_LIMIT);
    // 別の操作は、これまでどおり上限で断る。
    expect((await save(a, "多すぎる")).status).toBe(409);
  });

  it("今の形で読めない設定は一覧から外す", async () => {
    const a = someone();
    expect((await save(a, "定例")).status).toBe(201);
    await env.DB.prepare(
      "INSERT INTO saved_room_flows(id,user_id,name,setup_json,created_at) VALUES(?,?,?,?,?)",
    )
      .bind(crypto.randomUUID(), a.sub, "古い形", '{"boardMode":"x"}', 1)
      .run();
    expect((await list(a)).map((flow) => flow.name)).toEqual(["定例"]);
  });

  it("退会すると、残した流れも消える", async () => {
    const a = someone();
    expect((await save(a, "定例")).status).toBe(201);
    expect(
      (
        await call("/api/me/account", a, "DELETE", {
          expectedPrincipal: a.sub,
        })
      ).status,
    ).toBe(200);
    const rows = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM saved_room_flows WHERE user_id=?",
    )
      .bind(a.sub)
      .first<{ count: number }>();
    expect(rows?.count).toBe(0);
  });

  it("使われなくなったゲストを消すと、残した流れも消える", async () => {
    const now = Date.now();
    const guest = someone();
    await upsertUserFromAssertion(env.DB, {
      kind: "guest",
      userId: guest.sub,
      displayName: "ゲスト",
    });
    expect((await save(guest, "定例")).status).toBe(201);
    await env.DB.prepare("UPDATE users SET session_issued_at=? WHERE id=?")
      .bind(now - GUEST_IDENTITY_RETENTION_MS - 1, guest.sub)
      .run();
    await purgeInactiveGuests(env, now);
    expect(await countOf(guest.sub)).toBe(0);
  });

  it("退会したアカウントの Cookie では、見る・残すのどちらもできない", async () => {
    const a = someone();
    expect((await save(a, "定例")).status).toBe(201);
    await env.DB.prepare(
      "INSERT INTO users(id,email,name,deleted_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET deleted_at=excluded.deleted_at",
    )
      .bind(a.sub, null, null, Date.now())
      .run();
    expect((await call("/api/me/room-flows", a)).status).toBe(401);
    expect((await save(a, "もう一つ")).status).toBe(401);
  });

  it("退会の処理と残す操作が重なっても、退会した人の流れを残さない", async () => {
    const a = someone();
    // 退会の確認を通った後に退会が済んだ状態を、残す SQL の直前に作る。
    const db = env.DB;
    let tombstoned = false;
    const racing = {
      ...db,
      prepare(query: string) {
        if (!tombstoned && query.startsWith("INSERT INTO saved_room_flows")) {
          tombstoned = true;
          return {
            bind: (...values: unknown[]) => ({
              run: async () => {
                await db
                  .prepare(
                    "INSERT INTO users(id,deleted_at) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET deleted_at=excluded.deleted_at",
                  )
                  .bind(a.sub, Date.now())
                  .run();
                return db
                  .prepare(query)
                  .bind(...values)
                  .run();
              },
            }),
          };
        }
        return db.prepare(query);
      },
    } as D1Database;
    const response = await worker.fetch(
      new Request("https://api.test/api/me/room-flows", {
        method: "POST",
        headers: {
          Cookie: await sessionCookieFor(a),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          expectedPrincipal: a.sub,
          name: "定例",
          setup: QUICK,
        }),
      }),
      { ...env, DB: racing },
    );
    expect(tombstoned).toBe(true);
    expect(response.status).toBe(401);
    expect(await countOf(a.sub)).toBe(0);
  });
});

async function countOf(userId: string) {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM saved_room_flows WHERE user_id=?",
  )
    .bind(userId)
    .first<{ count: number }>();
  return row?.count;
}
