// 管理の口を公開の入口から分ける（ADR 0071）。
// 管理の Worker の入口（admitOperator）と、api-worker の管理用の入口（AdminApi）を確かめる。
import { env } from "cloudflare:workers";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOKEN_AUDIENCE, VerifiedSessionSchema } from "../contracts/session";
import { signToken, verifyToken } from "../lib/session/token";
import worker, { type ApiWorkerEnv, handleAdminApi } from "./api-worker";
import {
  type AdminGateEnv,
  admitOperator,
  verifyAccessJwt,
} from "./lib/admin-gate";
import { isClosedOnPublic } from "./lib/admin-surface";
import { getCookieValue } from "./lib/session";

const ADMIN_SECRET = "test-only-admin-session-secret-not-for-prod";
const operator = {
  id: "44444444-4444-4444-8444-444444444444",
  email: "operator@test.invalid",
  name: "運営",
};

async function sessionCookie(secret: string): Promise<string> {
  const token = await signToken(
    { kind: "account", sub: operator.id, email: operator.email },
    { secret, audience: TOKEN_AUDIENCE.session, expiresInSeconds: 600 },
  );
  return `idea_boost_session=${token}`;
}

beforeEach(async () => {
  await env.DB.prepare(
    "INSERT INTO users(id,email,name,google_sub) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING",
  )
    .bind(operator.id, operator.email, operator.name, "google-operator")
    .run();
});

describe("api-worker の管理用の入口（AdminApi）", () => {
  const adminEnv = { ...env, ADMIN_SESSION_SECRET: ADMIN_SECRET };
  const audit = async (cookie: string, target: ApiWorkerEnv = adminEnv) =>
    handleAdminApi(
      new Request("https://api-worker.internal/api/admin/audit", {
        headers: { Cookie: cookie },
      }),
      target,
    );

  it("管理のセッションは通し、権限は今までどおり D1 で確かめる", async () => {
    const response = await audit(await sessionCookie(ADMIN_SECRET));
    // ログインは通り、閲覧記録を見る権限が無いので 403。
    expect(response.status).toBe(403);
  });

  it("公開のセッションでは通らない", async () => {
    const response = await audit(await sessionCookie(env.SESSION_SECRET));
    expect(response.status).toBe(401);
  });

  it("管理のセッションは公開の入口で通らない", async () => {
    const response = await worker.fetch(
      new Request("https://api.test/api/admin/audit", {
        headers: { Cookie: await sessionCookie(ADMIN_SECRET) },
      }),
      env,
    );
    expect(response.status).toBe(401);
  });

  it("管理の API でない道は受けない", async () => {
    for (const [method, path] of [
      ["GET", "/api/rooms/lookup"],
      ["POST", "/api/feedback"],
      ["PUT", "/api/me/display-name"],
      ["GET", "/api/me/ai-connections"],
    ] as const) {
      const response = await handleAdminApi(
        new Request(`https://api-worker.internal${path}`, {
          method,
          headers: { Cookie: await sessionCookie(ADMIN_SECRET) },
        }),
        adminEnv,
      );
      expect(response.status, `${method} ${path}`).toBe(404);
    }
  });

  it("共通のヘッダーが読む本人の表示名は通す", async () => {
    const response = await handleAdminApi(
      new Request("https://api-worker.internal/api/me/display-name", {
        headers: { Cookie: await sessionCookie(ADMIN_SECRET) },
      }),
      adminEnv,
    );
    expect(response.status).toBe(200);
  });

  it("管理の秘密が無い環境では開けない", async () => {
    const response = await audit(await sessionCookie(ADMIN_SECRET), env);
    expect(response.status).toBe(503);
  });
});

