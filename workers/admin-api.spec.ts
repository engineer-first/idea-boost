import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { PERMISSIONS, type Permission } from "../contracts/access";
import type { AdminOverview } from "../contracts/admin-overview";
import type { SharedOutcomeRecord } from "../contracts/shared-outcomes";
import { buildSharedOutcome } from "../contracts/shared-outcomes.fixture";
import { handleAdminExport, outcomesToCsv } from "./admin-api";
import worker from "./api-worker";
import { sessionCookieFor } from "./test-helpers";

const admin = {
  sub: "33333333-3333-4333-8333-333333333333",
  email: "admin@test.invalid",
  name: "Admin",
};
const DAY = 24 * 60 * 60 * 1000;
// 2026-03-02(月) 10:30 JST
const MONDAY_1030_JST = Date.parse("2026-03-02T10:30:00+09:00");

// 専用環境の設定は生成型に載らないため、env に値を足したものを渡す（deployment-settings.spec と同じ）。
function disabledEnv(): typeof env {
  return { ...env, ...{ OPERATOR_OUTCOME_ACCESS: "disabled" } };
}

async function call(path: string, user?: typeof admin) {
  return worker.fetch(
    new Request(`https://api.test${path}`, {
      headers: user ? { Cookie: await sessionCookieFor(user) } : {},
    }),
    env,
  );
}

async function grant(...permissions: Permission[]) {
  for (const permission of permissions)
    await env.DB.prepare(
      "INSERT OR IGNORE INTO user_permissions(user_id,permission) VALUES(?,?)",
    )
      .bind(admin.sub, permission)
      .run();
}

async function seedOutcome(
  record: SharedOutcomeRecord,
  visibility: "published" | "legacy" | "hidden" = "published",
) {
  await env.DB.prepare(
    "INSERT INTO shared_outcomes(room_id,last_used_at,expires_at,snapshot_json,creation_visibility) VALUES(?,?,?,?,?)",
  )
    .bind(
      record.roomId,
      record.lastUsedAt,
      record.expiresAt,
      record.snapshot ? JSON.stringify(record.snapshot) : null,
      visibility,
    )
    .run();
}

function decided(overrides: Partial<SharedOutcomeRecord>): SharedOutcomeRecord {
  const base = buildSharedOutcome();
  return buildSharedOutcome({
    roomId: crypto.randomUUID(),
    expiresAt: Date.now() + 60 * DAY,
    ...overrides,
    snapshot: {
      ...(base.snapshot as NonNullable<SharedOutcomeRecord["snapshot"]>),
      participantCount: overrides.participantCount ?? 4,
      decisions: [
        ...(base.snapshot?.decisions ?? []),
        {
          phase: 3,
          noteId: "n3",
          content: "予約状況を表示する",
          votes: { subjective: 3, objective: 2 },
        },
      ],
    },
  });
}

beforeEach(async () => {
  await env.DB.prepare(
    "INSERT INTO users(id,email,name) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
  )
    .bind(admin.sub, admin.email, admin.name)
    .run();
  await env.DB.prepare("DELETE FROM user_permissions WHERE user_id=?")
    .bind(admin.sub)
    .run();
  await env.DB.prepare("DELETE FROM shared_outcomes").run();
  await env.DB.prepare("DELETE FROM progress_history_snapshots").run();
  await env.DB.prepare("DELETE FROM feedback").run();
});

