import {
  AuthorizationError,
  type ConsentDescription,
  getOAuthApi,
  OAuthError,
  OAuthProvider,
  type OAuthProviderOptions,
} from "@cloudflare/workers-oauth-provider";
import { z } from "zod";
import {
  AI_CONNECTION_NAME_MAX,
  type AiConnection,
  type AiConnectionsResponse,
} from "../../contracts/ai-connections";
import {
  isEmailDomainAllowed,
  readDeploymentSettings,
} from "../../contracts/deployment-settings";
import type { VerifiedSession } from "../../contracts/session";
import { isDeletedAccount } from "../account-deletion";
import type { ApiWorkerEnv } from "../api-worker";
import { findUserIdentityById } from "../lib/db";
import { namedDurableObject } from "../lib/durable-object-location";
import { getSessionFromRequest } from "../lib/session";
import { accountStub } from "../room-participation-api";
import type { ConnectionState } from "./ai-request-tools";
import { handlePrdMcp } from "./prd-mcp-server";

/**
 * 参加者が自分の AI（Claude のカスタムコネクタなど）から Idea Boost につなぐ入口。
 * - /api/mcp: トークンを確かめてから MCP へ渡す
 * - /api/oauth/*・/.well-known/oauth-*: OAuth（許可の画面は Idea Boost のログインを使う）
 * つなげるのは Google でログインした人だけ。OAUTH_KV と MCP_RESOURCE の無い環境では、どれも無いものとして 404 にする。
 */
export const MCP_PATH = "/api/mcp";
const AUTHORIZE_PATH = "/api/oauth/authorize";

export function isMcpGatewayPath(pathname: string): boolean {
  return (
    pathname === MCP_PATH ||
    pathname.startsWith("/api/oauth/") ||
    pathname.startsWith("/.well-known/oauth-")
  );
}

/** つなぐ設定がそろった環境での、カスタムコネクタに貼る URL。 */
export function mcpConnectorUrl(env: ApiWorkerEnv): string | null {
  return env.OAUTH_KV && env.MCP_RESOURCE ? env.MCP_RESOURCE : null;
}

// connectedAt: 許可した時刻。外した後に、無効が行き渡る前の古いトークンで席に戻らせないために使う。
// 入れる前に許可したトークンには無い。
const PropsSchema = z.object({
  userId: z.string().min(1),
  connectedAt: z.number().optional(),
});

/** 30 日使わなければつなぎ直す。最後に使った時の記録も同じ長さで消す。 */
const REFRESH_TOKEN_IDLE_SECONDS = 30 * 24 * 60 * 60;
/** 許可した直後の AI を、KV の一覧に載るまで（最大 60 秒ほど）補う間。余裕をみて 5 分。 */
const RECENT_CONNECTION_MS = 5 * 60 * 1000;
/** 許可ごとの、最後にトークンを受け取った時刻。OAuth の記録（grant: など）と別の接頭辞に置く。 */
const lastUsedKey = (grantId: string) => `ib-last-used:${grantId}`;

function options(env: ApiWorkerEnv): OAuthProviderOptions<ApiWorkerEnv> {
  return {
    apiRoute: MCP_PATH,
    apiHandler: {
      async fetch(request, handlerEnv, ctx) {
        const props = PropsSchema.safeParse(
          (ctx as ExecutionContext & { props?: unknown }).props,
        );
        if (!props.success) return new Response(null, { status: 401 });
        const { userId, connectedAt = null } = props.data;
        // 許可した後に退会した・許可ドメインから外れたアカウントのトークンは使わせない。
        // 外した後は、消し切れずに残った許可のトークンも使わせない（revokeMcpGrants は KV の一覧に
        // 載った分しか消せない）。確かめられなければ通さず、やり直してもらう。
        const currentState = async (): Promise<ConnectionState> =>
          (await isAllowedAccount(handlerEnv, userId))
            ? connectionState(handlerEnv, userId, connectedAt)
            : "disconnected";
        const connection = await currentState();
        if (connection === "disconnected")
          return new Response(null, { status: 401 });
        if (connection === "unknown")
          return new Response(null, { status: 503 });
        return handlePrdMcp(
          request,
          handlerEnv,
          userId,
          (promise) => ctx.waitUntil(promise),
          connectedAt,
          () => currentState().catch(() => "unknown"),
        );
      },
    },
    defaultHandler: {
      async fetch(request, handlerEnv) {
        if (new URL(request.url).pathname !== AUTHORIZE_PATH)
          return new Response(null, { status: 404 });
        return authorize(request, handlerEnv as ApiWorkerEnv);
      },
    },
    authorizeEndpoint: AUTHORIZE_PATH,
    tokenEndpoint: "/api/oauth/token",
    clientRegistrationEndpoint: "/api/oauth/register",
    resourceMetadata: { resource: env.MCP_RESOURCE ?? "" },
    refreshTokenIdleTTL: REFRESH_TOKEN_IDLE_SECONDS,
    // トークンを渡すたび（最初の許可と、1 時間ごとの取り直し）に、最後に使った時を残す。
    // 「つながっています」の表示に使うだけで、失敗してもトークンは渡す。
    // 外した後に残った許可の取り直しは断る（invalid_grant にすると、その許可も消える）。
    async tokenExchangeCallback({ grantId, userId, props }) {
      const connectedAt = PropsSchema.safeParse(props).data?.connectedAt;
      if (
        (await connectionState(env, userId, connectedAt ?? null)) ===
        "disconnected"
      )
        throw new OAuthError("invalid_grant", {
          description: "The user has disconnected this client",
        });
      try {
        await env.OAUTH_KV?.put(lastUsedKey(grantId), String(Date.now()), {
          expirationTtl: REFRESH_TOKEN_IDLE_SECONDS,
        });
      } catch (error) {
        console.warn("[mcp] failed to record last use", error);
      }
    },
  };
}

