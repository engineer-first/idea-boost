import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { PERMISSIONS, type Permission } from "../contracts/access";
import type { AdminContext } from "../contracts/admin-overview";
import type { DataDeletionList } from "../contracts/data-deletion";
import worker from "./api-worker";
import { sessionCookieFor } from "./test-helpers";

const manager = {
  sub: "44444444-4444-4444-8444-444444444444",
  email: "manager@test.invalid",
  name: "Manager",
};

async function call(path: string, target: typeof env = env, user = manager) {
  return worker.fetch(
    new Request(`https://api.test${path}`, {
      headers: { Cookie: await sessionCookieFor(user) },
    }),
    target,
  );
}

async function grant(...permissions: Permission[]) {
  for (const permission of permissions)
    await env.DB.prepare(
      "INSERT OR IGNORE INTO user_permissions(user_id,permission) VALUES(?,?)",
    )
      .bind(manager.sub, permission)
      .run();
}

beforeEach(async () => {
  await env.DB.prepare(
    "INSERT INTO users(id,email,name) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
  )
    .bind(manager.sub, manager.email, manager.name)
    .run();
  await env.DB.prepare("DELETE FROM user_permissions WHERE user_id=?")
    .bind(manager.sub)
    .run();
  await env.DB.prepare("DELETE FROM data_deletion_records").run();
});

describe("削除の記録 /api/admin/deletions", () => {
  it("未ログインは401、管理者資格のない人は閲覧権限があっても403にする", async () => {
    expect(
      (
        await worker.fetch(
          new Request("https://api.test/api/admin/deletions"),
          env,
        )
      ).status,
    ).toBe(401);
    await grant(PERMISSIONS.readSharedOutcomes, PERMISSIONS.readFeedback);
    expect((await call("/api/admin/deletions")).status).toBe(403);
  });

  it("新しい順に返し、即時削除をした人のメールを添え、続きを取得位置で返す", async () => {
    await grant(PERMISSIONS.manageSharedOutcomesAccess);
    const roomId = crypto.randomUUID();
    const statements = [
      env.DB.prepare(
        "INSERT INTO data_deletion_records(room_id,target,cause,requested_by,deleted_at) VALUES(?,?,?,?,?)",
      ).bind(roomId, "shared_outcome", "expired", null, 1000),
      ...Array.from({ length: 50 }, (_, index) =>
        env.DB.prepare(
          "INSERT INTO data_deletion_records(room_id,room_display_id,target,cause,requested_by,deleted_at) VALUES(?,?,?,?,?,?)",
        ).bind(
          roomId,
          "440D0CB2",
          "completed_room",
          "requested",
          manager.sub,
          2000 + index,
        ),
      ),
    ];
    await env.DB.batch(statements);
    const first = await (
      await call("/api/admin/deletions")
    ).json<DataDeletionList>();
    expect(first.records).toHaveLength(50);
    expect(first.records[0]).toMatchObject({
      roomId,
      roomDisplayId: "440D0CB2",
      target: "completed_room",
      cause: "requested",
      requestedBy: manager.sub,
      requestedByEmail: manager.email,
      deletedAt: 2049,
    });
    expect(first.nextCursor).not.toBeNull();
    const second = await (
      await call(`/api/admin/deletions?cursor=${first.nextCursor}`)
    ).json<DataDeletionList>();
    expect(second.records).toEqual([
      expect.objectContaining({
        // 表示 ID を持たない前からの記録は、内部の ID だけを返す。
        roomId,
        roomDisplayId: null,
        target: "shared_outcome",
        cause: "expired",
        requestedBy: null,
        requestedByEmail: null,
      }),
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it("不正な取得位置を400にする", async () => {
    await grant(PERMISSIONS.manageSharedOutcomesAccess);
    expect((await call("/api/admin/deletions?cursor=-1")).status).toBe(400);
  });
});

describe("管理画面の前提 /api/admin/context", () => {
  it("自分の権限と、成果の本文を読める設定か、保存日数を返す", async () => {
    await grant(PERMISSIONS.manageSharedOutcomesAccess);
    const body = await (await call("/api/admin/context")).json<AdminContext>();
    expect(body).toEqual({
      permissions: {
        readSharedOutcomes: false,
        readFeedback: false,
        manageAccess: true,
      },
      outcomeContent: true,
      retentionDays: 180,
    });
    const configured = await (
      await call("/api/admin/context", {
        ...env,
        ...{
          OUTCOME_RETENTION_DAYS: "30",
          OPERATOR_OUTCOME_ACCESS: "disabled",
        },
      })
    ).json<AdminContext>();
    expect(configured).toMatchObject({
      outcomeContent: false,
      retentionDays: 30,
    });
  });

  it("未ログインは401、権限の無い人にはすべて false を返す", async () => {
    expect(
      (
        await worker.fetch(
          new Request("https://api.test/api/admin/context"),
          env,
        )
      ).status,
    ).toBe(401);
    const body = await (await call("/api/admin/context")).json<AdminContext>();
    expect(body.permissions).toEqual({
      readSharedOutcomes: false,
      readFeedback: false,
      manageAccess: false,
    });
  });
});