describe("管理画面の概要 /api/admin/overview", () => {
  it("未ログインを401にする", async () => {
    expect(
      (await call("/api/admin/overview?from=2026-03-01&to=2026-03-31")).status,
    ).toBe(401);
  });

  it("権限がない人には、自分の権限だけを返し、利用状況と意見の数は返さない", async () => {
    await seedOutcome(decided({ lastUsedAt: MONDAY_1030_JST }));
    const response = await call(
      "/api/admin/overview?from=2026-03-01&to=2026-03-31",
      admin,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      permissions: {
        readSharedOutcomes: false,
        readFeedback: false,
        manageAccess: false,
      },
      outcomeContent: true,
      usage: null,
      feedback: null,
    });
  });

  it("成果の閲覧権限があると、期間内の公開済みルームだけを数え、曜日と時間帯を日本時間で集計する", async () => {
    await grant(PERMISSIONS.readSharedOutcomes);
    const withHistory = decided({
      lastUsedAt: MONDAY_1030_JST + 3 * 60 * 60 * 1000,
      participantCount: 5,
      expiresAt: Date.now() + 5 * DAY,
    });
    await seedOutcome(withHistory);
    // 最初の進行記録（月曜 10:30）を、最終利用（13:30）より優先して時間帯に数える。
    for (const capturedAt of [
      MONDAY_1030_JST,
      MONDAY_1030_JST + 60 * 60 * 1000,
    ])
      await env.DB.prepare(
        "INSERT INTO progress_history_snapshots(room_id,record_id,snapshot_json,expires_at) VALUES(?,?,?,?)",
      )
        .bind(
          withHistory.roomId,
          crypto.randomUUID(),
          JSON.stringify({ ...withHistory.snapshot, capturedAt }),
          Date.now() + DAY,
        )
        .run();
    // 途中のルーム（3つ目の決定なし）。土曜 21:00 JST、参加人数は未記録。
    const partial = buildSharedOutcome({
      roomId: crypto.randomUUID(),
      lastUsedAt: Date.parse("2026-03-07T21:00:00+09:00"),
      expiresAt: Date.now() + 60 * DAY,
    });
    await seedOutcome({
      ...partial,
      snapshot: partial.snapshot && {
        ...partial.snapshot,
        participantCount: null,
      },
    });
    // 期間外・作成途中で非公開のルームは数えない。
    await seedOutcome(
      decided({ lastUsedAt: Date.parse("2026-04-01T09:00:00+09:00") }),
    );
    await seedOutcome(decided({ lastUsedAt: MONDAY_1030_JST }), "hidden");

    const response = await call(
      "/api/admin/overview?from=2026-03-01&to=2026-03-31",
      admin,
    );
    expect(response.status).toBe(200);
    const body = await response.json<AdminOverview>();
    expect(body.permissions.readSharedOutcomes).toBe(true);
    expect(body.feedback).toBeNull();
    expect(body.usage).toMatchObject({
      rooms: 2,
      decidedRooms: 1,
      participants: 5,
      roomsWithParticipants: 1,
      expiringSoon: 1,
    });
    expect(body.usage?.byWeekday).toEqual([0, 1, 0, 0, 0, 0, 1]);
    expect(body.usage?.byHour[10]).toBe(1);
    expect(body.usage?.byHour[13]).toBe(0);
    expect(body.usage?.byHour[21]).toBe(1);
  });

  it("展示のデモのルームは、利用の数にも期限の近い数にも入れない", async () => {
    await grant(PERMISSIONS.readSharedOutcomes);
    const normal = decided({
      lastUsedAt: MONDAY_1030_JST,
      expiresAt: Date.now() + 5 * DAY,
    });
    const demo = decided({
      lastUsedAt: MONDAY_1030_JST,
      expiresAt: Date.now() + 5 * DAY,
    });
    await seedOutcome(normal);
    await seedOutcome({
      ...demo,
      snapshot: demo.snapshot && { ...demo.snapshot, demo: true },
    });
    const body = await (
      await call("/api/admin/overview?from=2026-03-01&to=2026-03-31", admin)
    ).json<AdminOverview>();
    expect(body.usage).toMatchObject({
      rooms: 1,
      decidedRooms: 1,
      expiringSoon: 1,
    });
  });

  it("完了後に作られた続きのルームは、元のルームと別の利用として数えない", async () => {
    await grant(PERMISSIONS.readSharedOutcomes);
    const origin = decided({
      lastUsedAt: MONDAY_1030_JST,
      participantCount: 3,
      expiresAt: Date.now() + 5 * DAY,
    });
    await seedOutcome(origin);
    const continuation = buildSharedOutcome({
      roomId: crypto.randomUUID(),
      lastUsedAt: MONDAY_1030_JST + 60 * 60 * 1000,
      expiresAt: Date.now() + 5 * DAY,
    });
    await seedOutcome({
      ...continuation,
      snapshot: continuation.snapshot && {
        ...continuation.snapshot,
        participantCount: 1,
      },
    });
    await env.DB.prepare(
      "UPDATE shared_outcomes SET continuation_of=? WHERE room_id=?",
    )
      .bind(origin.roomId, continuation.roomId)
      .run();

    const body = await (
      await call("/api/admin/overview?from=2026-03-01&to=2026-03-31", admin)
    ).json<AdminOverview>();
    expect(body.usage).toMatchObject({
      rooms: 1,
      decidedRooms: 1,
      participants: 3,
      roomsWithParticipants: 1,
      expiringSoon: 1,
    });
    expect(body.usage?.byHour[11]).toBe(0);
  });

  it("運営が成果を読まない設定の環境では、本文を含まない件数と時間帯だけを数え、そのことを返す", async () => {
    await grant(PERMISSIONS.readSharedOutcomes);
    await seedOutcome({
      ...decided({ lastUsedAt: MONDAY_1030_JST }),
      snapshot: null,
    });
    const response = await worker.fetch(
      new Request(
        "https://api.test/api/admin/overview?from=2026-03-01&to=2026-03-31",
        { headers: { Cookie: await sessionCookieFor(admin) } },
      ),
      disabledEnv(),
    );
    const body = await response.json<AdminOverview>();
    expect(body.outcomeContent).toBe(false);
    expect(body.usage).toMatchObject({ rooms: 1 });
    expect(body.usage?.byHour[10]).toBe(1);
    const enabled = await (
      await call("/api/admin/overview?from=2026-03-01&to=2026-03-31", admin)
    ).json<AdminOverview>();
    expect(enabled.outcomeContent).toBe(true);
  });

  it("意見の閲覧権限があると、期間内の意見を種類ごとに数える", async () => {
    await grant(PERMISSIONS.readFeedback);
    const at = Date.parse("2026-03-10T12:00:00+09:00");
    for (const [kind, createdAt] of [
      ["bug", at],
      ["bug", at],
      ["good", at],
      ["want", Date.parse("2026-02-27T12:00:00+09:00")],
    ] as const)
      await env.DB.prepare(
        "INSERT INTO feedback(id,id_hash,room_id,target,kind,body,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)",
      )
        .bind(
          crypto.randomUUID(),
          crypto.randomUUID(),
          crypto.randomUUID(),
          "app",
          kind,
          "本文",
          createdAt,
          Date.now() + DAY,
        )
        .run();
    const body = await (
      await call("/api/admin/overview?from=2026-03-01&to=2026-03-31", admin)
    ).json<AdminOverview>();
    expect(body.usage).toBeNull();
    expect(body.feedback).toEqual({
      total: 3,
      byKind: { bug: 2, difficult: 0, unclear: 0, want: 0, good: 1 },
    });
  });

  it.each([
    "",
    "from=2026-03-01",
    "from=2026-03-31&to=2026-03-01",
    "from=2025-01-01&to=2026-03-01",
    "from=2026-02-30&to=2026-03-01",
  ])("不正な期間 %s を400にする", async (query) => {
    expect((await call(`/api/admin/overview?${query}`, admin)).status).toBe(
      400,
    );
  });
});