/**
 * 退会した人がつないだ AI の許可（grant と、そのトークン）を消す。
 * 退会後のトークンは使うたびの確認で止まるが、本人の記録を残さないために消す。
 */
export async function revokeMcpGrants(
  env: ApiWorkerEnv,
  userId: string,
): Promise<void> {
  if (!mcpConnectorUrl(env)) return;
  const oauth = getOAuthApi(options(env), env);
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(userId, { cursor });
    for (const grant of page.items) {
      await oauth.revokeGrant(grant.id, userId);
      await env.OAUTH_KV?.delete(lastUsedKey(grant.id));
    }
    cursor = page.cursor;
  } while (cursor);
}

/**
 * 本人がつないだ AI をすべて外す。許可とトークンを無効にし、本人が今いるルームと、AI が席を作った
 * ルーム（招待コードで入ったものを含む）の AI の席も外す（席は付箋と票の印のために残る）。
 * 席の行は消さず持ち主も残すので、外した後につなぎ直して入り直せば同じ席に戻る。
 * 外した AI が受け取ったままの依頼は待ちに戻し、つなぎ直した AI が受け取れるようにする。
 */
export async function disconnectAi(
  env: ApiWorkerEnv,
  userId: string,
): Promise<"done" | "rooms-unknown"> {
  const account = accountStub(env, userId);
  // 先に外した時刻を残し、無効が行き渡る前の古いトークンでは席を作らせない。
  const seatRooms = await account.markAiDisconnected();
  const disconnectedAt = Date.now();
  await revokeMcpGrants(env, userId);
  const rooms = await account.currentRooms(userId);
  // 今いるルームと、AI が席を作ったルーム（招待コードで入ったものを含む）。
  const roomIds = new Set([
    ...(rooms ?? []).map(({ roomId }) => roomId),
    ...seatRooms,
  ]);
  // 1 つのルームで失敗しても残りは外し、やり直してもらう。
  const results = await Promise.allSettled(
    [...roomIds].map(async (roomId) => {
      const room = namedDurableObject(env.ROOM_DO, roomId);
      await room.detachAiSeat(userId);
      await room.returnDisconnectedAiRequests(userId, disconnectedAt);
    }),
  );
  // 今いるルームを確かめられなければ、覚えた分だけ外して、やり直してもらう。
  if (rooms === null) return "rooms-unknown";
  return results.every(({ status }) => status === "fulfilled")
    ? "done"
    : "rooms-unknown";
}

/**
 * 「自分の AI をつなぐ」ダイアログに出す、つなぐ先と、本人がつないだ AI。
 * AI の名前は登録のときに AI が名乗ったもの。許可・トークンの ID や値は返さない。
 */
