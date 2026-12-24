// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOM_ENTRY_MIN_SECONDS } from "@/contracts/room-entry";
import {
  TOKEN_AUDIENCE,
  type VerifiedSession,
  VerifiedSessionSchema,
} from "@/contracts/session";
import { SESSION_COOKIE_NAME } from "@/contracts/session-cookie";
import { SESSION_TTL_SECONDS } from "./cookie";
import { prepareRoomEntrySession } from "./room-entry-session";
import { verifyToken } from "./token";

const mocks = vi.hoisted(() => ({
  api: vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(),
  get: vi.fn(),
  set: vi.fn(),
}));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: mocks.get, set: mocks.set })),
}));

const NOW = 1_800_000_000;
const SECRET = "guest-refresh-test-secret-at-least-32-bytes";
const GUEST: VerifiedSession = {
  kind: "guest",
  sub: "11111111-1111-4111-8111-111111111111",
  email: null,
  exp: NOW + ROOM_ENTRY_MIN_SECONDS - 1,
};
const ACCOUNT: VerifiedSession = {
  ...GUEST,
  kind: "account",
  email: "hana@example.test",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("PREVIEW_ENABLED", "false");
  vi.resetAllMocks();
  mocks.api.mockResolvedValue(Response.json({ userId: GUEST.sub }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("入室前のセッション準備", () => {
  it.each([GUEST, ACCOUNT])(
    "$kindは残り5時間ちょうどなら本人をそのまま返しWorkerもCookieも変更しない",
    async (session) => {
      const user = { ...session, exp: NOW + ROOM_ENTRY_MIN_SECONDS };
      expect(await prepareRoomEntrySession(user, NOW)).toEqual({
        ok: true,
        user,
      });
      expect(mocks.api).not.toHaveBeenCalled();
      expect(mocks.set).not.toHaveBeenCalled();
    },
  );

  it("残り5時間−1秒なら同じゲストの7日Cookieを発行し更新後のexpを返す", async () => {
    expect(await prepareRoomEntrySession(GUEST, NOW)).toEqual({
      ok: true,
      user: { ...GUEST, exp: NOW + SESSION_TTL_SECONDS },
    });
    expect(mocks.api).toHaveBeenCalledOnce();
    expect(mocks.api).toHaveBeenCalledWith("/api/auth/guest/refresh", {
      method: "POST",
    });
    expect(mocks.set).toHaveBeenCalledOnce();
    const [name, token, options] = mocks.set.mock.calls[0];
    expect(name).toBe(SESSION_COOKIE_NAME);
    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });
    expect(
      await verifyToken(token, VerifiedSessionSchema, {
        secret: SECRET,
        audience: TOKEN_AUDIENCE.session,
      }),
    ).toEqual({ ...GUEST, exp: NOW + SESSION_TTL_SECONDS });
  });

  it("accountの残り5時間−1秒は同じ本人の7日Cookieへ更新する", async () => {
    expect(await prepareRoomEntrySession(ACCOUNT, NOW)).toEqual({
      ok: true,
      user: { ...ACCOUNT, exp: NOW + SESSION_TTL_SECONDS },
    });
    expect(mocks.api).toHaveBeenCalledWith("/api/auth/account/refresh", {
      method: "POST",
    });
    expect(mocks.set).toHaveBeenCalledOnce();
    expect(
      await verifyToken(mocks.set.mock.calls[0][1], VerifiedSessionSchema, {
        secret: SECRET,
        audience: TOKEN_AUDIENCE.session,
      }),
    ).toEqual({ ...ACCOUNT, exp: NOW + SESSION_TTL_SECONDS });
  });

  it.each(["guest", "account"] as const)(
    "%sの実期限切れは更新せず再ログインを求める",
    async (kind) => {
      expect(
        await prepareRoomEntrySession(
          { ...(kind === "guest" ? GUEST : ACCOUNT), exp: NOW },
          NOW,
        ),
      ).toEqual({ ok: false, reason: "reauth_required" });
      expect(mocks.api).not.toHaveBeenCalled();
      expect(mocks.set).not.toHaveBeenCalled();
    },
  );

  it.each(
    [GUEST, ACCOUNT].flatMap((user) =>
      [401, 403, 404, 409].map((status) => ({ user, status, kind: user.kind })),
    ),
  )(
    "$kindの更新APIが$statusなら拒否しCookieを書かない",
    async ({ user, status }) => {
      mocks.api.mockResolvedValue(new Response(null, { status }));
      expect(await prepareRoomEntrySession(user, NOW)).toEqual({
        ok: false,
        reason:
          user.kind === "account" && status === 401
            ? "reauth_required"
            : "identity_unavailable",
      });
      expect(mocks.set).not.toHaveBeenCalled();
    },
  );

  it("応答のuserIdが違えば本人確認不可を返しCookieを書かない", async () => {
    mocks.api.mockResolvedValue(
      Response.json({ userId: "22222222-2222-4222-8222-222222222222" }),
    );
    expect(await prepareRoomEntrySession(GUEST, NOW)).toEqual({
      ok: false,
      reason: "identity_unavailable",
    });
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it.each(["通信例外", "503", "不正JSON", "不正UUID", "余分なフィールド"])(
    "%sなら再試行を返しCookieを書かない",
    async (condition) => {
      if (condition === "通信例外")
        mocks.api.mockRejectedValue(new TypeError("offline"));
      else
        mocks.api.mockResolvedValue(
          condition === "503"
            ? new Response(null, { status: 503 })
            : condition === "不正JSON"
              ? new Response("<html>error</html>")
              : condition === "不正UUID"
                ? Response.json({ userId: "invalid" })
                : Response.json({
                    userId: GUEST.sub,
                    exp: NOW + SESSION_TTL_SECONDS,
                  }),
        );
      expect(await prepareRoomEntrySession(GUEST, NOW)).toEqual({
        ok: false,
        reason: "retry",
      });
      expect(mocks.set).not.toHaveBeenCalled();
    },
  );
});