describe("成果の書き出し /api/admin/outcomes/export", () => {
  it("未ログインを401、成果の閲覧権限がない人を403にする", async () => {
    const path =
      "/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&format=csv";
    expect((await call(path)).status).toBe(401);
    await grant(
      PERMISSIONS.readFeedback,
      PERMISSIONS.manageSharedOutcomesAccess,
    );
    expect((await call(path, admin)).status).toBe(403);
  });

  function namespaceFor(records: SharedOutcomeRecord[]) {
    return {
      idFromName: (id: string) => id,
      get: (id: string) => ({
        getSharedOutcome: async () =>
          records.find((record) => record.roomId === id) ?? null,
      }),
    } as unknown as typeof env.ROOM_DO;
  }

  it("運営が成果を読まない設定の環境では、権限があっても404にする", async () => {
    await grant(PERMISSIONS.readSharedOutcomes);
    const response = await worker.fetch(
      new Request(
        "https://api.test/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&format=csv",
        { headers: { Cookie: await sessionCookieFor(admin) } },
      ),
      disabledEnv(),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      reason: "operator_access_disabled",
    });
  });

  it("書き出したルームごとに、運営の閲覧記録へ成果の閲覧として残す", async () => {
    const records = [
      decided({ lastUsedAt: MONDAY_1030_JST }),
      decided({ lastUsedAt: MONDAY_1030_JST + DAY }),
    ];
    for (const record of records) await seedOutcome(record);
    await env.DB.prepare("DELETE FROM operator_audit_log").run();
    const response = await handleAdminExport(
      new Request(
        "https://api.test/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&format=csv",
      ),
      { ...env, ROOM_DO: namespaceFor(records) },
      admin.sub,
    );
    expect(response.status).toBe(200);
    const logged = await env.DB.prepare(
      "SELECT action, actor_user_id, room_id, room_display_id FROM operator_audit_log ORDER BY room_id",
    ).all<{
      action: string;
      actor_user_id: string;
      room_id: string;
      room_display_id: string;
    }>();
    expect(logged.results).toEqual(
      records
        .map((record) => ({
          action: "shared_outcomes:read",
          actor_user_id: admin.sub,
          room_id: record.roomId,
          room_display_id: record.displayId,
        }))
        .sort((a, b) => a.room_id.localeCompare(b.room_id)),
    );
  });

  it("期間内の公開済み成果を、最終利用が新しい順に CSV で返す", async () => {
    const older = decided({
      name: "受付の改善",
      displayId: "R-OLD001",
      status: "confirmed",
      lastUsedAt: MONDAY_1030_JST,
    });
    const newer = buildSharedOutcome({
      roomId: crypto.randomUUID(),
      name: '=HYPERLINK("x") "引用"',
      displayId: "R-NEW002",
      lastUsedAt: MONDAY_1030_JST + DAY,
      expiresAt: Date.now() + 60 * DAY,
    });
    const outside = decided({
      lastUsedAt: Date.parse("2026-04-02T09:00:00+09:00"),
    });
    for (const record of [older, newer, outside]) await seedOutcome(record);
    const response = await handleAdminExport(
      new Request(
        "https://api.test/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&format=csv",
      ),
      { ...env, ROOM_DO: namespaceFor([older, newer, outside]) },
      admin.sub,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/csv");
    expect(response.headers.get("Content-Disposition")).toContain(
      "idea-boost-outcomes-2026-03-01_2026-03-31.csv",
    );
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    // Excel で文字化けしないよう、UTF-8 の BOM を先頭に付ける。
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    const lines = text.trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      "ルーム名,ID,状態,到達点,参加人数,最終利用,課題,問い,アイデア,閲覧期限",
    );
    // 数式として解釈される先頭文字は無効化し、引用符は二重にする。
    expect(lines[1]).toContain(`"'=HYPERLINK(""x"") ""引用"""`);
    expect(lines[1]).toContain("R-NEW002");
    expect(lines[2]).toContain("R-OLD001");
    expect(lines[2]).toContain("確定");
    expect(lines[2]).toContain("予約状況を表示する");
    expect(text).not.toContain(outside.roomId);
  });

  it("Markdown では決定内容と、除外していない共有付箋を段階ごとに並べる", async () => {
    const record = decided({ name: "受付の改善", lastUsedAt: MONDAY_1030_JST });
    await seedOutcome(record);
    const response = await handleAdminExport(
      new Request(
        "https://api.test/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&format=markdown",
      ),
      { ...env, ROOM_DO: namespaceFor([record]) },
      admin.sub,
    );
    expect(response.headers.get("Content-Type")).toContain("text/markdown");
    const text = await response.text();
    expect(text).toContain("## 受付の改善");
    expect(text).toContain("- 課題：待ち時間を減らす");
    expect(text).toContain("- アイデア：予約状況を表示する");
    expect(text).toContain("#### 課題");
    // 除外した付箋は共有付箋の一覧に出さない（決定内容としては出る）。
    expect(text.match(/予約状況を表示する/g)).toHaveLength(1);
  });

  it("件数が上限を超える期間は、内容を読まずに422で期間を分けるよう返す", async () => {
    const statements = Array.from({ length: 201 }, (_, index) =>
      env.DB.prepare(
        "INSERT INTO shared_outcomes(room_id,last_used_at,expires_at,creation_visibility) VALUES(?,?,?,'published')",
      ).bind(crypto.randomUUID(), MONDAY_1030_JST + index, Date.now() + DAY),
    );
    await env.DB.batch(statements);
    let called = 0;
    const namespace = {
      idFromName: (id: string) => id,
      get: () => {
        called += 1;
        return { getSharedOutcome: async () => null };
      },
    } as unknown as typeof env.ROOM_DO;
    const response = await handleAdminExport(
      new Request(
        "https://api.test/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&format=csv",
      ),
      { ...env, ROOM_DO: namespace },
      admin.sub,
    );
    expect(response.status).toBe(422);
    expect(called).toBe(0);
  });

  it.each(["format=pdf", "format="])(
    "不正な形式 %s を400にする",
    async (format) => {
      const response = await handleAdminExport(
        new Request(
          `https://api.test/api/admin/outcomes/export?from=2026-03-01&to=2026-03-31&${format}`,
        ),
        env,
        admin.sub,
      );
      expect(response.status).toBe(400);
    },
  );
});

describe("outcomesToCsv", () => {
  it("改行を含む決定内容をひとつのセルに収める", () => {
    const record = buildSharedOutcome({
      snapshot: {
        ...(buildSharedOutcome().snapshot as NonNullable<
          SharedOutcomeRecord["snapshot"]
        >),
        decisions: [
          {
            phase: 1,
            noteId: "n1",
            content: "一行目\n二行目",
            votes: { subjective: 0, objective: 0 },
          },
        ],
      },
    });
    expect(outcomesToCsv([record])).toContain('"一行目\n二行目"');
  });
});