describe("管理の Worker の入口（admitOperator）", () => {
  const gateEnv: AdminGateEnv = {
    DB: env.DB,
    SESSION_SECRET: ADMIN_SECRET,
    ACCESS_TEAM_DOMAIN: "https://team.test",
    ACCESS_AUD: "aud-test",
    PUBLIC_ORIGIN: "https://ideaboost.test",
  };
  // Access の JWT の署名検証は jose に任せ、ここでは受け取った値の扱いを確かめる。
  const verify = async (
    token: string,
    { teamDomain, aud }: { teamDomain: string; aud: string },
  ) =>
    teamDomain === "https://team.test" &&
    aud === "aud-test" &&
    token.startsWith("valid:")
      ? token.slice("valid:".length)
      : null;
  const admit = (path: string, init: RequestInit = {}, target = gateEnv) =>
    admitOperator(
      new Request(`https://admin.ideaboost.test${path}`, init),
      target,
      verify,
    );
  const asOperator = { "Cf-Access-Jwt-Assertion": `valid:${operator.email}` };

  it("Access の JWT が無い・確かめられない要求は止める", async () => {
    for (const headers of [
      {},
      { "Cf-Access-Jwt-Assertion": "forged" },
    ] as Record<string, string>[]) {
      const result = await admit("/admin", { headers });
      expect(result).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(403);
    }
  });

  it("設定が欠けていたら開けない", async () => {
    for (const key of [
      "SESSION_SECRET",
      "ACCESS_TEAM_DOMAIN",
      "ACCESS_AUD",
    ] as const) {
      const result = await admit(
        "/admin",
        { headers: asOperator },
        { ...gateEnv, [key]: undefined },
      );
      expect((result as Response).status, key).toBe(503);
    }
  });

  it("Access の本人を Google アカウントに引き当て、その人のセッションだけを渡す", async () => {
    const forged = await sessionCookie(env.SESSION_SECRET);
    const result = await admit("/admin/access", {
      headers: { ...asOperator, Cookie: `NEXT_LOCALE=ja; ${forged}` },
    });
    expect(result).toBeInstanceOf(Request);
    const cookie = (result as Request).headers.get("Cookie");
    expect(cookie).toContain("NEXT_LOCALE=ja");
    // ブラウザが送ったセッションは捨て、作り直した 1 つだけを渡す。
    expect(cookie?.match(/idea_boost_session=/g)).toHaveLength(1);
    const session = await verifyToken(
      getCookieValue(cookie, "idea_boost_session") ?? "",
      VerifiedSessionSchema,
      { secret: ADMIN_SECRET, audience: TOKEN_AUDIENCE.session },
    );
    expect(session).toMatchObject({
      kind: "account",
      sub: operator.id,
      email: operator.email,
    });
  });

  it("Idea Boost に Google ログインしていない人は通さない", async () => {
    const result = await admit("/admin", {
      headers: { "Cf-Access-Jwt-Assertion": "valid:stranger@test.invalid" },
    });
    expect((result as Response).status).toBe(403);
  });

  it("Access のメールの大文字小文字が違っても本人に引き当てる", async () => {
    const result = await admit("/admin", {
      headers: {
        "Cf-Access-Jwt-Assertion": `valid:${operator.email.toUpperCase()}`,
      },
    });
    expect(result).toBeInstanceOf(Request);
  });

  it("同じメールのゲストなど、Google アカウントでない利用者には引き当てない", async () => {
    await env.DB.prepare(
      "INSERT INTO users(id,email,name,google_sub) VALUES(?,?,?,NULL) ON CONFLICT(id) DO NOTHING",
    )
      .bind(
        "44444444-4444-4444-8444-444444444445",
        "no-google@test.invalid",
        "Google なし",
      )
      .run();
    const result = await admit("/admin", {
      headers: { "Cf-Access-Jwt-Assertion": "valid:no-google@test.invalid" },
    });
    expect((result as Response).status).toBe(403);
  });

  it("渡すセッションは 5 分で切れる", async () => {
    const result = (await admit("/admin", { headers: asOperator })) as Request;
    const token =
      getCookieValue(result.headers.get("Cookie"), "idea_boost_session") ?? "";
    const claims = JSON.parse(
      atob((token.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/")),
    );
    expect(claims.exp - claims.iat).toBe(300);
  });

  it("止める応答はキャッシュにも検索にも残さない", async () => {
    const result = (await admit("/admin")) as Response;
    expect(result.status).toBe(403);
    expect(result.headers.get("Cache-Control")).toBe("private, no-store");
    expect(result.headers.get("X-Robots-Tag")).toContain("noindex");
  });

  it("公開の側の行き先が無い環境では、管理の口でない画面を送り返さずに止める", async () => {
    const result = (await admit(
      "/rooms/abc",
      { headers: asOperator },
      { ...gateEnv, PUBLIC_ORIGIN: undefined },
    )) as Response;
    expect(result.status).toBe(404);
  });

  it("管理の口でない画面は公開の側へ送り返し、/ は管理の概要へ送る", async () => {
    const room = (await admit("/rooms/abc?x=1", {
      headers: asOperator,
    })) as Response;
    expect(room.status).toBe(302);
    expect(room.headers.get("Location")).toBe(
      "https://ideaboost.test/rooms/abc?x=1",
    );
    const top = (await admit("/", { headers: asOperator })) as Response;
    expect(top.headers.get("Location")).toBe(
      "https://admin.ideaboost.test/admin",
    );
    const post = (await admit("/api/rooms", {
      method: "POST",
      headers: { ...asOperator, Origin: "https://admin.ideaboost.test" },
    })) as Response;
    expect(post.status).toBe(404);
  });

  it("別のオリジンから来た書き込みは止める", async () => {
    const body = JSON.stringify({ email: "attacker@test.invalid" });
    for (const headers of [
      { Origin: "https://ideaboost.test" },
      { Origin: "https://evil.test", "Sec-Fetch-Site": "cross-site" },
      { "Sec-Fetch-Site": "same-site" },
      {},
    ] as Record<string, string>[]) {
      const result = await admit("/api/admin/access", {
        method: "POST",
        headers: { ...asOperator, "Content-Type": "text/plain", ...headers },
        body,
      });
      expect(result, JSON.stringify(headers)).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(403);
    }
    const sameOrigin = await admit("/api/admin/access", {
      method: "POST",
      headers: { ...asOperator, Origin: "https://admin.ideaboost.test" },
      body,
    });
    expect(sameOrigin).toBeInstanceOf(Request);
    // Origin の無いブラウザの要求は、同じ画面から来たと示すものだけを通す。
    const sameSiteHeader = await admit("/api/admin/access", {
      method: "POST",
      headers: { ...asOperator, "Sec-Fetch-Site": "same-origin" },
      body,
    });
    expect(sameSiteHeader).toBeInstanceOf(Request);
    // 別のオリジンなら、Sec-Fetch-Site が same-origin でも通さない。
    const mismatched = await admit("/api/admin/access", {
      method: "DELETE",
      headers: {
        ...asOperator,
        Origin: "https://ideaboost.test",
        "Sec-Fetch-Site": "same-origin",
      },
    });
    expect((mismatched as Response).status).toBe(403);
  });

  it("管理の口でない API は送り返さずに止める", async () => {
    for (const [method, path] of [
      ["GET", "/api/me/ai-connections"],
      // 読むだけを許している口への書き込み。
      ["PUT", "/api/me/display-name"],
      ["POST", "/api/feedback"],
      // 名前の前半だけが管理の口と同じ道。
      ["GET", "/api/shared-outcomes-export"],
      ["GET", "/api/administrators"],
    ] as const) {
      const result = (await admit(path, {
        method,
        headers: { ...asOperator, Origin: "https://admin.ideaboost.test" },
      })) as Response;
      expect(result.status, `${method} ${path}`).toBe(404);
    }
  });

  it("管理の画面・API・Next の資源は通す", async () => {
    for (const [method, path] of [
      ["GET", "/admin"],
      ["GET", "/shared-outcomes"],
      ["GET", "/feedback"],
      ["GET", "/api/admin/overview"],
      ["GET", "/api/me/display-name"],
      ["GET", "/api/shared-outcomes/abc"],
      ["GET", "/_next/data/x.json"],
    ] as const) {
      const result = await admit(path, { method, headers: asOperator });
      expect(result, `${method} ${path}`).toBeInstanceOf(Request);
    }
    for (const [method, path] of [
      ["DELETE", "/api/admin/rooms/abc/data"],
      ["POST", "/admin/access"],
    ] as const) {
      const result = await admit(path, {
        method,
        headers: { ...asOperator, Origin: "https://admin.ideaboost.test" },
      });
      expect(result, `${method} ${path}`).toBeInstanceOf(Request);
    }
  });
});

describe("Access の JWT の確かめ方（verifyAccessJwt）", () => {
  afterEach(() => vi.restoreAllMocks());

  it("組織の公開鍵で署名され、発行元と AUD が合う JWT だけからメールを読む", async () => {
    const teamDomain = "https://verify.team.test";
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      expect(String(input instanceof Request ? input.url : input)).toBe(
        `${teamDomain}/cdn-cgi/access/certs`,
      );
      return Response.json({ keys: [jwk] });
    });
    const sign = (
      claims: { iss: string; aud: string },
      key = privateKey,
      { expires = "5m", email = operator.email as unknown } = {},
    ) =>
      new SignJWT({ email })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setIssuer(claims.iss)
        .setAudience(claims.aud)
        .setIssuedAt()
        .setExpirationTime(expires)
        .sign(key);
    const target = { teamDomain, aud: "aud-1" };

    expect(
      await verifyAccessJwt(
        await sign({ iss: teamDomain, aud: "aud-1" }),
        target,
      ),
    ).toBe(operator.email);
    expect(
      await verifyAccessJwt(
        await sign({ iss: teamDomain, aud: "other-app" }),
        target,
      ),
    ).toBeNull();
    expect(
      await verifyAccessJwt(
        await sign({ iss: "https://evil.test", aud: "aud-1" }),
        target,
      ),
    ).toBeNull();
    const other = await generateKeyPair("RS256");
    expect(
      await verifyAccessJwt(
        await sign({ iss: teamDomain, aud: "aud-1" }, other.privateKey),
        target,
      ),
    ).toBeNull();
    const valid = { iss: teamDomain, aud: "aud-1" };
    expect(
      await verifyAccessJwt(
        await sign(valid, privateKey, { expires: "-5m" }),
        target,
      ),
    ).toBeNull();
    // サービス用の JWT など、メールの無いものは人として通さない。
    expect(
      await verifyAccessJwt(
        await sign(valid, privateKey, { email: null }),
        target,
      ),
    ).toBeNull();
  });
});

