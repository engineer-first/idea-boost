// 参加者が自分の AI から OAuth でつなぎ、本人が閲覧できる成果だけを読んで PRD の節を書けることを確かめる。

import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { AiConnectionsResponseSchema } from "../contracts/ai-connections";
import { AI_REQUEST_WORKING_MS } from "../contracts/ai-requests";
import { GRAPH_ROOT_ID, type GraphResponse } from "../contracts/outcome-graph";
import type { PrdResponse } from "../contracts/outcome-prd";
import worker, { type ApiWorkerEnv } from "./api-worker";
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
      const request = got.result.structuredContent?.request as {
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
