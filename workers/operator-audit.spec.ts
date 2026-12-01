// 運営の閲覧記録（監査ログ）。権限で全ルームの成果・意見を読めるため、
// 誰が・いつ・何を見たか／誰に権限を付けたかを残す。本文と検索語は残さない。
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { PERMISSIONS } from "../contracts/access";
import {
  OPERATOR_AUDIT_RETENTION_MS,
  type OperatorAuditList,
} from "../contracts/operator-audit";
import worker from "./api-worker";
import { deleteExpiredOperatorAudit } from "./operator-audit";
import { createRoomAs, runInRoomDO, sessionCookieFor } from "./test-helpers";

const operator = {
  sub: "33333333-3333-4333-8333-333333333333",
  email: "operator@test.invalid",
  name: "Operator",
};
const viewer = {
  sub: "44444444-4444-4444-8444-444444444444",
  email: "viewer@test.invalid",
  name: "Viewer",
};

async function call(
  path: string,
  user: typeof operator,
  method = "GET",
  body?: unknown,
) {
  return worker.fetch(
    new Request(`https://api.test${path}`, {
      method,
      headers: {
        Cookie: await sessionCookieFor(user),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
    env,
  );
}

async function grant(user: typeof operator, permission: string) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO user_permissions(user_id,permission) VALUES(?,?)",
  )
    .bind(user.sub, permission)
    .run();
}

type Row = {
  action: string;
  actor_user_id: string;
  actor_email: string | null;
  room_id: string | null;
  room_display_id: string | null;
  permission: string | null;
  target_user_id: string | null;
  target_email: string | null;
  created_at: number;
  expires_at: number;
};
async function rows(): Promise<Row[]> {
  return (
    await env.DB.prepare(
      "SELECT action,actor_user_id,actor_email,room_id,room_display_id,permission,target_user_id,target_email,created_at,expires_at FROM operator_audit_log ORDER BY id",
    ).all<Row>()
  ).results;
}

beforeEach(async () => {
  for (const user of [operator, viewer]) {
    await env.DB.prepare(
      "INSERT INTO users(id,email,name) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,name=excluded.name",
    )
      .bind(user.sub, user.email, user.name)
      .run();
    await env.DB.prepare("DELETE FROM user_permissions WHERE user_id=?")
      .bind(user.sub)
      .run();
  }
  await env.DB.prepare("DELETE FROM operator_audit_log").run();
});

describe("記録する操作", () => {
  it("成果の一覧・詳細・進行記録の閲覧を、閲覧者とルームと時刻つきで記録し、本文と検索語は残さない", async () => {
    await grant(operator, PERMISSIONS.readSharedOutcomes);
    const room = await createRoomAs(viewer);
    const before = Date.now();
    expect(
      (await call("/api/shared-outcomes?q=秘密の検索語", operator)).status,
    ).toBe(200);
    expect(
      (await call(`/api/shared-outcomes/${room.roomId}`, operator)).status,
    ).toBe(200);
    await call(`/api/shared-outcomes/${room.roomId}/history`, operator);

    const logged = await rows();
    // 共有成果の一覧・詳細と同じ表示 ID を残し、記録の画面で照らし合わせられるようにする。
    const displayId = await runInRoomDO(room.roomId, (_room, state) =>
      String(
        state.storage.sql
          .exec("SELECT display_id FROM shared_outcome_identity")
          .one().display_id,
      ),
    );
    expect(
      logged.map((row) => [row.action, row.room_id, row.room_display_id]),
    ).toEqual([
      ["shared_outcomes:list", null, null],
      ["shared_outcomes:read", room.roomId, displayId],
      ["progress_history:read", room.roomId, displayId],
    ]);
    await grant(operator, PERMISSIONS.manageSharedOutcomesAccess);
    const list = await (
      await call("/api/admin/audit", operator)
    ).json<OperatorAuditList>();
    expect(list.entries[0]).toMatchObject({
      roomId: room.roomId,
      roomDisplayId: displayId,
    });
    for (const row of logged) {
      expect(row.actor_user_id).toBe(operator.sub);
      expect(row.actor_email).toBe(operator.email);
      expect(row.created_at).toBeGreaterThanOrEqual(before);
      expect(row.expires_at - row.created_at).toBe(OPERATOR_AUDIT_RETENTION_MS);
    }
    expect(JSON.stringify(logged)).not.toContain("秘密の検索語");
    const columns = await env.DB.prepare(
      "PRAGMA table_info(operator_audit_log)",
    ).all<{ name: string }>();
    expect(columns.results.map((column) => column.name)).not.toEqual(
      expect.arrayContaining(["body"]),
    );
  });

  it("権限の付与と剥奪を、対象者と権限つきで記録する", async () => {
    await grant(operator, PERMISSIONS.manageSharedOutcomesAccess);
    expect(
      (
        await call("/api/admin/access", operator, "POST", {
          email: viewer.email,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          `/api/admin/access?permission=${encodeURIComponent(PERMISSIONS.readFeedback)}`,
          operator,
          "DELETE",
          { email: viewer.email },
        )
      ).status,
    ).toBe(200);
    expect(
      (await rows()).map((row) => [
        row.action,
        row.actor_user_id,
        row.permission,
        row.target_user_id,
        row.target_email,
      ]),
    ).toEqual([
      [
        "access:grant",
        operator.sub,
        PERMISSIONS.readSharedOutcomes,
        viewer.sub,
        viewer.email,
      ],
      [
        "access:revoke",
        operator.sub,
        PERMISSIONS.readFeedback,
        viewer.sub,
        viewer.email,
      ],
    ]);
  });

  it("意見の一覧の閲覧を記録する", async () => {
    await grant(operator, PERMISSIONS.readFeedback);
    expect((await call("/api/feedback", operator)).status).toBe(200);
    expect((await rows()).map((row) => row.action)).toEqual(["feedback:list"]);
  });

  it("権限が無く拒否された操作と、権限を使わない本人の操作は記録しない", async () => {
    expect((await call("/api/shared-outcomes", viewer)).status).toBe(403);
    expect((await call("/api/feedback", viewer)).status).toBe(403);
    expect(
      (
        await call("/api/admin/access", viewer, "POST", {
          email: operator.email,
        })
      ).status,
    ).toBe(403);
    await call("/api/completed-rooms", viewer);
    expect(await rows()).toEqual([]);
  });
});

describe("記録の一覧", () => {
  it("管理権限があれば新しい順に読め、読むだけの権限や権限なしは403になる", async () => {
    await grant(operator, PERMISSIONS.manageSharedOutcomesAccess);
    await grant(operator, PERMISSIONS.readFeedback);
    await call("/api/feedback", operator);
    await call("/api/admin/access", operator, "POST", { email: viewer.email });

    const response = await call("/api/admin/audit", operator);
    expect(response.status).toBe(200);
    const body = await response.json<OperatorAuditList>();
    expect(body.entries.map((entry) => entry.action)).toEqual([
      "access:grant",
      "feedback:list",
    ]);
    expect(body.entries[0]).toMatchObject({
      actorUserId: operator.sub,
      actorEmail: operator.email,
      targetEmail: viewer.email,
      permission: PERMISSIONS.readSharedOutcomes,
    });
    expect(body.nextCursor).toBeNull();

    await grant(viewer, PERMISSIONS.readSharedOutcomes);
    expect((await call("/api/admin/audit", viewer)).status).toBe(403);
  });
});

describe("保持期間", () => {
  it("期限を過ぎた記録だけを消す", async () => {
    await grant(operator, PERMISSIONS.readFeedback);
    await call("/api/feedback", operator);
    await env.DB.prepare(
      "INSERT INTO operator_audit_log(action,actor_user_id,created_at,expires_at) VALUES('feedback:list',?,?,?)",
    )
      .bind(operator.sub, 1, 2)
      .run();
    await deleteExpiredOperatorAudit(env.DB, Date.now());
    const remaining = await rows();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].expires_at).toBeGreaterThan(Date.now());
  });
});
