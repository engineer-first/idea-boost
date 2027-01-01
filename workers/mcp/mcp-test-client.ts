// テスト用：参加者が自分の AI を OAuth でつなぎ、MCP の道具を呼ぶ。本番のコードからは使わない。

import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect } from "vitest";
import worker from "../api-worker";
import { sessionCookieFor, type TestUser } from "../test-helpers";

const origin = "https://api.test";
const redirectUri = "https://claude.test/api/mcp/auth_callback";

function call(path: string, init: RequestInit = {}): Promise<Response> {
  return worker.fetch(
    new Request(`${origin}${path}`, { redirect: "manual", ...init }),
    env,
    createExecutionContext(),
  );
}
function base64url(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
function cookiesOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

export type AiTokens = { access: string; refresh: string; clientId: string };

function requestTokens(body: Record<string, string>): Promise<Response> {
  return call("/api/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...body, resource: `${origin}/api/mcp` }),
  });
}
async function readTokens(
  response: Response,
  clientId: string,
): Promise<AiTokens> {
  const body = (await response.json()) as {
    access_token: string;
    refresh_token: string;
  };
  return { access: body.access_token, refresh: body.refresh_token, clientId };
}

/** トークンを取り直す。断られたら null。 */
export async function refreshAiTokens(
  tokens: AiTokens,
): Promise<AiTokens | null> {
  const response = await requestTokens({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh,
    client_id: tokens.clientId,
  });
  return response.ok ? readTokens(response, tokens.clientId) : null;
}

/** 本人がログインした状態で許可し、アクセストークンを受け取る。 */
export async function connectAi(user: TestUser): Promise<string> {
  return (await connectAiTokens(user)).access;
}

/** 本人がログインした状態で許可し、アクセストークンと取り直しのトークンを受け取る。 */
export async function connectAiTokens(user: TestUser): Promise<AiTokens> {
  // つなげるのは D1 に Google のアカウントがある人だけ。ルームを作っていない人も登録しておく。
  await env.DB.prepare(
    "INSERT OR IGNORE INTO users (id, email, name) VALUES (?1, ?2, ?3)",
  )
    .bind(user.sub, user.email, user.name)
    .run();
  const registered = await call("/api/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Claude",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
    }),
  });
  expect(registered.status).toBe(201);
  const clientId = ((await registered.json()) as { client_id: string })
    .client_id;
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  const path = `/api/oauth/authorize?${new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state: "state-1",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: `${origin}/api/mcp`,
  })}`;
  const session = await sessionCookieFor(user);
  const consent = await call(path, { headers: { Cookie: session } });
  expect(consent.status).toBe(200);
  const handle = (await consent.text()).match(
    /name="handle" value="([^"]+)"/,
  )?.[1];
  const approved = await call(path, {
    method: "POST",
    headers: {
      Cookie: `${session}; ${cookiesOf(consent)}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Origin: origin,
    },
    body: new URLSearchParams({ handle: handle ?? "", decision: "approve" }),
  });
  expect(approved.status).toBe(302);
  const code = new URL(approved.headers.get("Location") ?? "").searchParams.get(
    "code",
  );
  const token = await requestTokens({
    grant_type: "authorization_code",
    code: code ?? "",
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: verifier,
  });
  expect(token.status).toBe(200);
  return readTokens(token, clientId);
}

let id = 0;
export async function mcpRpc(
  token: string,
  method: string,
  params?: unknown,
): Promise<{ result?: Record<string, unknown>; error?: { code: number } }> {
  const response = await call("/api/mcp", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });
  expect(response.status).toBe(200);
  return response.json();
}

export type ToolCallResult = {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content: { type: string; text: string }[];
};

export async function mcpTool(
  token: string,
  name: string,
  args: unknown,
): Promise<ToolCallResult> {
  const { result, error } = await mcpRpc(token, "tools/call", {
    name,
    arguments: args,
  });
  if (error)
    throw new Error(`${name} が失敗しました: ${JSON.stringify(error)}`);
  return result as ToolCallResult;
}
