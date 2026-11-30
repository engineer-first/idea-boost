// 企業ごとの専用環境向けの設定（wrangler vars）が、サーバー側で効くことを確かめる。
// 設定の読み方は contracts/deployment-settings.spec.ts、手順は
// docs/operations/dedicated-environment.md。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "../contracts/access";
import { TOKEN_AUDIENCE } from "../contracts/session";
import type { SharedOutcomeSnapshot } from "../contracts/shared-outcomes";
import { signToken } from "../lib/session/token";
import worker from "./api-worker";
import { ProgressHistoryStorage } from "./room/progress-history";
import { SharedOutcomeStorage } from "./room/shared-outcome-storage";
import { createRoomAs, runInRoomDO, sessionCookieFor } from "./test-helpers";

const owner = {
  sub: "51111111-1111-4111-8111-111111111111",
  name: "Owner",
  email: "owner@example.co.jp",
};
const outsider = {
  sub: "52222222-2222-4222-8222-222222222222",
  name: "Outsider",
  email: "someone@other.example",
};
const guestId = "53333333-3333-4333-8333-333333333333";

function withSettings(vars: Record<string, string>): typeof env {
  return { ...env, ...vars };
}

async function guestCookie(sub = guestId): Promise<string> {
  const token = await signToken(
    { kind: "guest", sub, email: null },
    {
      secret: env.SESSION_SECRET,
      audience: TOKEN_AUDIENCE.session,
      expiresInSeconds: 600,
    },
  );
  return `idea_boost_session=${token}`;
}

async function syncRequest(
  assertion: Record<string, unknown>,
): Promise<Request> {
  const token = await signToken(assertion, {
    secret: env.SESSION_SECRET,
    audience: TOKEN_AUDIENCE.loginAssertion,
    expiresInSeconds: 60,
  });
  return new Request("https://api.test/api/auth/sync", {
    method: "POST",
    body: JSON.stringify({ assertion: token }),
  });
}

function get(path: string, cookie: string): Request {
  return new Request(`https://api.test${path}`, {
    headers: { Cookie: cookie },
  });
}