export async function listAiConnections(
  env: ApiWorkerEnv,
  userId: string,
  sessionKind: "account" | "guest",
): Promise<AiConnectionsResponse> {
  const url = mcpConnectorUrl(env);
  if (!url) return { url: null, signInRequired: false, connections: [] };
  if (sessionKind !== "account")
    return { url, signInRequired: true, connections: [] };
  const oauth = getOAuthApi(options(env), env);
  // KV の許可の一覧は結果整合で、許可・外した直後は古いことがある（最大 60 秒ほど）。
  // 本人の AccountDO に残した外した時刻と、つなぐ先ごとの最後の許可で補う。読めなければ KV の一覧だけで出す。
  const view = await accountStub(env, userId)
    .aiConnectionView()
    .catch(() => null);
  const disconnectedAt = view?.disconnectedAt ?? null;
  const connectedAfterDisconnect = new Map(
    (view?.connections ?? [])
      .filter(
        ({ connectedAt }) =>
          disconnectedAt === null || connectedAt >= disconnectedAt,
      )
      .map(({ clientId, connectedAt }) => [clientId, connectedAt]),
  );
  const connections: AiConnection[] = [];
  const listedClients = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await oauth.listUserGrants(userId, { cursor });
    for (const grant of page.items) {
      // 外す前の許可（一覧に残っているだけのもの）は出さない。createdAt は秒なので、外した後に
      // 同じつなぐ先を許可した記録があり、この許可がその記録以後に作られたものなら残す。
      const recorded = connectedAfterDisconnect.get(grant.clientId);
      if (
        disconnectedAt !== null &&
        grant.createdAt * 1000 < disconnectedAt &&
        !(
          recorded !== undefined &&
          grant.createdAt >= Math.floor(recorded / 1000)
        )
      )
        continue;
      listedClients.add(grant.clientId);
      const [client, lastUsed] = await Promise.all([
        oauth.lookupClient(grant.clientId).catch(() => null),
        env.OAUTH_KV?.get(lastUsedKey(grant.id)),
      ]);
      const lastUsedAt = Number(lastUsed);
      connections.push({
        name:
          client?.clientName?.trim().slice(0, AI_CONNECTION_NAME_MAX) || "AI",
        connectedAt: Math.max(0, Math.trunc(grant.createdAt * 1000)),
        lastUsedAt:
          lastUsed && Number.isFinite(lastUsedAt)
            ? Math.max(0, Math.trunc(lastUsedAt))
            : null,
      });
    }
    cursor = page.cursor;
  } while (cursor);
  // 許可した直後で、まだ一覧に載っていない AI。
  const now = Date.now();
  for (const [clientId, connectedAt] of connectedAfterDisconnect) {
    if (listedClients.has(clientId)) continue;
    if (now - connectedAt >= RECENT_CONNECTION_MS) continue;
    const client = await oauth.lookupClient(clientId).catch(() => null);
    connections.push({
      name: client?.clientName?.trim().slice(0, AI_CONNECTION_NAME_MAX) || "AI",
      connectedAt,
      lastUsedAt: null,
    });
  }
  connections.sort(
    (a, b) => (b.lastUsedAt ?? b.connectedAt) - (a.lastUsedAt ?? a.connectedAt),
  );
  return { url, signInRequired: false, connections };
}