describe("公開の入口から管理の口を外す（ADMIN_ORIGIN）", () => {
  const ADMIN_ORIGIN = "https://admin.ideaboost.test";
  const publicEnv = { ...env, ADMIN_ORIGIN } as ApiWorkerEnv;
  const roomId = "66666666-6666-4666-8666-666666666666";
  const adminPaths = [
    ["GET", "/api/admin/audit"],
    ["GET", "/api/admin/overview?from=2026-12-01&to=2026-12-17"],
    ["GET", "/api/admin/context"],
    ["GET", "/api/admin/access"],
    ["POST", "/api/admin/access"],
    ["DELETE", `/api/admin/rooms/${roomId}/data`],
    ["GET", "/api/shared-outcomes"],
    ["GET", `/api/shared-outcomes/${roomId}`],
    ["GET", "/api/feedback"],
  ] as const;
  const call = async (method: string, path: string, target: ApiWorkerEnv) =>
    worker.fetch(
      new Request(`https://api.test${path}`, {
        method,
        headers: { Cookie: await sessionCookie(env.SESSION_SECRET) },
      }),
      target,
    );

  beforeEach(async () => {
    for (const permission of [
      "shared_outcomes:read",
      "shared_outcomes:manage_access",
      "feedback:read",
    ])
      await env.DB.prepare(
        "INSERT OR IGNORE INTO user_permissions(user_id,permission) VALUES(?,?)",
      )
        .bind(operator.id, permission)
        .run();
  });

  it("権限を持つ運営者の Cookie でも、管理の API は存在しない道として返す", async () => {
    for (const [method, path] of adminPaths) {
      const response = await call(method, path, publicEnv);
      expect(response.status, `${method} ${path}`).toBe(404);
      expect(await response.text()).not.toMatch(/permissions|entries|items/);
    }
  });

  it("利用者の道は変わらない", async () => {
    for (const path of ["/api/me/display-name", "/api/recent-rooms"]) {
      const response = await call("GET", path, publicEnv);
      expect(response.status, path).toBe(200);
    }
  });

  it("ADMIN_ORIGIN の無い環境（専用環境）は、今までどおり管理の API を返す", async () => {
    const response = await call("GET", "/api/admin/audit", env);
    expect(response.status).toBe(200);
  });

  it("管理用の入口（AdminApi）は、公開の入口を閉じても通る", async () => {
    const response = await handleAdminApi(
      new Request("https://api-worker.internal/api/admin/audit", {
        headers: { Cookie: await sessionCookie(ADMIN_SECRET) },
      }),
      { ...publicEnv, ADMIN_SESSION_SECRET: ADMIN_SECRET },
    );
    expect(response.status).toBe(200);
  });

  it("公開のアプリの Worker は、管理の画面と API を閉じ、利用者の道は通す", () => {
    for (const path of [
      "/admin",
      "/admin/access",
      "/admin/audit",
      "/admin/deletions",
      "/shared-outcomes",
      "/feedback",
      "/api/admin/overview",
      "/api/shared-outcomes/x",
      "/api/feedback",
    ])
      expect(isClosedOnPublic(path, ADMIN_ORIGIN), path).toBe(true);
    for (const path of [
      "/",
      "/home",
      "/rooms/x",
      "/completed-rooms",
      "/api/rooms/x/feedback",
      "/api/me/display-name",
      "/administrator",
    ])
      expect(isClosedOnPublic(path, ADMIN_ORIGIN), path).toBe(false);
    expect(isClosedOnPublic("/admin", undefined)).toBe(false);
    expect(isClosedOnPublic("/admin", "")).toBe(false);
  });
});