describe("OPERATOR_OUTCOME_ACCESS=disabled", () => {
  const disabled = withSettings({ OPERATOR_OUTCOME_ACCESS: "disabled" });

  it("閲覧権限を持つ運営者にも、共有成果の一覧・本文・進行記録を返さない", async () => {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO users(id,email,name) VALUES(?,?,?)",
    )
      .bind(owner.sub, owner.email, owner.name)
      .run();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO user_permissions(user_id,permission) VALUES(?,?)",
    )
      .bind(owner.sub, PERMISSIONS.readSharedOutcomes)
      .run();
    const cookie = await sessionCookieFor(owner);
    const room = await createRoomAs(owner);
    for (const path of [
      "/api/shared-outcomes",
      `/api/shared-outcomes/${room.roomId}`,
      `/api/shared-outcomes/${room.roomId}/history`,
    ]) {
      expect((await worker.fetch(get(path, cookie), env)).status, path).toBe(
        200,
      );
      const response = await worker.fetch(get(path, cookie), disabled);
      expect(response.status, path).toBe(404);
      expect(await response.json()).toMatchObject({
        reason: "operator_access_disabled",
      });
    }
  });

  it("意見の一覧は、成果の閲覧権限があっても成果へのリンクを出させない", async () => {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO users(id,email,name) VALUES(?,?,?)",
    )
      .bind(owner.sub, owner.email, owner.name)
      .run();
    for (const permission of [
      PERMISSIONS.readSharedOutcomes,
      PERMISSIONS.readFeedback,
    ])
      await env.DB.prepare(
        "INSERT OR IGNORE INTO user_permissions(user_id,permission) VALUES(?,?)",
      )
        .bind(owner.sub, permission)
        .run();
    const cookie = await sessionCookieFor(owner);
    const read = async (target: typeof env) =>
      (
        await (
          await worker.fetch(get("/api/feedback", cookie), target)
        ).json<{
          canReadOutcomes: boolean;
        }>()
      ).canReadOutcomes;
    expect(await read(env)).toBe(true);
    expect(await read(disabled)).toBe(false);
  });

  it("RoomDO は共有成果の本文を D1 へ写さず、既に写した本文も消す", async () => {
    const room = await createRoomAs(owner);
    const read = () =>
      env.DB.prepare(
        "SELECT snapshot_json, expires_at FROM shared_outcomes WHERE room_id=?",
      )
        .bind(room.roomId)
        .first<{ snapshot_json: string | null; expires_at: number }>();
    await runInRoomDO(room.roomId, async (_instance, state) => {
      const storage = new SharedOutcomeStorage(
        state,
        env.DB,
        async () => {},
        true,
      );
      await storage.writeSharedOutcomeProjection({
        phase: { phase: "writing" },
      } as unknown as SharedOutcomeSnapshot);
    });
    expect((await read())?.snapshot_json).not.toBeNull();
    await runInRoomDO(room.roomId, async (_instance, state) => {
      const storage = new SharedOutcomeStorage(
        state,
        env.DB,
        async () => {},
        false,
      );
      await storage.writeSharedOutcomeProjection({
        phase: { phase: "writing" },
      } as unknown as SharedOutcomeSnapshot);
    });
    const row = await read();
    // 期限・利用日時の行は、完了ルームの見返しと作成の公開判定に使うため残す。
    expect(row?.expires_at).toBeGreaterThan(Date.now());
    expect(row?.snapshot_json).toBeNull();
  });

  it("RoomDO は進行記録の本文を D1 へ写さず、既に写した本文も消す", async () => {
    const room = await createRoomAs(owner);
    await env.DB.prepare(
      "INSERT INTO progress_history_snapshots(room_id,record_id,snapshot_json,expires_at) VALUES(?,?,?,?)",
    )
      .bind(room.roomId, crypto.randomUUID(), "{}", Date.now() + 60_000)
      .run();
    await runInRoomDO(room.roomId, async (_instance, state) => {
      const storage = new ProgressHistoryStorage(
        state,
        env.DB,
        async () => {},
        false,
      );
      await storage.writeProjection(
        crypto.randomUUID(),
        JSON.stringify({ phase: { phase: "writing" } }),
        Date.now() + 60_000,
      );
    });
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM progress_history_snapshots WHERE room_id=?",
    )
      .bind(room.roomId)
      .first<{ count: number }>();
    expect(row?.count).toBe(0);
  });
});

describe("AI_FEATURES=disabled", () => {
  it("成果の AI（見返しの生成）を読み出しも生成も拒否する", async () => {
    const cookie = await sessionCookieFor(owner);
    const room = await createRoomAs(owner);
    const path = `/api/completed-rooms/${room.roomId}/reflection`;
    const disabled = withSettings({ AI_FEATURES: "disabled" });
    for (const method of ["GET", "POST"]) {
      const response = await worker.fetch(
        new Request(`https://api.test${path}`, {
          method,
          headers: { Cookie: cookie },
          body: method === "POST" ? "{}" : undefined,
        }),
        disabled,
      );
      expect(response.status, method).toBe(403);
      expect(await response.json()).toMatchObject({ reason: "ai_disabled" });
    }
  });
});

