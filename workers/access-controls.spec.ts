// 専用環境の設定（IP 許可リスト・招待コードの期限）が api-worker の入口で効くこと。
// 設定ごとに env を差し替えるため、createApiWorker の handler を直接呼ぶ。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createApiWorker } from "./api-worker";
import { ipDeniedResponse, rejectDisallowedIp } from "./lib/ip-allowlist";
import { createRoomAs, sessionCookieFor, type TestUser } from "./test-helpers";

const OWNER: TestUser = {
  sub: "a1c00000-0000-4000-8000-000000000001",
  email: "owner-access@example.test",
  name: "Owner",
};
const GUEST_USER: TestUser = {
  sub: "a1c00000-0000-4000-8000-000000000002",
  email: "joiner-access@example.test",
  name: "Joiner",
};

const worker = createApiWorker();

function withIp(url: string, ip: string | null, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (ip) headers.set("CF-Connecting-IP", ip);
  return new Request(url, { ...init, headers });
}

describe("IP 許可リスト", () => {
  const allowlisted = { ...env, IP_ALLOWLIST: "203.0.113.0/24" };

  it("設定が無ければ接続元に関わらず今のまま通す", async () => {
    const res = await worker.fetch(
      withIp("https://api.test/api/recent-rooms", "192.0.2.1", {
        headers: { Cookie: await sessionCookieFor(OWNER) },
      }),
      env,
    );
    expect(res.status).not.toBe(403);
  });

  it("許可外の接続元からの API は、理由が分かる日本語で 403 にする", async () => {
    const res = await worker.fetch(
      withIp("https://api.test/api/recent-rooms", "192.0.2.1", {
        headers: { Cookie: await sessionCookieFor(OWNER) },
      }),
      allowlisted,
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      reason: "ip_not_allowed",
      error: expect.stringContaining("許可されたネットワーク"),
    });
  });

  it("WebSocket の接続も、認証より前に接続元で止める", async () => {
    const res = await worker.fetch(
      withIp(
        "https://api.test/api/rooms/a1c00000-0000-4000-8000-0000000000ff/ws",
        "192.0.2.1",
        { headers: { Upgrade: "websocket" } },
      ),
      allowlisted,
    );
    expect(res.status).toBe(403);
  });

  it("接続元の無い呼び出し（アプリの Worker からのサービスバインディング）は止めない", async () => {
    // インターネットから届くリクエストには Cloudflare が必ず CF-Connecting-IP を付ける。
    // 付いていないのは、入口で接続元を確かめ済みのアプリの Worker（Next）からの内部呼び出し。
    const res = await worker.fetch(
      withIp("https://api.test/api/recent-rooms", null, {
        headers: { Cookie: await sessionCookieFor(OWNER) },
      }),
      allowlisted,
    );
    expect(res.status).toBe(200);
  });

  it("アプリの入口では、接続元が分からないリクエストを止める", () => {
    expect(
      rejectDisallowedIp(
        new Request("https://app.test/home"),
        allowlisted,
        "edge",
      )?.status,
    ).toBe(403);
    expect(
      rejectDisallowedIp(
        new Request("https://app.test/home"),
        allowlisted,
        "internal",
      ),
    ).toBeNull();
  });

  it("アプリの Worker からの呼び出しでも、接続元が分かるなら許可外は止める", () => {
    for (const entry of ["edge", "internal"] as const) {
      expect(
        rejectDisallowedIp(
          withIp("https://app.test/home", "192.0.2.1"),
          allowlisted,
          entry,
        )?.status,
        entry,
      ).toBe(403);
      expect(
        rejectDisallowedIp(
          withIp("https://app.test/home", "203.0.113.20"),
          allowlisted,
          entry,
        ),
        entry,
      ).toBeNull();
    }
  });

  it("利用者が書き換えられる X-Forwarded-For などに許可された IP を入れても通さない", () => {
    const forged = {
      "X-Forwarded-For": "203.0.113.20",
      "X-Real-IP": "203.0.113.20",
      "True-Client-IP": "203.0.113.20",
      Forwarded: "for=203.0.113.20",
    };
    expect(
      rejectDisallowedIp(
        withIp("https://app.test/home", "192.0.2.1", { headers: forged }),
        allowlisted,
        "edge",
      )?.status,
    ).toBe(403);
    // 接続元の分からない要求も、ほかのヘッダーで補って通さない。
    expect(
      rejectDisallowedIp(
        withIp("https://app.test/home", null, { headers: forged }),
        allowlisted,
        "edge",
      )?.status,
    ).toBe(403);
  });

  it("許可リストの書き間違いで読める範囲が無いときは、どの接続元も通さない", () => {
    expect(
      rejectDisallowedIp(
        withIp("https://app.test/home", "203.0.113.20"),
        { ...env, IP_ALLOWLIST: "203.0.113.0/33" },
        "edge",
      )?.status,
    ).toBe(403);
  });

  it("拒否の応答は、画面も API もキャッシュに残さない", async () => {
    for (const path of ["/home", "/api/recent-rooms"]) {
      const res = ipDeniedResponse(new Request(`https://app.test${path}`));
      expect(res.headers.get("Cache-Control"), path).toBe("no-store");
      expect(
        res.headers.get("Content-Type")?.startsWith("application/json"),
        path,
      ).toBe(path.startsWith("/api/"));
    }
  });

  it("許可された接続元は今のまま通す", async () => {
    const res = await worker.fetch(
      withIp("https://api.test/api/recent-rooms", "203.0.113.20", {
        headers: { Cookie: await sessionCookieFor(OWNER) },
      }),
      allowlisted,
    );
    expect(res.status).toBe(200);
  });

  it("疎通確認（/api/health）は本文を持たないため止めない", async () => {
    const res = await worker.fetch(
      withIp("https://api.test/api/health", "192.0.2.1"),
      allowlisted,
    );
    expect(res.status).toBe(200);
  });

  it("画面への拒否は、理由と相談先が分かる日本語の HTML にする", async () => {
    const res = ipDeniedResponse(
      new Request("https://app.test/home", {
        headers: { Accept: "text/html" },
      }),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("Content-Type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain('lang="ja"');
    expect(html).toContain("許可されたネットワーク");
    expect(html).toContain("管理者");
  });
});

describe("招待コードの期限", () => {
  async function lookup(code: string, user: TestUser, vars: object) {
    return worker.fetch(
      new Request(`https://api.test/api/rooms/lookup?code=${code}`, {
        headers: { Cookie: await sessionCookieFor(user) },
      }),
      { ...env, ...vars },
    );
  }
  async function join(code: string, user: TestUser, vars: object) {
    return worker.fetch(
      new Request("https://api.test/api/rooms/join", {
        method: "POST",
        headers: {
          Cookie: await sessionCookieFor(user),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code }),
      }),
      { ...env, ...vars },
    );
  }
  async function ageRoom(roomId: string, hours: number) {
    await env.DB.prepare(
      "UPDATE rooms SET created_at = datetime('now', ?) WHERE id = ?",
    )
      .bind(`-${hours} hours`, roomId)
      .run();
  }

  it("期限内なら照会も参加もできる", async () => {
    const room = await createRoomAs(OWNER);
    const vars = { INVITE_CODE_MAX_AGE_HOURS: "24" };
    expect((await lookup(room.inviteCode, GUEST_USER, vars)).status).toBe(200);
  });

  it("期限を過ぎた招待コードでは照会も参加もできず、期限切れと分かる", async () => {
    const owner: TestUser = {
      ...OWNER,
      sub: "a1c00000-0000-4000-8000-000000000011",
      email: "owner-expired@example.test",
    };
    const joiner: TestUser = {
      ...GUEST_USER,
      sub: "a1c00000-0000-4000-8000-000000000012",
      email: "joiner-expired@example.test",
    };
    const room = await createRoomAs(owner);
    await ageRoom(room.roomId, 25);
    const vars = { INVITE_CODE_MAX_AGE_HOURS: "24" };

    const looked = await lookup(room.inviteCode, joiner, vars);
    expect(looked.status).toBe(410);
    expect(await looked.json()).toMatchObject({ reason: "invite_expired" });

    const joined = await join(room.inviteCode, joiner, vars);
    expect(joined.status).toBe(410);
    expect(await joined.json()).toMatchObject({ reason: "invite_expired" });

    // 設定が無い環境では同じルームに今のまま入れる。
    expect((await lookup(room.inviteCode, joiner, {})).status).toBe(200);
  });
});
