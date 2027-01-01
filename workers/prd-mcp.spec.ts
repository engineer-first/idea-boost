// 参加者が自分の AI から OAuth でつなぎ、本人が閲覧できる成果だけを読んで PRD の節を書けることを確かめる。

import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { AiConnectionsResponseSchema } from "../contracts/ai-connections";
import { AI_REQUEST_WORKING_MS } from "../contracts/ai-requests";
import { GRAPH_ROOT_ID, type GraphResponse } from "../contracts/outcome-graph";
import type { PrdResponse } from "../contracts/outcome-prd";
import { toTouchWire } from "../contracts/touch-screen";
import { touchPagesFixture } from "../contracts/touch-screen.fixture";
import worker, { type ApiWorkerEnv } from "./api-worker";
import { namedDurableObject } from "./lib/durable-object-location";
import { disconnectAi } from "./mcp/oauth-gateway";
import { handlePrdMcp } from "./mcp/prd-mcp-server";
import type { TakenAiRequest } from "./room/ai-requests";
import {
  connectRoomAs,
  createRoomAs,
  endTimerForTest,
  joinRoomAs,
  nextOfType,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "./test-helpers";

const origin = "https://api.test";
const host = {
  sub: "81111111-1111-4111-8111-111111111111",
  name: "Host",
  email: "host@test.invalid",
};
const guest = {
  sub: "82222222-2222-4222-8222-222222222222",
  name: "Guest",
  email: "guest@test.invalid",
};
const outsider = {
  sub: "83333333-3333-4333-8333-333333333333",
  name: "Other",
  email: "other@test.invalid",
};
const guestOnly: TestUser = {
  sub: "84444444-4444-4444-8444-444444444444",
  name: "Visitor",
  kind: "guest",
  email: null,
};
const redirectUri = "https://claude.test/api/mcp/auth_callback";

function call(
  path: string,
  init: RequestInit = {},
  bindings: Partial<ApiWorkerEnv> & Record<string, unknown> = {},
): Promise<Response> {
  return worker.fetch(
    new Request(`${origin}${path}`, { redirect: "manual", ...init }),
    { ...env, ...bindings },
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

async function register(
  clientName = "Claude",
  redirect = redirectUri,
): Promise<string> {
  const response = await call("/api/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: clientName,
      redirect_uris: [redirect],
      token_endpoint_auth_method: "none",
    }),
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { client_id: string }).client_id;
}
async function authorizeUrl(clientId: string, redirect = redirectUri) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirect,
    state: "state-1",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: `${origin}/api/mcp`,
  });
  return { path: `/api/oauth/authorize?${query}`, verifier };
}
/** 本人がログインした状態で許可し、アクセストークンを受け取る。 */
async function connect(user: TestUser, clientName = "Claude"): Promise<string> {
  const clientId = await register(clientName);
  const { path, verifier } = await authorizeUrl(clientId);
  const session = await sessionCookieFor(user);
  const consent = await call(path, { headers: { Cookie: session } });
  expect(consent.status).toBe(200);
  const html = await consent.text();
  const handle = html.match(/name="handle" value="([^"]+)"/)?.[1];
  expect(handle).toBeTruthy();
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
  const token = await call("/api/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: code ?? "",
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
      resource: `${origin}/api/mcp`,
    }),
  });
  expect(token.status).toBe(200);
  return ((await token.json()) as { access_token: string }).access_token;
}
let id = 0;
async function rpc(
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
async function tool(token: string, name: string, args: unknown) {
  const { result } = await rpc(token, "tools/call", {
    name,
    arguments: args,
  });
  return result as {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content: { type: string; text: string }[];
  };
}
async function complete(others: TestUser[] = []) {
  const room = await createRoomAs(host);
  for (const member of [guest, ...others])
    await joinRoomAs(member, room.inviteCode);
  await runInRoomDO(room.roomId, async (instance, state) => {
    await instance.setPhase({ kind: "step", phase: 3, step: 5 }, host.sub);
    for (const phase of [1, 2, 3])
      state.storage.sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?,?,?,?,?)",
        phase,
        crypto.randomUUID(),
        `決定${phase}`,
        host.sub,
        new Date().toISOString(),
      );
  });
  await endTimerForTest(room.roomId);
  const socket = await connectRoomAs(host, room.roomId);
  await socket.next();
  socket.ws.send(JSON.stringify({ type: "outcome:publish" }));
  expect(await socket.next()).toMatchObject({ type: "outcome:published" });
  // 閲覧者の索引（D1）は RoomDO の alarm で書く。
  await runInRoomDO(room.roomId, (instance) => instance.alarm());
  return { ...room, socket };
}

/** 成果から続きのキャンバスを開き、画面 2 枚（消した 1 枚を除く）と締め切った投資の結果を置く。 */
async function continueWithMaterials(roomId: string) {
  const continued = await call(`/api/completed-rooms/${roomId}/continue`, {
    method: "POST",
    headers: {
      Cookie: await sessionCookieFor(host),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expectedPrincipal: host.sub }),
  });
  const ready = (await continued.json()) as { roomId: string };
  const screen = crypto.randomUUID();
  const code = crypto.randomUUID();
  await runInRoomDO(ready.roomId, (_instance, state) => {
    const sql = state.storage.sql;
    const insert = (
      id: string,
      seq: number,
      kind: string,
      type: string,
      body: string,
      createdBy: string,
      deletedAt: number | null,
    ) =>
      sql.exec(
        "INSERT INTO board_images(id,seq,kind,x,y,width,height,content_type,body,created_by,created_at,deleted_at) VALUES(?,?,?,0,0,100,100,?,?,?,?,?)",
        id,
        seq,
        kind,
        type,
        new TextEncoder().encode(body),
        createdBy,
        Date.now(),
        deletedAt,
      );
    insert(screen, 1, "image", "image/png", "png", host.sub, null);
    // 貼った人（guest）の ID も AI へ渡さないことを確かめる。
    insert(code, 2, "code", "text/plain", "見出し: 返却する", guest.sub, null);
    insert(
      crypto.randomUUID(),
      3,
      "image",
      "image/png",
      "png",
      host.sub,
      Date.now(),
    );
    sql.exec(
      "INSERT INTO free_investment_result(id,result_json) VALUES(1,?)",
      JSON.stringify({
        presentationId: crypto.randomUUID(),
        budget: 20,
        closedAt: Date.now(),
        totals: [
          {
            turnIndex: 0,
            presenterUserId: guest.sub,
            name: "Guest",
            amount: 12,
            imageIds: [code],
          },
          {
            turnIndex: 1,
            presenterUserId: host.sub,
            name: "",
            amount: 3,
            imageIds: [screen],
          },
        ],
      }),
    );
  });
  return { continuationId: ready.roomId };
}

