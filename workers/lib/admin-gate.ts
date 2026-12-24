// 管理の Worker（admin.ideaboost.dev）の入口の確認（ADR 0071）。
// 手前の Cloudflare Access が通した要求だけを受け、Access の JWT を自分でも確かめる。
// 本人は JWT のメールで D1 の Google アカウントに引き当て、その人のセッションを
// この要求の中だけで作って Next と管理用の API へ渡す。ブラウザへは Set-Cookie しない。
import { createRemoteJWKSet, jwtVerify } from "jose";
import { TOKEN_AUDIENCE } from "../../contracts/session";
import { SESSION_COOKIE_NAME } from "../../contracts/session-cookie";
import { signToken } from "../../lib/session/token";
import { isAdminApiPath, isAdminPagePath } from "./admin-surface";

export type AdminGateEnv = {
  DB: D1Database;
  /** 管理の Worker だけの秘密。api-worker の ADMIN_SESSION_SECRET と同じ値。 */
  SESSION_SECRET?: string;
  /** 例: https://<team>.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN?: string;
  /** Access アプリの AUD タグ。 */
  ACCESS_AUD?: string;
  /** 管理の口でない画面を送り返す先。例: https://ideaboost.dev */
  PUBLIC_ORIGIN?: string;
};

/** Access の JWT を確かめ、本人のメールを返す。確かめられなければ null。 */
export type VerifyAccessJwt = (
  token: string,
  env: { teamDomain: string; aud: string },
) => Promise<string | null>;

// 管理のセッションは要求ごとに作り直すので短くてよい。
const SESSION_TTL_SECONDS = 5 * 60;
const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Content-Type": "text/plain; charset=utf-8",
  "X-Robots-Tag": "noindex, nofollow",
};

const jwksByTeam = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export const verifyAccessJwt: VerifyAccessJwt = async (
  token,
  { teamDomain, aud },
) => {
  let jwks = jwksByTeam.get(teamDomain);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
    jwksByTeam.set(teamDomain, jwks);
  }
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: teamDomain,
      audience: aud,
    });
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
};

function deny(status: number, message: string): Response {
  return new Response(message, { status, headers: PRIVATE_HEADERS });
}

function withSessionCookie(request: Request, token: string): Request {
  const others = (request.headers.get("Cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter(
      (part) => part !== "" && !part.startsWith(`${SESSION_COOKIE_NAME}=`),
    );
  const headers = new Headers(request.headers);
  headers.set(
    "Cookie",
    [...others, `${SESSION_COOKIE_NAME}=${token}`].join("; "),
  );
  return new Request(request, { headers });
}

/**
 * 通してよい要求なら、本人のセッションを載せた要求を返す。
 * 止める・送り返すときは応答を返す。
 */
export async function admitOperator(
  request: Request,
  env: AdminGateEnv,
  verify: VerifyAccessJwt = verifyAccessJwt,
): Promise<Request | Response> {
  const teamDomain = env.ACCESS_TEAM_DOMAIN;
  const aud = env.ACCESS_AUD;
  const secret = env.SESSION_SECRET;
  // 設定が欠けたら開けない。Access の手前の設定を外しても、ここで止まる。
  if (!teamDomain || !aud || !secret)
    return deny(503, "管理の認証設定が未完了です。");
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  const email = token ? await verify(token, { teamDomain, aud }) : null;
  if (!email) return deny(403, "Cloudflare Access の認証が必要です。");

  const url = new URL(request.url);
  // Access の Cookie は同じサイト（ideaboost.dev）や別のサイトからの要求にも付きうる。
  // 書き込みは、管理の画面そのものから来たものだけを通す（CSRF）。
  if (!["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("Origin");
    const sameOrigin = origin
      ? origin === url.origin
      : request.headers.get("Sec-Fetch-Site") === "same-origin";
    if (!sameOrigin) return deny(403, "別の画面からの操作は受け付けません。");
  }
  if (url.pathname === "/")
    return Response.redirect(new URL("/admin", url).toString(), 302);
  const allowed =
    isAdminPagePath(url.pathname) ||
    isAdminApiPath(url.pathname, request.method) ||
    url.pathname.startsWith("/_next/");
  if (!allowed) {
    // 管理の口でない画面（ルーム・トップなど）は公開の側で開く。API は送り返さない。
    if (
      env.PUBLIC_ORIGIN &&
      ["GET", "HEAD"].includes(request.method) &&
      !url.pathname.startsWith("/api/")
    )
      return Response.redirect(
        `${env.PUBLIC_ORIGIN}${url.pathname}${url.search}`,
        302,
      );
    return deny(404, "not found");
  }

  const user = await env.DB.prepare(
    "SELECT id, email, name FROM users WHERE lower(email) = lower(?) AND google_sub IS NOT NULL ORDER BY email = ? DESC, created_at, id LIMIT 1",
  )
    .bind(email, email)
    .first<{ id: string; email: string; name: string | null }>();
  if (!user)
    return deny(
      403,
      "このメールの Google アカウントは Idea Boost に登録されていません。先に Idea Boost へ Google ログインしてください。",
    );
  const session = await signToken(
    {
      kind: "account",
      sub: user.id,
      email: user.email,
      ...(user.name ? { name: user.name } : {}),
    },
    {
      secret,
      audience: TOKEN_AUDIENCE.session,
      expiresInSeconds: SESSION_TTL_SECONDS,
    },
  );
  return withSessionCookie(request, session);
}