export async function handleMcpGateway(
  request: Request,
  env: ApiWorkerEnv,
  ctx: ExecutionContext | undefined,
): Promise<Response> {
  if (!mcpConnectorUrl(env) || !ctx) return new Response(null, { status: 404 });
  return new OAuthProvider(options(env)).fetch(request, env, ctx);
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * 許可のフォームを送った後に移ってよい先。ブラウザは form-action を送信後の転送先にも当てるので、
 * 許可・拒否の結果を返す AI の送り先（登録済みで検証済みの redirect_uri）の origin を足す。
 * 送り先は https かループバックの http だけ（独自スキームは allowPrivateUseRedirectUris を有効にしていないので来ない。有効にするならここを見直す）。
 */
function formActionSource(redirectUri: string): string {
  return new URL(redirectUri).origin;
}

function page(
  title: string,
  body: string,
  status = 200,
  headers?: Headers,
  formAction?: string,
) {
  const merged = new Headers(headers);
  merged.set("Content-Type", "text/html; charset=utf-8");
  merged.set("Cache-Control", "no-store");
  merged.set("X-Frame-Options", "DENY");
  merged.set(
    "Content-Security-Policy",
    `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${formAction ? ` ${formAction}` : ""}; frame-ancestors 'none'`,
  );
  return new Response(
    `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} | Idea Boost</title><style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.7;color:#0f172a}h1{font-size:1.25rem}.note{background:#fef3c7;padding:.75rem 1rem;border-radius:.75rem}button{min-height:2.75rem;padding:0 1.25rem;border-radius:.75rem;border:1px solid #cbd5e1;background:#fff;font:inherit;cursor:pointer}button[value=approve]{background:#1d4ed8;border-color:#1d4ed8;color:#fff}.actions{display:flex;gap:.75rem;margin-top:1.5rem}</style></head><body>${body}</body></html>`,
    { status, headers: merged },
  );
}

/**
 * 今もつなげるアカウントか。トークンは許可した時点の本人なので、使うたびに D1 の今の状態で確かめ直す。
 * Google のアカウント（メールがある）で、退会しておらず、許可ドメインの中にいること。
 */
async function isAllowedAccount(
  env: ApiWorkerEnv,
  userId: string,
): Promise<boolean> {
  const identity = await findUserIdentityById(env.DB, userId);
  if (!identity?.email || (await isDeletedAccount(env.DB, userId)))
    return false;
  const domains = readDeploymentSettings(env).allowedEmailDomains;
  return domains === null || isEmailDomainAllowed(domains, identity.email);
}

/** そのトークンの許可を、本人が後から外していないか。読めなければ unknown（外したことにはしない）。 */
async function connectionState(
  env: ApiWorkerEnv,
  userId: string,
  connectedAt: number | null,
): Promise<ConnectionState> {
  try {
    return (await accountStub(env, userId).aiConnectionAllowed(connectedAt))
      ? "connected"
      : "disconnected";
  } catch {
    return "unknown";
  }
}

/** 許可できる本人か。Google でログインした、許可された組織の、退会していない人だけ。 */
async function signedInAccount(
  request: Request,
  env: ApiWorkerEnv,
): Promise<VerifiedSession | "anonymous" | "refused"> {
  const session = await getSessionFromRequest(request, env.SESSION_SECRET);
  if (!session) return "anonymous";
  const domains = readDeploymentSettings(env).allowedEmailDomains;
  if (
    session.kind !== "account" ||
    (domains !== null && !isEmailDomainAllowed(domains, session.email)) ||
    (await isDeletedAccount(env.DB, session.sub))
  )
    return "refused";
  return session;
}

function consentPage(details: ConsentDescription, handle: string): string {
  const origin = details.clientDomain
    ? `<p>発行元：<strong>${escapeHtml(details.clientDomain)}</strong></p>`
    : "<p>この AI の名前は、AI が自分で名乗ったものです。</p>";
  return `<h1>${escapeHtml(details.clientName)} を Idea Boost につなぎますか？</h1>
${origin}
<p>許可すると、この AI はあなたとして、あなたが見られる成果を読み、PRD の下書きを書けます。頼むと、あなたのルームに AI として入り、テーマと盤面に共有された付箋を読み、付箋を書き、投票します。名前や、ほかの人の手元の付箋は読みません。</p>
<p>送り先：<strong>${escapeHtml(details.redirectHost)}</strong></p>
${details.redirectIsLoopback ? '<p class="note">送り先はこのパソコンの中のアプリです。いま自分でつなぎ始めたときだけ許可してください。</p>' : ""}
<form method="post">
<input type="hidden" name="handle" value="${escapeHtml(handle)}">
<div class="actions"><button name="decision" value="approve">許可する</button><button name="decision" value="deny">許可しない</button></div>
</form>`;
}

async function authorize(
  request: Request,
  env: ApiWorkerEnv,
): Promise<Response> {
  const account = await signedInAccount(request, env);
  if (account === "anonymous") {
    if (request.method !== "GET") return new Response(null, { status: 401 });
    const url = new URL(request.url);
    const login = new URL("/login", url.origin);
    login.searchParams.set("next", `${url.pathname}${url.search}`);
    return new Response(null, {
      status: 302,
      headers: { Location: `${login.pathname}${login.search}` },
    });
  }
  if (account === "refused")
    return page(
      "つなげません",
      "<h1>自分の AI につなげるのは、Google でログインした人だけです</h1><p>Idea Boost に Google でログインしてから、もう一度つないでください。</p>",
      403,
    );
  const oauth = getOAuthApi(options(env), env);
  try {
    if (request.method === "GET") {
      const parsed = await oauth.parseAuthRequest(request);
      const details = await oauth.describeConsent(parsed);
      const consent = await oauth.beginConsent(parsed);
      return page(
        "AI をつなぐ",
        consentPage(details, consent.handle),
        200,
        consent.headers,
        formActionSource(parsed.redirectUri),
      );
    }
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const form = await request.formData();
    const handle = String(form.get("handle") ?? "");
    if (form.get("decision") !== "approve") {
      const denied = await oauth.denyConsent(request, handle);
      denied.headers.set("Location", denied.redirectTo);
      return new Response(null, { status: 302, headers: denied.headers });
    }
    const approved = await oauth.approveConsent(request, handle);
    const connectedAt = Date.now();
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: account.sub,
      metadata: {},
      scope: approved.request.scope,
      props: { userId: account.sub, connectedAt },
    });
    // 表示のための補いなので、覚えられなくても許可は進める。
    await accountStub(env, account.sub)
      .recordAiConnection(approved.request.clientId, connectedAt)
      .catch((error) =>
        console.warn("[mcp] failed to record connection", error),
      );
    approved.headers.set("Location", redirectTo);
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (error) {
    if (!(error instanceof AuthorizationError)) throw error;
    if (error.redirectTo)
      return new Response(null, {
        status: 302,
        headers: { Location: error.redirectTo },
      });
    return page(
      "つなげません",
      `<h1>つなぐ手続きを続けられませんでした</h1><p>AI の画面から、もう一度つなぎ直してください。</p><p>${escapeHtml(error.description ?? "")}</p>`,
      400,
    );
  }
}