describe("自分の AI からつなぐ MCP", () => {
  it("つなぐ設定の無い環境では、MCP も OAuth の入口も無いものとして扱う", async () => {
    for (const path of [
      "/api/mcp",
      "/api/oauth/authorize",
      "/.well-known/oauth-authorization-server",
    ])
      expect(
        (await call(path, {}, { OAUTH_KV: undefined, MCP_RESOURCE: undefined }))
          .status,
      ).toBe(404);
  });

  it("トークンの無い呼び出しは401にし、つなぎ方の案内（資源のメタデータ）を示す", async () => {
    const response = await call("/api/mcp", { method: "POST" });
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toContain(
      "resource_metadata",
    );
    const metadata = await call(
      "/.well-known/oauth-protected-resource/api/mcp",
    );
    expect(metadata.status).toBe(200);
    expect(await metadata.json()).toMatchObject({
      resource: `${origin}/api/mcp`,
    });
  });

  it("ログインしていなければログインへ送り、ゲストには許可させない", async () => {
    const { path } = await authorizeUrl(await register());
    const anonymous = await call(path);
    expect(anonymous.status).toBe(302);
    const location = new URL(anonymous.headers.get("Location") ?? "", origin);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe(path);
    const visitor = await call(path, {
      headers: { Cookie: await sessionCookieFor(guestOnly) },
    });
    expect(visitor.status).toBe(403);
    expect(await visitor.text()).toContain("Google でログイン");
  });

  it("許可の画面に、つなぐ AI の名前と送り先を出し、断れば送り先へ拒否を返す", async () => {
    const { path } = await authorizeUrl(await register());
    const session = await sessionCookieFor(host);
    const consent = await call(path, { headers: { Cookie: session } });
    const html = await consent.text();
    expect(html).toContain("Claude");
    expect(html).toContain("claude.test");
    expect(consent.headers.get("Cache-Control")).toContain("no-store");
    const handle = html.match(/name="handle" value="([^"]+)"/)?.[1] ?? "";
    const denied = await call(path, {
      method: "POST",
      headers: {
        Cookie: `${session}; ${cookiesOf(consent)}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: origin,
      },
      body: new URLSearchParams({ handle, decision: "deny" }),
    });
    expect(denied.status).toBe(302);
    expect(denied.headers.get("Location")).toContain("error=access_denied");
  });

  it("許可の画面のフォームは、許可した後に AI の送り先（このパソコンの中のアプリを含む）へ移れる", async () => {
    // ブラウザは form-action を送信後の転送先にも当てる。'self' だけだと、許可しても AI へ戻れない。
    const loopback = "http://localhost:63466/callback";
    const { path } = await authorizeUrl(
      await register("Claude Code", loopback),
      loopback,
    );
    const session = await sessionCookieFor(host);
    const consent = await call(path, { headers: { Cookie: session } });
    const policy = consent.headers.get("Content-Security-Policy") ?? "";
    const formAction = policy
      .split(";")
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith("form-action"));
    expect(formAction?.split(" ")).toEqual([
      "form-action",
      "'self'",
      "http://localhost:63466",
    ]);

    // 送り先を確かめられなかった画面（つなげない人）は、自分の外へ送らせない。
    const visitor = await call(path, {
      headers: { Cookie: await sessionCookieFor(guestOnly) },
    });
    expect(visitor.headers.get("Content-Security-Policy")).toContain(
      "form-action 'self';",
    );
  });

  it("許可ドメインの外の人には許可させず、許可した後に絞られたり退会したりしたら使えなくする", async () => {
    const restricted = { ALLOWED_EMAIL_DOMAINS: "example.co.jp" };
    const { path } = await authorizeUrl(await register());
    expect(
      (
        await call(
          path,
          { headers: { Cookie: await sessionCookieFor(host) } },
          restricted,
        )
      ).status,
    ).toBe(403);
    const room = await complete();
    try {
      const token = await connect(guest);
      const mcp = (
        bindings: Partial<ApiWorkerEnv> & Record<string, unknown> = {},
      ) =>
        call(
          "/api/mcp",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
          },
          bindings,
        );
      expect((await mcp()).status).toBe(200);
      expect((await mcp(restricted)).status).toBe(401);
      await env.DB.prepare("UPDATE users SET deleted_at=? WHERE id=?")
        .bind(Date.now(), guest.sub)
        .run();
      expect((await mcp()).status).toBe(401);
    } finally {
      await env.DB.prepare("UPDATE users SET deleted_at=NULL WHERE id=?")
        .bind(guest.sub)
        .run();
      room.socket.close();
    }
  });

  it("退会したら、つないだ AI の許可も Idea Boost から消す", async () => {
    const leaver = {
      sub: crypto.randomUUID(),
      name: "Leaver",
      email: "leaver@test.invalid",
    };
    await createRoomAs(leaver);
    await connect(leaver);
    const kv = (env as ApiWorkerEnv).OAUTH_KV;
    if (!kv) throw new Error("テストには OAUTH_KV が要る");
    const grants = () => kv.list({ prefix: `grant:${leaver.sub}:` });
    expect((await grants()).keys).toHaveLength(1);
    const deleted = await call("/api/me/account", {
      method: "DELETE",
      headers: {
        Cookie: await sessionCookieFor(leaver),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expectedPrincipal: leaver.sub }),
    });
    expect(deleted.status).toBe(200);
    expect((await grants()).keys).toHaveLength(0);
  });

  it("許可の画面を開いたブラウザでなければ、許可の送信を受け付けない", async () => {
    const { path } = await authorizeUrl(await register());
    const session = await sessionCookieFor(host);
    const consent = await call(path, { headers: { Cookie: session } });
    const handle =
      (await consent.text()).match(/name="handle" value="([^"]+)"/)?.[1] ?? "";
    // 結び付けの Cookie の無い送信（別のサイトから送らせたもの）は、コードを渡さない。
    const forged = await call(path, {
      method: "POST",
      headers: {
        Cookie: session,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ handle, decision: "approve" }),
    });
    expect(forged.headers.get("Location") ?? "").not.toContain("code=");
  });

  it("AI が名乗った名前は、そのまま HTML として出さない", async () => {
    const { path } = await authorizeUrl(
      await register('<img src=x onerror="alert(1)">'),
    );
    const html = await (
      await call(path, { headers: { Cookie: await sessionCookieFor(host) } })
    ).text();
    expect(html).not.toContain("<img");
    expect(html).toContain("&#60;img src=x onerror=&#34;alert(1)&#34;&#62;");
  });

  it("本人が閲覧できる成果だけを読み、PRD の節を AI の版として書く", async () => {
    const room = await complete();
    await runInRoomDO(room.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE shared_outcome_identity SET room_name=? WHERE id=1",
        "学食の混雑を減らすには",
      );
    });
    try {
      const token = await connect(guest);
      const init = await rpc(token, "initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      });
      expect(init.result).toMatchObject({
        protocolVersion: "2025-06-18",
        capabilities: { tools: {} },
      });
      const tools = (await rpc(token, "tools/list")).result as {
        tools: { name: string }[];
      };
      expect(tools.tools.map((item) => item.name)).toEqual([
        "list_my_rooms",
        "get_prd_context",
        "save_prd_draft",
        "list_waiting_cards",
        "get_card_context",
        "submit_card_answer",
        "wait_for_my_requests",
        "answer_my_request",
        // 進行中のルームに参加者として入る道具（ai-participant.spec.ts）。
        "join_room",
        "read_room",
        "write_note",
        "vote",
      ]);
      const rooms = await tool(token, "list_my_rooms", {});
      expect(rooms.structuredContent?.rooms).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ roomId: room.roomId, idea: "決定3" }),
        ]),
      );
      // 画面の一覧に出すテーマは、つないだ AI へは渡さない。
      expect(JSON.stringify(rooms)).not.toContain("学食の混雑を減らすには");
      const context = await tool(token, "get_prd_context", {
        roomId: room.roomId,
      });
      expect(context.structuredContent).toMatchObject({
        outcome: { issue: "決定1", question: "決定2", idea: "決定3" },
      });
      const saved = await tool(token, "save_prd_draft", {
        roomId: room.roomId,
        section: "solution",
        revision: 0,
        body: "AI が書いた解決策",
      });
      expect(saved.isError).toBeFalsy();
      const read = (await (
        await call(`/api/completed-rooms/${room.roomId}/prd`, {
          headers: { Cookie: await sessionCookieFor(host) },
        })
      ).json()) as PrdResponse;
      expect(
        read.sections.find((section) => section.key === "solution"),
      ).toMatchObject({ body: "AI が書いた解決策", author: "ai" });
      const stale = await tool(token, "save_prd_draft", {
        roomId: room.roomId,
        section: "solution",
        revision: 0,
        body: "古い版で書いた解決策",
      });
      expect(stale.isError).toBe(true);
    } finally {
      room.socket.close();
    }
  });

  it("フリーボードの成果は、決めていない課題・問いを AI に渡さず、決めたアイデアと板の付箋を渡す", async () => {
    const room = await createRoomAs(host);
    await joinRoomAs(guest, room.inviteCode);
    const ideaId = crypto.randomUUID();
    await runInRoomDO(room.roomId, async (instance, state) => {
      const sql = state.storage.sql;
      sql.exec(
        "INSERT INTO board_mode(id, mode) VALUES(1, 'free') ON CONFLICT(id) DO UPDATE SET mode = excluded.mode",
      );
      await instance.setPhase({ kind: "step", phase: 3, step: 5 }, host.sub);
      const note = (id: string, content: string, excluded: number) =>
        sql.exec(
          "INSERT INTO notes(id,author_id,content,x,y,created_at,updated_at,visibility,phase,excluded) VALUES(?,?,?,10,20,'2026-12-07','2026-12-07','shared',3,?)",
          id,
          host.sub,
          content,
          excluded,
        );
      note(ideaId, "駅前で朝市を開く", 0);
      note(crypto.randomUUID(), "空き店舗を勉強部屋に", 0);
      note(crypto.randomUUID(), "外した案", 1);
      note(crypto.randomUUID(), "   ", 0);
      sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(3,?,'駅前で朝市を開く',?,?)",
        ideaId,
        host.sub,
        new Date().toISOString(),
      );
    });
    await endTimerForTest(room.roomId);
    const socket = await connectRoomAs(host, room.roomId);
    await socket.next();
    socket.ws.send(JSON.stringify({ type: "outcome:publish" }));
    expect(await socket.next()).toMatchObject({ type: "outcome:published" });
    await runInRoomDO(room.roomId, (instance) => instance.alarm());
    try {
      const expected = {
        idea: "駅前で朝市を開く",
        boardNotes: ["空き店舗を勉強部屋に"],
      };
      const token = await connect(host);
      const prd = await tool(token, "get_prd_context", { roomId: room.roomId });
      expect(prd.structuredContent?.outcome).toEqual(expected);
      const cookie = await sessionCookieFor(host);
      const placed = (await (
        await call(`/api/completed-rooms/${room.roomId}/graph`, {
          method: "POST",
          headers: { Cookie: cookie, "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            kind: "prompt",
            parents: [GRAPH_ROOT_ID],
            instruction: "誰の困りごとかを 3 行で",
            x: 0,
            y: 0,
          }),
        })
      ).json()) as GraphResponse;
      const card = await tool(token, "get_card_context", {
        roomId: room.roomId,
        cardId: placed.cards[0]?.id,
      });
      expect(card.structuredContent?.outcome).toEqual(expected);
      // AI が読む本文にも、空の課題・問いの項目を入れない。
      for (const result of [prd, card])
        expect(result.content[0]?.text).not.toMatch(/"issue"|"question"/);
    } finally {
      socket.close();
    }
  });

  it("アイデアから始めた成果も、通らなかった課題・問いを AI に渡さず、決めたアイデアと板の付箋を渡す", async () => {
    const room = await createRoomAs(host);
    await joinRoomAs(guest, room.inviteCode);
    const ideaId = crypto.randomUUID();
    await runInRoomDO(room.roomId, async (instance, state) => {
      const sql = state.storage.sql;
      sql.exec("INSERT INTO start_phase(id, phase) VALUES(1, 3)");
      await instance.setPhase({ kind: "step", phase: 3, step: 5 }, host.sub);
      const note = (id: string, content: string) =>
        sql.exec(
          "INSERT INTO notes(id,author_id,content,x,y,created_at,updated_at,visibility,phase,excluded) VALUES(?,?,?,10,20,'2026-12-08','2026-12-08','shared',3,0)",
          id,
          host.sub,
          content,
        );
      note(ideaId, "駅前で朝市を開く");
      note(crypto.randomUUID(), "空き店舗を勉強部屋に");
      sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(3,?,'駅前で朝市を開く',?,?)",
        ideaId,
        host.sub,
        new Date().toISOString(),
      );
    });
    await endTimerForTest(room.roomId);
    const socket = await connectRoomAs(host, room.roomId);
    await socket.next();
    socket.ws.send(JSON.stringify({ type: "outcome:publish" }));
    expect(await socket.next()).toMatchObject({ type: "outcome:published" });
    await runInRoomDO(room.roomId, (instance) => instance.alarm());
    try {
      const token = await connect(host);
      const prd = await tool(token, "get_prd_context", { roomId: room.roomId });
      expect(prd.structuredContent?.outcome).toEqual({
        idea: "駅前で朝市を開く",
        boardNotes: ["空き店舗を勉強部屋に"],
      });
    } finally {
      socket.close();
    }
  });

  it("続きのキャンバスがあれば、盤面の画面の番号・コードの要約と投資の合計を名前なしで AI に渡し、画面と流れの節も読み書きできる", async () => {
    const room = await complete();
    try {
      await continueWithMaterials(room.roomId);
      const token = await connect(host);
      const context = await tool(token, "get_prd_context", {
        roomId: room.roomId,
      });
      expect(context.structuredContent).toMatchObject({
        board: {
          screens: [
            { number: 1, kind: "image" },
            { number: 2, kind: "code", summary: "見出し: 返却する" },
          ],
          investment: {
            budget: 20,
            totals: [
              { order: 1, screens: [2], amount: 12 },
              { order: 2, screens: [1], amount: 3 },
            ],
          },
        },
      });
      // 画面の持ち主・発表した人の名前と ID は渡さない。
      const text = context.content[0]?.text ?? "";
      expect(text).not.toContain("Guest");
      expect(text).not.toContain(guest.sub);
      const keys = (
        (context.structuredContent?.sections ?? []) as { key: string }[]
      ).map((section) => section.key);
      expect(keys.slice(2, 4)).toEqual(["solution", "screens"]);
      const saved = await tool(token, "save_prd_draft", {
        roomId: room.roomId,
        section: "screens",
        revision: 0,
        body: "画面 2 から始める",
      });
      expect(saved.isError).toBeFalsy();
    } finally {
      room.socket.close();
    }
  });

  it("続きのルームが閉じた・別の成果の続きになっている・閲覧者から外れたときは、盤面の材料を返さない", async () => {
    for (const breakIt of ["closed", "other-origin", "removed"] as const) {
      const room = await complete();
      try {
        const { continuationId } = await continueWithMaterials(room.roomId);
        if (breakIt === "removed")
          await runInRoomDO(room.roomId, (_instance, state) => {
            state.storage.sql.exec(
              "UPDATE completed_room SET viewers_json=? WHERE id=1",
              JSON.stringify([guest.sub]),
            );
          });
        else
          await runInRoomDO(continuationId, (_instance, state) => {
            if (breakIt === "closed")
              state.storage.sql.exec(
                "UPDATE room_state SET outcome_published=1 WHERE id=1",
              );
            else
              state.storage.sql.exec(
                "UPDATE room_continuation SET origin_room_id=?",
                crypto.randomUUID(),
              );
          });
        const token = await connect(host);
        const context = await tool(token, "get_prd_context", {
          roomId: room.roomId,
        });
        if (breakIt === "removed") expect(context.isError).toBe(true);
        else expect(context.structuredContent).not.toHaveProperty("board");
        expect(context.content[0]?.text ?? "").not.toContain("返却する");
      } finally {
        room.socket.close();
      }
    }
  });

  it("続きのキャンバスが無い成果では、盤面の材料を返さない", async () => {
    const room = await complete();
    try {
      const token = await connect(host);
      const context = await tool(token, "get_prd_context", {
        roomId: room.roomId,
      });
      expect(context.structuredContent).not.toHaveProperty("board");
    } finally {
      room.socket.close();
    }
  });

  it("グラフで実行を待つカードの経路を読み、回答を 1 度だけ入れる", async () => {
    const room = await complete();
    try {
      const cookie = await sessionCookieFor(host);
      const placed = (await (
        await call(`/api/completed-rooms/${room.roomId}/graph`, {
          method: "POST",
          headers: { Cookie: cookie, "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create",
            kind: "prompt",
            parents: [GRAPH_ROOT_ID],
            instruction: "誰の困りごとかを 3 行で",
            x: 0,
            y: 0,
          }),
        })
      ).json()) as GraphResponse;
      const card = placed.cards[0];
      // ほかの閲覧者の AI には、待ち一覧にも出さず、答えさせない。
      const other = await connect(guest);
      expect(
        (await tool(other, "list_waiting_cards", { roomId: room.roomId }))
          .structuredContent?.cards,
      ).toEqual([]);
      const stolen = await tool(other, "submit_card_answer", {
        roomId: room.roomId,
        cardId: card?.id,
        answer: "横取り",
      });
      expect(stolen.isError).toBe(true);
      const token = await connect(host);
      const waiting = await tool(token, "list_waiting_cards", {
        roomId: room.roomId,
      });
      expect(waiting.structuredContent?.cards).toEqual([
        expect.objectContaining({
          id: card?.id,
          instruction: "誰の困りごとかを 3 行で",
          mine: true,
        }),
      ]);
      const context = await tool(token, "get_card_context", {
        roomId: room.roomId,
        cardId: card?.id,
      });
      expect(context.structuredContent).toMatchObject({
        outcome: { issue: "決定1", question: "決定2", idea: "決定3" },
        path: [],
        card: { id: card?.id, instruction: "誰の困りごとかを 3 行で" },
      });
      const submitted = await tool(token, "submit_card_answer", {
        roomId: room.roomId,
        cardId: card?.id,
        answer: "1・2 年生。空きコマに一人。",
        model: "claude-test",
      });
      expect(submitted.isError).toBeFalsy();
      const again = await tool(token, "submit_card_answer", {
        roomId: room.roomId,
        cardId: card?.id,
        answer: "書き換え",
      });
      expect(again.isError).toBe(true);
      const read = (await (
        await call(`/api/completed-rooms/${room.roomId}/graph`, {
          headers: { Cookie: await sessionCookieFor(guest) },
        })
      ).json()) as GraphResponse;
      expect(read.cards[0]?.answer).toMatchObject({
        body: "1・2 年生。空きコマに一人。",
        model: "claude-test",
        mine: false,
      });
      expect(
        (await tool(token, "list_waiting_cards", { roomId: room.roomId }))
          .structuredContent?.cards,
      ).toEqual([]);
    } finally {
      room.socket.close();
    }
  });

  it("閲覧できない成果は、ある成果と同じく見つからないと返し、書かせない", async () => {
    const room = await complete();
    // 部外者も Idea Boost のアカウントは持っている（自分のルームを作ったことがある）。
    await createRoomAs(outsider);
    try {
      const token = await connect(outsider);
      expect(
        (await tool(token, "list_my_rooms", {})).structuredContent?.rooms,
      ).toEqual([]);
      for (const [name, args] of [
        ["get_prd_context", { roomId: room.roomId }],
        [
          "save_prd_draft",
          { roomId: room.roomId, section: "problem", revision: 0, body: "x" },
        ],
        ["get_prd_context", { roomId: crypto.randomUUID() }],
        ["list_waiting_cards", { roomId: room.roomId }],
        [
          "get_card_context",
          { roomId: room.roomId, cardId: crypto.randomUUID() },
        ],
        [
          "submit_card_answer",
          { roomId: room.roomId, cardId: crypto.randomUUID(), answer: "x" },
        ],
      ] as const) {
        const result = await tool(token, name, args);
        expect(result.isError).toBe(true);
        expect(result.content[0].text).toContain("見つかりません");
      }
      const unknown = await rpc(token, "tools/call", {
        name: "delete_everything",
        arguments: {},
      });
      expect(unknown.error?.code).toBe(-32602);
    } finally {
      room.socket.close();
    }
  });

  it("成果の PRD を開いた Google の参加者にはつなぐ先を、ゲストにはログインすればつなげることを返す", async () => {
    const room = await complete([guestOnly]);
    try {
      const path = `/api/completed-rooms/${room.roomId}/prd`;
      const read = async (
        bindings: Partial<ApiWorkerEnv> & Record<string, unknown> = {},
        user: TestUser = guest,
      ) =>
        (await (
          await call(
            path,
            { headers: { Cookie: await sessionCookieFor(user) } },
            bindings,
          )
        ).json()) as PrdResponse;
      expect((await read()).connector).toEqual({ url: `${origin}/api/mcp` });
      expect((await read({}, guestOnly)).connector).toEqual({
        url: `${origin}/api/mcp`,
        signInRequired: true,
      });
      expect(
        (await read({ OAUTH_KV: undefined, MCP_RESOURCE: undefined }))
          .connector,
      ).toBeNull();
    } finally {
      room.socket.close();
    }
  });

  describe("つないだ AI の一覧", () => {
    async function connections(
      user: TestUser,
      bindings: Partial<ApiWorkerEnv> & Record<string, unknown> = {},
    ) {
      const response = await call(
        "/api/me/ai-connections",
        { headers: { Cookie: await sessionCookieFor(user) } },
        bindings,
      );
      expect(response.status).toBe(200);
      return AiConnectionsResponseSchema.parse(await response.json());
    }

    it("Google の人には、つなぐ先と、許可した AI の名前・つないだ日・最後に使った日を返す", async () => {
      const person = {
        sub: crypto.randomUUID(),
        name: "Person",
        email: "person@test.invalid",
      };
      await createRoomAs(person);
      expect(await connections(person)).toEqual({
        url: `${origin}/api/mcp`,
        signInRequired: false,
        connections: [],
      });
      // 許可の時刻は秒単位で残る。
      const before = Math.floor(Date.now() / 1000) * 1000;
      await connect(person, "Claude");
      await connect(person, "Cursor");
      const result = await connections(person);
      expect(result.connections.map((c) => c.name).sort()).toEqual([
        "Claude",
        "Cursor",
      ]);
      for (const connection of result.connections) {
        expect(connection.connectedAt).toBeGreaterThanOrEqual(before);
        // トークンを受け取った時を、最後に使った時として残す。
        expect(connection.lastUsedAt).toBeGreaterThanOrEqual(before);
      }
      // 鍵やトークンの値は返さない。
      expect(JSON.stringify(result)).not.toMatch(/token|secret|grant/i);
      // ほかの人がつないだ AI は、自分の一覧に出ない。
      const other = {
        sub: crypto.randomUUID(),
        name: "Other",
        email: "other-person@test.invalid",
      };
      await createRoomAs(other);
      expect((await connections(other)).connections).toEqual([]);
    });

    it("ゲストにはログインすればつなげることを返し、つなぐ設定の無い環境ではつなぐ先を返さない", async () => {
      expect(await connections(guestOnly)).toEqual({
        url: `${origin}/api/mcp`,
        signInRequired: true,
        connections: [],
      });
      expect(
        await connections(host, {
          OAUTH_KV: undefined,
          MCP_RESOURCE: undefined,
        }),
      ).toEqual({ url: null, signInRequired: false, connections: [] });
    });
  });
});

/** 待ち受けの道具の応答（SSE か JSON）から、結果を取り出す。途中の進み具合の通知は飛ばす。 */
async function streamedTool(
  token: string,
  name: string,
  args: unknown,
  accept = "application/json, text/event-stream",
) {
  const response = await call("/api/mcp", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: accept,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: ++id,
      method: "tools/call",
      params: { name, arguments: args, _meta: { progressToken: 7 } },
    }),
  });
  expect(response.status).toBe(200);
  const type = response.headers.get("Content-Type") ?? "";
  const text = await response.text();
  const messages = type.startsWith("text/event-stream")
    ? text
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => JSON.parse(line.slice(6)) as Record<string, unknown>)
    : [JSON.parse(text) as Record<string, unknown>];
  const last = messages.find((message) => "result" in message) as {
    result: {
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
      content: { type: string; text: string }[];
    };
  };
  return { type, result: last.result };
}

describe("自分の AI に頼む依頼（待ち受け）", () => {
  async function openContinuation() {
    const room = await complete();
    const { continuationId } = await continueWithMaterials(room.roomId);
    const socket = await connectRoomAs(host, continuationId);
    const snapshot = (await socket.next()) as Record<string, unknown>;
    return { room, continuationId, socket, snapshot };
  }

  it("頼んだ雛形の壁打ちを、頼んだ本人の AI だけが受け取り、整えた依頼文が本人の下書きに入る。答えは 1 度だけ", async () => {
    const { room, continuationId, socket, snapshot } = await openContinuation();
    try {
      expect(snapshot.aiRequests).toEqual({ requests: [], listeningForMs: 0 });
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: {
            kind: "stitch-prompt",
            message: "見た目を明るくして",
            draft: "空きコマの仲間探しの画面を作って",
          },
        }),
      );
      const created = await nextOfType(socket, "ai-requests:updated");
      expect(created.state.requests).toMatchObject([
        { kind: "stitch-prompt", status: "waiting", after: null },
      ]);
      const requestId = created.state.requests[0]?.id;

      // ほかの人の AI は、人の依頼を受け取れない。
      const guestToken = await connect(guest);
      const other = await streamedTool(guestToken, "wait_for_my_requests", {
        roomId: room.roomId,
        maxWaitSeconds: 1,
      });
      // 続きのルームの中の人でなければ、ルームがあることも返さない。
      expect(other.result.isError).toBe(true);
      expect(JSON.stringify(other.result)).not.toContain("見た目を明るくして");

      const token = await connect(host);
      const got = await streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
      });
      expect(got.type).toMatch(/^text\/event-stream/);
      expect(got.result.structuredContent).toMatchObject({
        request: {
          id: requestId,
          kind: "stitch-prompt",
          message: "見た目を明るくして",
          draft: "空きコマの仲間探しの画面を作って",
        },
        outcome: { idea: "決定3" },
      });
      // 頼んだ人・画面の持ち主の名前と ID は渡さない。
      const text = got.result.content[0]?.text ?? "";
      expect(text).not.toContain("Guest");
      expect(text).not.toContain(guest.sub);
      expect(text).not.toContain(host.sub);

      const answered = await tool(token, "answer_my_request", {
        roomId: room.roomId,
        requestId,
        reply: "色を明るくしました",
        draft: "空きコマの仲間探しの画面を、明るい色で作って",
      });
      expect(answered.isError).toBeFalsy();
      let updated = await nextOfType(socket, "ai-requests:updated");
      while (updated.state.requests[0]?.status !== "answered")
        updated = await nextOfType(socket, "ai-requests:updated");
      expect(updated.state.requests[0]).toMatchObject({
        status: "answered",
        before: "空きコマの仲間探しの画面を作って",
        after: "空きコマの仲間探しの画面を、明るい色で作って",
        reply: "色を明るくしました",
      });
      // 作り直させない。
      const again = await tool(token, "answer_my_request", {
        roomId: room.roomId,
        requestId,
        reply: "もう一度",
        draft: "別の文",
      });
      expect(again.isError).toBe(true);
      socket.close();
      const back = await connectRoomAs(host, continuationId);
      const reentered = (await back.next()) as {
        stitchPrompt?: { draft: string | null };
      };
      expect(reentered.stitchPrompt?.draft).toBe(
        "空きコマの仲間探しの画面を、明るい色で作って",
      );
      back.close();
    } finally {
      room.socket.close();
    }
  });

  it("待っている間に頼むと、待ち受けがすぐ受け取る。待っている間は本人に「待ち受け中」と伝える", async () => {
    const { room, socket } = await openContinuation();
    try {
      const token = await connect(host);
      const waiting = streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
        maxWaitSeconds: 30,
      });
      const listening = await nextOfType(socket, "ai-requests:updated");
      expect(listening.state.listeningForMs).toBeGreaterThan(0);
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: { kind: "stitch-prompt", message: "短くして", draft: "" },
        }),
      );
      const got = await waiting;
      expect(got.result.structuredContent).toMatchObject({
        request: { kind: "stitch-prompt", message: "短くして" },
      });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("待っている間に本人が AI を外したら、その後の依頼は渡さず、つなぎ直した AI が受け取る", async () => {
    const { room, socket } = await openContinuation();
    try {
      const waiting = streamedTool(
        await connect(host),
        "wait_for_my_requests",
        { roomId: room.roomId, maxWaitSeconds: 30 },
      );
      const listening = await nextOfType(socket, "ai-requests:updated");
      expect(listening.state.listeningForMs).toBeGreaterThan(0);
      await disconnectAi(env as ApiWorkerEnv, host.sub);
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: { kind: "stitch-prompt", message: "短くして", draft: "" },
        }),
      );
      expect((await waiting).result.structuredContent).toEqual({
        request: null,
      });
      const again = await streamedTool(
        await connect(host),
        "wait_for_my_requests",
        { roomId: room.roomId, maxWaitSeconds: 1 },
      );
      expect(again.result.structuredContent).toMatchObject({
        request: { kind: "stitch-prompt", message: "短くして" },
      });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("AI が受け取った後に本人が外したら、つなぎ直した AI がその依頼をすぐ受け取る。つなぎ直した AI が受け取った依頼は戻さない", async () => {
    const { room, continuationId, socket } = await openContinuation();
    const wait = async (token: string) =>
      (
        await streamedTool(token, "wait_for_my_requests", {
          roomId: room.roomId,
          maxWaitSeconds: 1,
        })
      ).result.structuredContent as { request: { id: string } | null };
    try {
      const first = await connect(host);
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: { kind: "stitch-prompt", message: "短くして", draft: "" },
        }),
      );
      await nextOfType(socket, "ai-requests:updated");
      expect(await wait(first)).toMatchObject({
        request: { kind: "stitch-prompt", message: "短くして" },
      });
      await disconnectAi(env as ApiWorkerEnv, host.sub);
      const disconnectedAt = Date.now();
      await scheduler.wait(5);
      const second = await connect(host);
      expect(await wait(second)).toMatchObject({
        request: { kind: "stitch-prompt", message: "短くして" },
      });
      // 外した知らせが遅れて届いても、今の AI が答えている依頼は、ほかの待ち受けに渡さない。
      await namedDurableObject(
        (env as ApiWorkerEnv).ROOM_DO,
        continuationId,
      ).returnDisconnectedAiRequests(host.sub, disconnectedAt);
      expect(await wait(second)).toMatchObject({ request: null });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("戻した依頼は、先に待っているほかの待ち受けがすぐ受け取る", async () => {
    const { room, continuationId, socket } = await openContinuation();
    try {
      const stub = namedDurableObject(
        (env as ApiWorkerEnv).ROOM_DO,
        continuationId,
      );
      const take = () =>
        stub.waitForAiRequest(
          host.sub,
          room.roomId,
          20_000,
        ) as Promise<TakenAiRequest | null>;
      const first = take();
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: { kind: "stitch-prompt", message: "短くして", draft: "" },
        }),
      );
      const taken = await first;
      const second = take();
      await stub.releaseAiRequest(host.sub, room.roomId, taken?.id ?? "");
      expect(await second).toMatchObject({ id: taken?.id });
    } finally {
      socket.close();
      room.socket.close();
    }
  }, 10_000);

  it("待っている間につながりを確かめられなければ、依頼を戻してもう一度呼んでもらう。依頼が無ければ待ち続ける", async () => {
    const { room, socket } = await openContinuation();
    try {
      await connect(host);
      const states = ["unknown", "unknown", "connected"] as const;
      let checked = 0;
      const wait = async (maxWaitSeconds: number) => {
        const response = await handlePrdMcp(
          new Request("https://api.test/api/mcp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "tools/call",
              params: {
                name: "wait_for_my_requests",
                arguments: { roomId: room.roomId, maxWaitSeconds },
              },
            }),
          }),
          env as ApiWorkerEnv,
          host.sub,
          () => {},
          Date.now(),
          async () => states[checked++] ?? "connected",
        );
        return (
          (await response.json()) as {
            result: { structuredContent: Record<string, unknown> };
          }
        ).result.structuredContent;
      };
      // 依頼が無いときは、時間切れのふつうの返事になる。
      expect(await wait(1)).toEqual({
        request: null,
        next: expect.stringContaining("依頼はまだありません"),
      });
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: { kind: "stitch-prompt", message: "短くして", draft: "" },
        }),
      );
      await nextOfType(socket, "ai-requests:updated");
      expect(await wait(1)).toEqual({
        request: null,
        next: expect.stringContaining("確かめられませんでした"),
      });
      expect(await wait(1)).toMatchObject({
        request: { kind: "stitch-prompt", message: "短くして" },
      });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  /** 名前の付いた RoomDO の呼び出しを、1 度だけ失敗させる（公開で DO が入れ替わった時など）。 */
  function failOnce(method: string): ApiWorkerEnv {
    const base = env as ApiWorkerEnv;
    let failed = false;
    const rooms = new Proxy(base.ROOM_DO, {
      get(target, key) {
        if (key !== "get") {
          const value = Reflect.get(target, key);
          return typeof value === "function" ? value.bind(target) : value;
        }
        return (...args: Parameters<typeof target.get>) =>
          new Proxy(target.get(...args), {
            get(stub, name) {
              if (name === method && !failed)
                return async () => {
                  failed = true;
                  throw new Error("RoomDO was reset");
                };
              const value = Reflect.get(stub, name) as (
                ...values: unknown[]
              ) => unknown;
              return (...values: unknown[]) =>
                Reflect.apply(value, stub, values);
            },
          });
      },
    });
    return { ...base, ROOM_DO: rooms };
  }

  it.each([
    ["流しながら待つ呼び出し", "text/event-stream"],
    ["JSON で待つ呼び出し", "application/json"],
  ])(
    "待ち受けの途中でサーバーが失敗しても、%sは応答を終え、受け取った依頼はすぐ次の待ち受けに渡る",
    async (_name, accept) => {
      const { room, socket } = await openContinuation();
      try {
        await connect(host);
        const wait = async (
          target: ApiWorkerEnv,
          state: "connected" | "unknown" = "connected",
        ) => {
          const background: Promise<unknown>[] = [];
          const response = await handlePrdMcp(
            new Request("https://api.test/api/mcp", {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: accept },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "tools/call",
                params: {
                  name: "wait_for_my_requests",
                  arguments: { roomId: room.roomId, maxWaitSeconds: 1 },
                },
              }),
            }),
            target,
            host.sub,
            (promise) => {
              background.push(promise.catch(() => {}));
            },
            Date.now(),
            async () => state,
          );
          const text = await Promise.race([
            response.text(),
            scheduler.wait(3_000).then(() => "応答が終わらない"),
          ]);
          await Promise.all(background);
          expect(text).not.toBe("応答が終わらない");
          const data = text
            .split("\n")
            .find((line) => line.startsWith("data: "));
          return (
            JSON.parse(data ? data.slice(6) : text) as {
              result: {
                isError?: boolean;
                content: { text: string }[];
                structuredContent?: Record<string, unknown>;
              };
            }
          ).result;
        };
        socket.ws.send(
          JSON.stringify({
            type: "ai-request:create",
            request: { kind: "stitch-prompt", message: "短くして", draft: "" },
          }),
        );
        await nextOfType(socket, "ai-requests:updated");
        // 受け取る前に失敗した。
        const before = await wait(failOnce("waitForAiRequest"));
        expect(before.isError).toBe(true);
        expect(before.content[0]?.text).toContain("もう一度呼んでください");
        // 受け取った後、材料を読む所で失敗した。
        const after = await wait(failOnce("getOutcomeForAi"));
        expect(after.isError).toBe(true);
        expect(after.content[0]?.text).toContain("もう一度呼んでください");
        // 受け取った後、戻す所で失敗した。
        const unreturned = await wait(failOnce("releaseAiRequest"), "unknown");
        expect(unreturned.isError).toBe(true);
        expect(
          (await wait(env as ApiWorkerEnv)).structuredContent,
        ).toMatchObject({
          request: { kind: "stitch-prompt", message: "短くして" },
        });
      } finally {
        socket.close();
        room.socket.close();
      }
    },
    20_000,
  );

  it("PRD の節の続きを頼むと、AI は節の今の本文と盤面の材料を受け取り、成果の PRD に AI の版として書く。重なれば書かない", async () => {
    const { room, socket } = await openContinuation();
    try {
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: { kind: "prd-section", message: "", section: "screens" },
        }),
      );
      await nextOfType(socket, "ai-requests:updated");
      const token = await connect(host);
      const got = await streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
      });
      const request = (got.result.structuredContent ?? {}).request as {
        id: string;
        section: { key: string; body: string; revision: number };
      };
      expect(request.section).toMatchObject({
        key: "screens",
        body: "",
        revision: 0,
      });
      expect(got.result.structuredContent).toMatchObject({
        board: { screens: [{ number: 1 }, { number: 2 }] },
      });
      const stale = await tool(token, "answer_my_request", {
        roomId: room.roomId,
        requestId: request.id,
        reply: "画面の順番を書きました",
        body: "1. 画面 2",
        revision: 3,
      });
      expect(stale.isError).toBe(true);
      const saved = await tool(token, "answer_my_request", {
        roomId: room.roomId,
        requestId: request.id,
        reply: "画面の順番を書きました",
        body: "1. 画面 2",
        revision: 0,
      });
      expect(saved.isError).toBeFalsy();
      const prd = await call(`/api/completed-rooms/${room.roomId}/prd`, {
        headers: { Cookie: await sessionCookieFor(host) },
      });
      const body = (await prd.json()) as PrdResponse;
      expect(body.sections.find((s) => s.key === "screens")).toMatchObject({
        body: "1. 画面 2",
        author: "ai",
      });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("やめた依頼は AI に渡さず、答えの無い依頼は 1 人 3 つまで", async () => {
    const { room, socket } = await openContinuation();
    try {
      const create = (message: string) =>
        socket.ws.send(
          JSON.stringify({
            type: "ai-request:create",
            request: { kind: "stitch-prompt", message, draft: "" },
          }),
        );
      create("1");
      const first = await nextOfType(socket, "ai-requests:updated");
      const firstId = first.state.requests[0]?.id;
      socket.ws.send(
        JSON.stringify({ type: "ai-request:cancel", id: firstId }),
      );
      const canceled = await nextOfType(socket, "ai-requests:updated");
      expect(canceled.state.requests[0]).toMatchObject({ status: "canceled" });
      for (const message of ["2", "3", "4"]) {
        create(message);
        await nextOfType(socket, "ai-requests:updated");
      }
      create("5");
      let message = (await socket.next()) as { type: string; code?: string };
      while (message.type !== "error")
        message = (await socket.next()) as { type: string; code?: string };
      expect(message.code).toBe("forbidden");
      const token = await connect(host);
      const got = await streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
      });
      expect(got.result.structuredContent).toMatchObject({
        request: { message: "2" },
      });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("同じ続きのルームにいるほかの人と、その人の AI には、人の依頼が届かず答えられない", async () => {
    const { room, continuationId, socket } = await openContinuation();
    try {
      const joined = await call(
        `/api/completed-rooms/${room.roomId}/continue`,
        {
          method: "POST",
          headers: {
            Cookie: await sessionCookieFor(guest),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ expectedPrincipal: guest.sub }),
        },
      );
      expect(((await joined.json()) as { roomId: string }).roomId).toBe(
        continuationId,
      );
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: {
            kind: "stitch-prompt",
            message: "本人だけの頼み",
            draft: "",
          },
        }),
      );
      const created = await nextOfType(socket, "ai-requests:updated");
      const requestId = created.state.requests[0]?.id;
      const guestSocket = await connectRoomAs(guest, continuationId);
      const guestSnapshot = (await guestSocket.next()) as Record<
        string,
        unknown
      >;
      expect(guestSnapshot.aiRequests).toEqual({
        requests: [],
        listeningForMs: 0,
      });
      guestSocket.close();
      const guestToken = await connect(guest);
      const waited = await streamedTool(guestToken, "wait_for_my_requests", {
        roomId: room.roomId,
        maxWaitSeconds: 1,
      });
      expect(waited.result.isError).toBeFalsy();
      expect(waited.result.structuredContent).toMatchObject({ request: null });
      const answered = await tool(guestToken, "answer_my_request", {
        roomId: room.roomId,
        requestId,
        reply: "横取り",
        draft: "横取りした文",
      });
      expect(answered.isError).toBe(true);
      // 本人の AI はそのまま受け取れる。
      const got = await streamedTool(
        await connect(host),
        "wait_for_my_requests",
        {
          roomId: room.roomId,
        },
      );
      expect(got.result.structuredContent).toMatchObject({
        request: { id: requestId, message: "本人だけの頼み" },
      });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("AI が受け取った依頼はやめられず、答えないまま時間がたつと次の待ち受けに渡し直す", async () => {
    const { room, continuationId, socket } = await openContinuation();
    try {
      socket.ws.send(
        JSON.stringify({
          type: "ai-request:create",
          request: {
            kind: "stitch-prompt",
            message: "受け取った頼み",
            draft: "",
          },
        }),
      );
      const created = await nextOfType(socket, "ai-requests:updated");
      const requestId = created.state.requests[0]?.id;
      const token = await connect(host);
      const got = await streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
      });
      expect(got.result.structuredContent).toMatchObject({
        request: { id: requestId },
      });
      // AI が書いている間に「やめる」を押しても、答えの行き先は変えない（PRD に書いてから取り消せないため）。
      socket.ws.send(
        JSON.stringify({ type: "ai-request:cancel", id: requestId }),
      );
      let state = await nextOfType(socket, "ai-requests:updated");
      while (state.state.requests[0]?.status === "waiting")
        state = await nextOfType(socket, "ai-requests:updated");
      expect(state.state.requests[0]).toMatchObject({ status: "working" });
      await runInRoomDO(continuationId, (_instance, durable) => {
        durable.storage.sql.exec(
          "UPDATE ai_requests SET updated_at=updated_at-? WHERE id=?",
          AI_REQUEST_WORKING_MS + 1,
          requestId,
        );
      });
      const again = await streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
      });
      expect(again.result.structuredContent).toMatchObject({
        request: { id: requestId, message: "受け取った頼み" },
      });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("SSE を受け取れない呼び出しには、JSON で返す", async () => {
    const { room, socket } = await openContinuation();
    try {
      const token = await connect(host);
      const got = await streamedTool(
        token,
        "wait_for_my_requests",
        { roomId: room.roomId, maxWaitSeconds: 1 },
        "application/json",
      );
      expect(got.type).toMatch(/^application\/json/);
      expect(got.result.structuredContent).toMatchObject({ request: null });
    } finally {
      socket.close();
      room.socket.close();
    }
  });
});

describe("カードと触れる画面案の依頼（ADR 0075）", () => {
  const wire = toTouchWire(touchPagesFixture());

  async function openContinuation() {
    const room = await complete();
    const { continuationId } = await continueWithMaterials(room.roomId);
    const socket = await connectRoomAs(host, continuationId);
    const snapshot = (await socket.next()) as Record<string, unknown>;
    const say = (message: Record<string, unknown>) =>
      socket.ws.send(JSON.stringify(message));
    return { room, continuationId, socket, snapshot, say };
  }
  async function placeCard(roomId: string, fromIdea: boolean, parent?: string) {
    const graph = (await (
      await call(`/api/completed-rooms/${roomId}/graph`, {
        method: "POST",
        headers: {
          Cookie: await sessionCookieFor(host),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "create",
          kind: "prompt",
          parents: [parent ?? GRAPH_ROOT_ID],
          instruction: "はじめて使う人が触る画面にして",
          x: 0,
          y: 0,
          ...(fromIdea ? { anchors: ["decision:3"] } : {}),
        }),
      })
    ).json()) as GraphResponse;
    const card = graph.cards.at(-1);
    if (!card) throw new Error("カードがありません");
    return card.id;
  }
  async function answerOf(roomId: string, cardId: string) {
    const graph = (await (
      await call(`/api/completed-rooms/${roomId}/graph`, {
        headers: { Cookie: await sessionCookieFor(host) },
      })
    ).json()) as GraphResponse;
    return graph.cards.find((card) => card.id === cardId)?.answer;
  }
  async function submitScreen(token: string, roomId: string, cardId: string) {
    const result = await tool(token, "submit_card_answer", {
      roomId,
      cardId,
      answer: "気分を選ぶと 3 軒に絞れる画面です。",
      screen: wire,
    });
    expect(result.structuredContent).toMatchObject({ screen: true });
  }

  it("待ち受けている本人の AI が答えると画面になり、文章の答えも残る。付け忘れと崩れは直させる", async () => {
    const { room, socket, snapshot, say } = await openContinuation();
    try {
      expect(snapshot.cardRequests).toEqual([]);
      const cardId = await placeCard(room.roomId, true);
      say({ type: "card-request:create", request: { kind: "card", cardId } });
      // 2 重に押しても、依頼は増えない。
      say({ type: "card-request:create", request: { kind: "card", cardId } });
      const created = await nextOfType(socket, "card-requests:updated");
      expect(created.requests).toMatchObject([
        { kind: "card", cardId, status: "waiting" },
      ]);
      const others = await streamedTool(
        await connect(guest),
        "wait_for_my_requests",
        { roomId: room.roomId, maxWaitSeconds: 1 },
      );
      expect(others.result.structuredContent?.request).toBeUndefined();

      const token = await connect(host);
      const got = await streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
      });
      expect(got.result.structuredContent).toMatchObject({
        request: { kind: "card" },
        card: { id: cardId, instruction: "はじめて使う人が触る画面にして" },
        outcome: { idea: "決定3" },
        screenGuide: expect.stringContaining("Heading"),
      });
      const { id: requestId } = (got.result.structuredContent ?? {})
        .request as {
        id: string;
      };
      const answer = (screen?: unknown) =>
        tool(token, "answer_my_request", {
          roomId: room.roomId,
          requestId,
          reply: "3 つの画面にしました",
          answer: "気分を選ぶと 3 軒に絞れる画面です。",
          ...(screen === undefined ? {} : { screen }),
        });
      expect((await answer()).isError).toBe(true);
      const broken = await answer({
        components: [{ id: "x", component: "Map" }],
      });
      expect(broken.isError).toBe(true);
      expect(await answerOf(room.roomId, cardId)).toBeNull();
      const done = await answer(JSON.stringify(wire));
      expect(done.structuredContent).toMatchObject({
        answered: true,
        screen: true,
      });
      expect(await nextOfType(socket, "touch-screen:updated")).toMatchObject({
        screen: { cardId, revision: 0, pages: touchPagesFixture() },
      });
      await nextOfType(socket, "outcome-graph:changed");
      expect(
        (await nextOfType(socket, "card-requests:updated")).requests,
      ).toMatchObject([{ status: "answered" }]);
      expect(await answerOf(room.roomId, cardId)).toMatchObject({
        body: "気分を選ぶと 3 軒に絞れる画面です。",
      });
      expect((await answer(wire)).isError).toBe(true);
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("何度も崩れた画面は文章のカードに落ち、アイデアから頼んでいないカードには画面を付けない", async () => {
    const { room, socket } = await openContinuation();
    try {
      const token = await connect(host);
      const cardId = await placeCard(room.roomId, true);
      const submit = (id: string, screen: unknown) =>
        tool(token, "submit_card_answer", {
          roomId: room.roomId,
          cardId: id,
          answer: "文章の答え",
          screen,
        });
      const broken = '[{"id":';
      expect((await submit(cardId, broken)).isError).toBe(true);
      expect((await submit(cardId, broken)).isError).toBe(true);
      expect((await submit(cardId, broken)).structuredContent).toMatchObject({
        answered: true,
        screen: false,
      });
      expect(await answerOf(room.roomId, cardId)).toMatchObject({
        body: "文章の答え",
      });
      const plain = await placeCard(room.roomId, false);
      const context = await tool(token, "get_card_context", {
        roomId: room.roomId,
        cardId: plain,
      });
      expect(context.structuredContent).not.toHaveProperty("screenGuide");
      expect((await submit(plain, wire)).structuredContent).toMatchObject({
        answered: true,
        screen: false,
      });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("選んだ部品だけを直し、待つ間に人が書いた文は残す。取り消す操作は本人にだけ届き、次の頼みには今の画面が渡る", async () => {
    const { room, continuationId, socket, say } = await openContinuation();
    await call(`/api/completed-rooms/${room.roomId}/continue`, {
      method: "POST",
      headers: {
        Cookie: await sessionCookieFor(guest),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expectedPrincipal: guest.sub }),
    });
    const peer = await connectRoomAs(guest, continuationId);
    try {
      const token = await connect(host);
      const cardId = await placeCard(room.roomId, true);
      await submitScreen(token, room.roomId, cardId);
      await nextOfType(peer, "touch-screen:updated");
      say({
        type: "card-request:create",
        request: {
          kind: "touch-edit",
          cardId,
          partId: "c1",
          message: "選択肢をもっと具体的に",
        },
      });
      const got = await streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
        maxWaitSeconds: 5,
      });
      expect(got.result.structuredContent).toMatchObject({
        request: {
          kind: "touch-edit",
          message: "選択肢をもっと具体的に",
          part: { id: "c1", component: "Choice" },
        },
      });
      const { id: requestId } = (got.result.structuredContent ?? {})
        .request as {
        id: string;
      };
      peer.ws.send(
        JSON.stringify({
          type: "touch-screen:edit",
          operationId: crypto.randomUUID(),
          cardId,
          ops: [{ op: "set", key: "c1.o1", text: "人が書いた" }],
        }),
      );
      await nextOfType(peer, "touch-screen:updated");
      const answer = (part: unknown) =>
        tool(token, "answer_my_request", {
          roomId: room.roomId,
          requestId,
          reply: "食べたい物の名前にしました",
          part,
        });
      const other = { id: "h1", component: "Heading", text: "別の部品" };
      expect((await answer(other)).isError).toBe(true);
      const done = await answer({
        id: "c1",
        component: "Choice",
        options: ["ラーメン", "サラダ", "スープ"],
      });
      expect(done.structuredContent).toMatchObject({ applied: true });
      const edited = await nextOfType(peer, "touch-screen:updated");
      expect(JSON.stringify(edited.screen.pages)).toContain("人が書いた");
      expect(JSON.stringify(edited.screen.pages)).toContain("サラダ");
      expect(JSON.stringify(edited.screen.pages)).not.toContain("ラーメン");
      let mine = await nextOfType(socket, "card-requests:updated");
      while (mine.requests[0]?.status !== "answered")
        mine = await nextOfType(socket, "card-requests:updated");
      expect(mine.requests[0]).toMatchObject({
        kind: "touch-edit",
        reply: "食べたい物の名前にしました",
        undo: [
          { op: "set", key: "c1.o3" },
          { op: "set", key: "c1.o2", text: "軽め", was: "サラダ" },
        ],
      });
      // ほかの人には、依頼があったことも届かない。
      const again = await connectRoomAs(guest, continuationId);
      const snapshot = (await again.next()) as Record<string, unknown>;
      again.close();
      expect(snapshot.cardRequests).toEqual([]);

      // 一度戻した直しは、読み直した後にもう一度戻す物として届かない。ほかの人が同じ ID で送っても消えない。
      const undoAs = async (
        from: typeof peer,
        text: string,
        key = "c1.o2",
        reply: "touch-screen:updated" | "error" = "touch-screen:updated",
      ) => {
        from.ws.send(
          JSON.stringify({
            type: "touch-screen:edit",
            operationId: requestId,
            cardId,
            ops: [{ op: "set", key, text }],
          }),
        );
        await nextOfType(from, reply);
        const reader = await connectRoomAs(host, continuationId);
        const read = (await nextOfType(reader, "snapshot")) as {
          cardRequests?: { id: string; undo?: unknown[] }[];
        };
        reader.close();
        return read.cardRequests?.find((item) => item.id === requestId)?.undo;
      };
      expect(await undoAs(peer, "ほかの人")).toHaveLength(2);
      // 断られた直しでは、戻し済みにしない。
      expect(await undoAs(socket, "軽め", "gone", "error")).toHaveLength(2);
      expect(await undoAs(socket, "軽め")).toEqual([]);
      // 本人のほかのタブにも、戻し済みと届く。
      mine = await nextOfType(socket, "card-requests:updated");
      expect(mine.requests[0]).toMatchObject({ id: requestId, undo: [] });

      const child = await placeCard(room.roomId, false, cardId);
      const context = await tool(token, "get_card_context", {
        roomId: room.roomId,
        cardId: child,
      });
      expect(JSON.stringify(context.structuredContent?.path)).toContain(
        "人が書いた",
      );
    } finally {
      peer.close();
      socket.close();
      room.socket.close();
    }
  });

  it("やめられるのは本人の、受け取られる前の依頼だけ。渡し直した後に届いた古い答えは入れず、ほかの人の AI は答えられない。退会した人の依頼は残さない", async () => {
    const { room, continuationId, socket, say } = await openContinuation();
    try {
      const token = await connect(host);
      const cardId = await placeCard(room.roomId, true);
      await submitScreen(token, room.roomId, cardId);
      const status = () =>
        runInRoomDO(continuationId, (_instance, durable) =>
          durable.storage.sql
            .exec<{ id: string; status: string }>(
              "SELECT id, status FROM ai_card_requests ORDER BY created_at, rowid",
            )
            .toArray(),
        );
      const ask = (partId: string) =>
        say({
          type: "card-request:create",
          request: { kind: "touch-edit", cardId, partId, message: "直して" },
        });
      const take = async () => {
        const got = await streamedTool(token, "wait_for_my_requests", {
          roomId: room.roomId,
          maxWaitSeconds: 5,
        });
        return ((got.result.structuredContent ?? {}).request as { id: string })
          .id;
      };
      const answer = (as: string, requestId: string, text: string) =>
        tool(as, "answer_my_request", {
          roomId: room.roomId,
          requestId,
          reply: "直しました",
          part: { id: "h1", component: "Heading", text },
        });
      ask("c1");
      await vi.waitFor(async () => expect(await status()).toHaveLength(1));
      const waitingId = (await status())[0]?.id;
      say({ type: "card-request:cancel", id: waitingId });
      await vi.waitFor(async () =>
        expect((await status())[0]?.status).toBe("canceled"),
      );
      ask("h1");
      await vi.waitFor(async () => expect(await status()).toHaveLength(2));
      const first = await take();
      say({ type: "card-request:cancel", id: first });
      // ほかの人（続きのルームの外の人）の AI は、ID を知っていても答えられない。
      expect(
        (await answer(await connect(guest), first, "横取り")).isError,
      ).toBe(true);
      await runInRoomDO(continuationId, (_instance, durable) => {
        durable.storage.sql.exec(
          "UPDATE ai_card_requests SET updated_at=updated_at-? WHERE id=?",
          AI_REQUEST_WORKING_MS + 1,
          first,
        );
      });
      const second = await take();
      expect((await answer(token, first, "古い答え")).isError).toBe(true);
      expect(
        (await answer(token, second, "新しい答え")).structuredContent,
      ).toMatchObject({ applied: true });
      await runInRoomDO(continuationId, (instance) =>
        instance.forgetAccount(host.sub),
      );
      expect(await status()).toEqual([]);
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("部品の直しを受け取った AI を外したら、つなぎ直した AI が新しい ID で受け取り、外す前の ID では答えられない", async () => {
    const { room, socket, say } = await openContinuation();
    try {
      const token = await connect(host);
      const cardId = await placeCard(room.roomId, true);
      await submitScreen(token, room.roomId, cardId);
      const take = async (as: string) => {
        const got = await streamedTool(as, "wait_for_my_requests", {
          roomId: room.roomId,
          maxWaitSeconds: 1,
        });
        return (
          (got.result.structuredContent ?? {}).request as { id: string } | null
        )?.id;
      };
      const answer = (
        as: string,
        requestId: string | undefined,
        text: string,
      ) =>
        tool(as, "answer_my_request", {
          roomId: room.roomId,
          requestId,
          reply: "直しました",
          part: { id: "h1", component: "Heading", text },
        });
      say({
        type: "card-request:create",
        request: {
          kind: "touch-edit",
          cardId,
          partId: "h1",
          message: "直して",
        },
      });
      await nextOfType(socket, "card-requests:updated");
      const first = await take(token);
      expect(first).toBeTruthy();
      await disconnectAi(env as ApiWorkerEnv, host.sub);
      const next = await connect(host);
      const second = await take(next);
      expect(second).toBeTruthy();
      expect(second).not.toBe(first);
      expect((await answer(next, first, "古い答え")).isError).toBe(true);
      expect(
        (await answer(next, second, "新しい答え")).structuredContent,
      ).toMatchObject({ applied: true });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("答えを入れた直後に止まっても、送り直せば画面が入り、依頼は「答えた」で終わる", async () => {
    const { room, continuationId, socket, say } = await openContinuation();
    try {
      const token = await connect(host);
      const cardId = await placeCard(room.roomId, true);
      say({ type: "card-request:create", request: { kind: "card", cardId } });
      const got = await streamedTool(token, "wait_for_my_requests", {
        roomId: room.roomId,
        maxWaitSeconds: 5,
      });
      const { id: requestId } = (got.result.structuredContent ?? {})
        .request as { id: string };
      // 元の成果に答えが入ったのに、続きのルームへ届く前に止まった形。
      await runInRoomDO(room.roomId, async (instance) => {
        await instance.answerGraphCard(host.sub, cardId, "文章の答え", null);
      });
      const again = await tool(token, "answer_my_request", {
        roomId: room.roomId,
        requestId,
        reply: "画面にしました",
        answer: "文章の答え",
        screen: wire,
      });
      expect(again.structuredContent).toMatchObject({ screen: true });
      const rows = await runInRoomDO(continuationId, (_instance, durable) =>
        durable.storage.sql
          .exec("SELECT status FROM ai_card_requests")
          .toArray(),
      );
      expect(rows).toEqual([{ status: "answered" }]);
      // 終わったカードには、後から画面を足さない。
      expect(
        (
          await tool(token, "submit_card_answer", {
            roomId: room.roomId,
            cardId,
            answer: "別の答え",
            screen: wire,
          })
        ).isError,
      ).toBe(true);
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("答えの無い依頼は雛形などと合わせて 3 つまでで、無い部品の直しは頼めない", async () => {
    const { room, socket, say } = await openContinuation();
    try {
      const refusal = async () => {
        let message = (await socket.next()) as { type: string; code?: string };
        while (message.type !== "error")
          message = (await socket.next()) as { type: string; code?: string };
        return message.code;
      };
      say({
        type: "card-request:create",
        request: {
          kind: "touch-edit",
          cardId: crypto.randomUUID(),
          partId: "c1",
          message: "直して",
        },
      });
      expect(await refusal()).toBe("forbidden");
      say({
        type: "ai-request:create",
        request: { kind: "stitch-prompt", message: "1", draft: "" },
      });
      for (let i = 0; i < 3; i++)
        say({
          type: "card-request:create",
          request: { kind: "card", cardId: crypto.randomUUID() },
        });
      expect(await refusal()).toBe("forbidden");
      // もう無いカードの依頼は渡さず、片付ける。雛形の依頼が先に渡る。
      const token = await connect(host);
      const wait = () =>
        streamedTool(token, "wait_for_my_requests", {
          roomId: room.roomId,
          maxWaitSeconds: 1,
        });
      expect((await wait()).result.structuredContent).toMatchObject({
        request: { kind: "stitch-prompt" },
      });
      for (let i = 0; i < 3; i++)
        expect((await wait()).result.structuredContent).toMatchObject({
          request: null,
        });
    } finally {
      socket.close();
      room.socket.close();
    }
  });

  it("画面案を企画書に入れる。2 回押しても増えず、続きのルームに入っていない人と部外者は入れられない", async () => {
    const { room, socket } = await openContinuation();
    try {
      const token = await connect(host);
      const cardId = await placeCard(room.roomId, true);
      await submitScreen(token, room.roomId, cardId);
      const add = async (user: typeof host, text: string, id = cardId) => {
        const response = await call(
          `/api/completed-rooms/${room.roomId}/touch-screens/${id}/prd`,
          {
            method: "POST",
            headers: {
              Cookie: await sessionCookieFor(user),
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ text }),
          },
        );
        return response.ok
          ? ((await response.json()) as { result: string }).result
          : response.status;
      };
      const text = "### 触れる画面案 #1\n1. **気分**：今日の気分は？";
      expect(await add(guest, text)).toBe(404);
      expect(await add(outsider, text)).toBe(404);
      expect(await add(host, text, crypto.randomUUID())).toBe(404);
      expect(await add(host, "")).toBe(400);
      expect(await add(host, text)).toBe("added");
      expect(await add(host, text)).toBe("kept");
      const next = text.replace("今日", "今");
      expect(await add(host, next)).toBe("updated");
      const prd = (await (
        await call(`/api/completed-rooms/${room.roomId}/prd`, {
          headers: { Cookie: await sessionCookieFor(host) },
        })
      ).json()) as PrdResponse;
      expect(prd.sections.find((s) => s.key === "screens")).toMatchObject({
        body: next,
        author: "person",
      });
      // 半分だけの文字が入っていても、2 回目は「もう入っている」と分かり、直せば入れ替わる。
      const other = await placeCard(room.roomId, true);
      await submitScreen(token, room.roomId, other);
      const broken = "### 触れる画面案 #2\n1. x\ud83d y";
      const fixed = "### 触れる画面案 #2\n1. x y";
      const results = [];
      for (const each of [broken, broken, fixed, fixed])
        results.push(await add(host, each, other));
      expect(results).toEqual(["added", "kept", "updated", "kept"]);
    } finally {
      socket.close();
      room.socket.close();
    }
  });
});