describe("ALLOWED_EMAIL_DOMAINS", () => {
  const restricted = withSettings({ ALLOWED_EMAIL_DOMAINS: "example.co.jp" });

  it("ログイン確定で、ゲストと許可外ドメインの Google アカウントを登録しない", async () => {
    const guest = await worker.fetch(
      await syncRequest({
        kind: "guest",
        userId: crypto.randomUUID(),
        displayName: "ゲスト",
      }),
      restricted,
    );
    expect(guest.status).toBe(403);
    const other = await worker.fetch(
      await syncRequest({
        kind: "google",
        googleSub: "google-outsider",
        email: outsider.email,
      }),
      restricted,
    );
    expect(other.status).toBe(403);
    const user = await env.DB.prepare("SELECT id FROM users WHERE email=?")
      .bind(outsider.email)
      .first();
    expect(user).toBeNull();
    const allowed = await worker.fetch(
      await syncRequest({
        kind: "google",
        googleSub: "google-allowed",
        email: "member@example.co.jp",
      }),
      restricted,
    );
    expect(allowed.status).toBe(200);
  });

  it("既にあるゲストや許可外ドメインのセッションでは、ルームの参加・作成・接続ができない", async () => {
    const room = await createRoomAs(owner);
    for (const cookie of [
      await guestCookie(),
      await sessionCookieFor(outsider),
    ]) {
      const join = await worker.fetch(
        new Request("https://api.test/api/rooms/join", {
          method: "POST",
          headers: { Cookie: cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ code: room.inviteCode }),
        }),
        restricted,
      );
      expect(join.status).toBe(403);
      expect(await join.json()).toMatchObject({ reason: "domain_not_allowed" });
      for (const path of [
        `/api/rooms/lookup?code=${room.inviteCode}`,
        `/api/rooms/${room.roomId}/ws`,
        "/api/completed-rooms",
      ]) {
        expect(
          (await worker.fetch(get(path, cookie), restricted)).status,
          path,
        ).toBe(403);
      }
    }
  });

  it("許可ドメインのアカウントは参加できる", async () => {
    const room = await createRoomAs(owner);
    const member = {
      sub: "54444444-4444-4444-8444-444444444444",
      name: "Member",
      email: "member2@Example.co.jp",
    };
    const response = await worker.fetch(
      new Request("https://api.test/api/rooms/join", {
        method: "POST",
        headers: {
          Cookie: await sessionCookieFor(member),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code: room.inviteCode }),
      }),
      restricted,
    );
    expect(response.status).toBe(200);
  });
});

describe("招待コードの試行回数", () => {
  // 回数の数え方は Cloudflare の Rate Limiting に任せ、ここではアカウントごとに数えることと、
  // 上限に当たった試行を照会・参加させずに 429 を返すことを確かめる。
  function limiterAllowing(allowed: number) {
    const counts = new Map<string, number>();
    return {
      counts,
      limiter: {
        async limit({ key }: { key: string }) {
          const count = (counts.get(key) ?? 0) + 1;
          counts.set(key, count);
          return { success: count <= allowed };
        },
      },
    };
  }

  it("同じアカウントの照会と参加を合わせて数え、上限を超えた試行には 429 を返す", async () => {
    const tester = {
      sub: "55555555-5555-4555-8555-555555555555",
      name: "Tester",
      email: "tester@example.co.jp",
    };
    const room = await createRoomAs(owner);
    const { counts, limiter } = limiterAllowing(2);
    const limited = { ...env, INVITE_CODE_RATE_LIMITER: limiter };
    const cookie = await sessionCookieFor(tester);
    const join = () =>
      worker.fetch(
        new Request("https://api.test/api/rooms/join", {
          method: "POST",
          headers: { Cookie: cookie, "Content-Type": "application/json" },
          body: JSON.stringify({ code: room.inviteCode }),
        }),
        limited,
      );
    expect(
      (
        await worker.fetch(
          get("/api/rooms/lookup?code=ZZZZZZ", cookie),
          limited,
        )
      ).status,
    ).toBe(404);
    expect((await join()).status).toBe(200);
    const rejected = await join();
    expect(rejected.status).toBe(429);
    expect(await rejected.json()).toMatchObject({ reason: "rate_limited" });
    expect(counts.get(tester.sub)).toBe(3);
    // 参加先の準備（別のルームからの移動）でも、招待コードの試行として数える。
    const prepare = await worker.fetch(
      new Request("https://api.test/api/room-participation/prepare", {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          target: { kind: "join", code: "ZZZZZZ" },
          expectedPrincipal: tester.sub,
        }),
      }),
      limited,
    );
    expect(prepare.status).toBe(429);
    expect(counts.get(tester.sub)).toBe(4);
    // 別のアカウントの試行回数には影響しない。
    expect(
      (
        await worker.fetch(
          get("/api/rooms/lookup?code=ZZZZZZ", await sessionCookieFor(owner)),
          limited,
        )
      ).status,
    ).toBe(404);
  });
});
