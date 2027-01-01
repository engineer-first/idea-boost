import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "./api-worker";
import { AI_LEFTOVER_TABLES } from "./room/ai-leftovers";
import {
  createRoomAs,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "./test-helpers";

const operator = {
  sub: "44444444-4444-4444-8444-444444444444",
  name: "Operator",
  email: "operator@test.invalid",
};
const host = {
  sub: "11111111-1111-4111-8111-111111111111",
  name: "Host",
  email: "host@test.invalid",
};

async function call(body: unknown, user: TestUser = operator, method = "POST") {
  return worker.fetch(
    new Request("https://api.test/api/admin/room-ai-leftovers", {
      method,
      headers: {
        Cookie: await sessionCookieFor(user),
        "Content-Type": "application/json",
      },
      body: method === "POST" ? JSON.stringify(body) : undefined,
    }),
    env,
  );
}

type Room = {
  id: string;
  state: string;
  before: Record<string, number>;
  after: Record<string, number>;
  digest: string;
};
async function run(mode: "count" | "delete", ids: string[]): Promise<Room[]> {
  const response = await call({ mode, ids });
  expect(response.status).toBe(200);
  return ((await response.json()) as { rooms: Room[] }).rooms;
}
const sum = (counts: Record<string, number>) =>
  Object.values(counts).reduce((a, b) => a + b, 0);

/** AI の記録を 1 行ずつと、成果の側に残る付箋・投票の代わりの行を入れる。 */
async function seededRoom(change: string[] = []): Promise<string> {
  // 同じ人が続けて作ると前のルームが解散されるので、ルームごとに別の人が作る。
  const sub = crypto.randomUUID();
  const creator = { ...host, sub, email: `${sub}@test.invalid` };
  await env.DB.prepare("INSERT INTO users(id,email,name) VALUES(?,?,?)")
    .bind(sub, creator.email, creator.name)
    .run();
  const { roomId } = await createRoomAs(creator);
  await runInRoomDO(roomId, (_instance, state) => {
    for (const statement of [
      "INSERT INTO recipe_consultations(scene, cards_json, created_at) VALUES('場面', NULL, 0)",
      "INSERT INTO writing_interviews(phase, step, user_id, status, prompts_json, created_at) VALUES(3, 9, 'u', 'ready', '[]', 0)",
      "INSERT INTO perspective_questions(phase, step, user_id, status, questions_json, created_at) VALUES(3, 9, 'u', 'ready', '[]', 0)",
      "INSERT INTO ai_requests(id, user_id, kind, message, status, created_at, updated_at) VALUES('r', 'u', 'stitch-prompt', '短くして', 'waiting', 0, 0)",
      "INSERT INTO ai_listeners(user_id, seen_at) VALUES('u', 0)",
      "INSERT INTO auto_groupings(cache_key, value_json) VALUES('latest', '{}')",
      "INSERT INTO note_move_operations(operation_id, user_id, connection_id, request_json, state, lease_until, result_json, created_at) VALUES('m', 'u', 'c', '{}', 'committed', 0, '{}', 0)",
      "INSERT INTO outcome_reflections(cache_key, value_json) VALUES('analysis', '{}')",
      ...change,
    ])
      state.storage.sql.exec(statement);
  });
  return env.ROOM_DO.idFromName(roomId).toString();
}
const completed = (expiresAt: number, deleted: 0 | 1) =>
  `INSERT INTO completed_room(id,room_id,completed_at,expires_at,deleted) VALUES(1,'x',0,${expiresAt},${deleted})`;
const CLOSED = "UPDATE room_creation_marker SET closed=1 WHERE id=1";

describe("閉じたルームに残った AI の記録を消す一時の口", () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR IGNORE INTO users(id,email,name) VALUES(?,?,?)",
      ).bind(operator.sub, operator.email, operator.name),
      env.DB.prepare(
        "INSERT OR IGNORE INTO user_permissions(user_id,permission) VALUES(?,'shared_outcomes:manage_access')",
      ).bind(operator.sub),
    ]);
  });

  const future = Date.now() + 86_400_000;
  const published = "UPDATE room_state SET outcome_published=1";

  it.each([
    ["閉じた", "closed", [CLOSED]],
    ["解散した", "closed", ["UPDATE shared_outcome_identity SET disbanded=1"]],
    [
      "成果の期限が切れた",
      "closed",
      ["UPDATE shared_outcome_state SET expires_at=1"],
    ],
    ["完了の記録を消し終えた", "expired", [completed(future, 1)]],
    ["見返せる期間が過ぎた", "expired", [completed(1, 0)]],
  ])("%sルームでは消し、2 回流しても同じ", async (_name, state, change) => {
    const id = await seededRoom(change);
    const [counted] = await run("count", [id]);
    expect(counted?.state).toBe(state);
    expect(sum(counted?.before ?? {})).toBe(AI_LEFTOVER_TABLES.length);
    expect(counted?.after).toEqual(counted?.before);

    const [removed] = await run("delete", [id]);
    expect(removed?.before).toEqual(counted?.before);
    expect(sum(removed?.after ?? { left: 1 })).toBe(0);

    const [again] = await run("delete", [id]);
    expect(again).toEqual({ ...removed, before: removed?.after });
    // 対象の表でない記録は変えない。
    expect(
      await runInDurableObject(
        env.ROOM_DO.get(env.ROOM_DO.idFromString(id)),
        (_instance, storage) =>
          storage.storage.sql
            .exec("SELECT COUNT(*) AS n FROM outcome_reflections")
            .one().n,
      ),
    ).toBe(1);
  });

  it.each([
    ["使っている", "open", []],
    ["見返せる期間の完了した", "completed", [completed(future, 0)]],
    [
      "閉じた印があっても見返せる期間の",
      "completed",
      [CLOSED, completed(future, 0)],
    ],
    ["完了の記録が無く公開済みの", "unsure", [published]],
    ["閉じた印があり完了の記録が無い", "unsure", [CLOSED, published]],
    ["作成の記録が無い", "unsure", ["DELETE FROM room_creation_marker"]],
  ])("%sルームでは、件数も中身も変えない", async (_name, state, change) => {
    const id = await seededRoom(change);
    const [counted] = await run("count", [id]);
    expect(counted?.state).toBe(state);
    expect(sum(counted?.before ?? {})).toBe(AI_LEFTOVER_TABLES.length);
    expect(await run("delete", [id])).toEqual([counted]);
    expect(await run("count", [id])).toEqual([counted]);
  });

  it("管理者の権限が無い人・決まった形でない依頼は通さない", async () => {
    const id = await seededRoom([CLOSED]);
    expect((await call({ mode: "delete", ids: [id] }, host)).status).toBe(403);
    const anonymous = () =>
      new Request("https://api.test/api/admin/room-ai-leftovers", {
        method: "POST",
        body: JSON.stringify({ mode: "delete", ids: [id] }),
      });
    expect((await worker.fetch(anonymous(), env)).status).toBe(401);
    // 管理のオリジンがある環境では、公開の側に口が無い。
    expect(
      (
        await worker.fetch(anonymous(), {
          ...env,
          ADMIN_ORIGIN: "https://admin.test",
        })
      ).status,
    ).toBe(404);
    expect((await call(null, operator, "GET")).status).toBe(405);
    for (const body of [
      null,
      { ids: [id] },
      { mode: "delete", ids: [] },
      { mode: "delete", ids: ["x"] },
      { mode: "delete", ids: ["0".repeat(64)] },
      { mode: "delete", ids: Array(26).fill(id) },
    ])
      expect((await call(body)).status).toBe(400);
    expect(sum((await run("count", [id]))[0]?.before ?? {})).toBe(
      AI_LEFTOVER_TABLES.length,
    );
  });
});
