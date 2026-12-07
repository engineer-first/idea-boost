import { z } from "zod";
import type { PRD_SECTION_KEYS } from "../../contracts/outcome-prd";
import {
  GetPrdContextInputSchema,
  ListMyRoomsInputSchema,
  MCP_PROTOCOL_VERSIONS,
  MCP_ROOMS_LIMIT,
  SavePrdDraftInputSchema,
} from "../../contracts/prd-mcp";
import type { ApiWorkerEnv } from "../api-worker";
import { listCompletedRooms } from "../completed-rooms-api";
import { namedDurableObject } from "../lib/durable-object-location";
import { isCreationPublished } from "../lib/room-creation";

/**
 * 参加者が自分の AI からつなぐ MCP（Streamable HTTP の JSON 応答だけを使う、状態を持たない形）。
 * 呼び出すたびに、本人が閲覧できる完了ルームかを RoomDO で確かめる。閲覧できない成果は、無い成果と同じに扱う。
 */
const SERVER_INFO = { name: "idea-boost", version: "1.0.0" };
const INSTRUCTIONS =
  "Idea Boost のルームで決めたアイデアから、PRD の下書きを書くための道具です。list_my_rooms で成果を選び、get_prd_context で決めた内容と今の下書きを読み、節ごとに save_prd_draft で保存してください。人が書いた節を書き換える前に、本人に確かめてください。";
const NOT_FOUND =
  "成果が見つかりません。期限が過ぎたか、閲覧できない成果です。";
const SECTION_GUIDE: Record<(typeof PRD_SECTION_KEYS)[number], string> = {
  problem: "課題：誰の、どんな困りごとを解くか",
  users: "使う人：最初に使ってもらう人と、その人の今のやり方",
  solution: "解決策：決めたアイデアで、困りごとをどう解くか",
  features: "機能：最初に作る機能（少ないほど早く試せる）",
  metrics: "成功の指標：うまくいったと分かる数字や行動",
  outOfScope: "やらないこと：今回は作らないもの",
  openQuestions: "残る問い：まだ分からないこと、確かめたいこと",
};

const RpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.unknown().optional(),
});
const ToolCallSchema = z.object({
  name: z.string(),
  arguments: z.unknown().optional(),
});

type ToolResult = {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};
function ok(value: Record<string, unknown>): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    structuredContent: value,
  };
}
function fail(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

const TOOLS = [
  {
    name: "list_my_rooms",
    title: "自分の成果の一覧",
    description: `あなたが閲覧できる Idea Boost の完了ルーム（成果）を新しい順に最大 ${MCP_ROOMS_LIMIT} 件返します。`,
    schema: ListMyRoomsInputSchema,
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_prd_context",
    title: "成果と PRD の下書きを読む",
    description:
      "完了ルームで決めた課題・問い・アイデアと、PRD の下書きの各節（本文・revision・書き手）を返します。",
    schema: GetPrdContextInputSchema,
    annotations: { readOnlyHint: true },
  },
  {
    name: "save_prd_draft",
    title: "PRD の節を保存する",
    description:
      "PRD の下書きの 1 つの節を保存します。revision は get_prd_context で読んだその節の値です。ほかの人が先に書いていれば保存せず、最新を返します。前の版は消えません。",
    schema: SavePrdDraftInputSchema,
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
] as const;

async function readableStub(env: ApiWorkerEnv, roomId: string) {
  if (!(await isCreationPublished(env.DB, roomId))) return null;
  return namedDurableObject(env.ROOM_DO, roomId);
}

async function runTool(
  env: ApiWorkerEnv,
  userId: string,
  name: string,
  input: unknown,
): Promise<ToolResult | null> {
  switch (name) {
    case "list_my_rooms": {
      const parsed = ListMyRoomsInputSchema.safeParse(input ?? {});
      if (!parsed.success) return fail("入力が不正です。");
      const { rooms } = await listCompletedRooms(
        env,
        userId,
        null,
        MCP_ROOMS_LIMIT,
      );
      return ok({ rooms });
    }
    case "get_prd_context": {
      const parsed = GetPrdContextInputSchema.safeParse(input);
      if (!parsed.success) return fail("入力が不正です。");
      const stub = await readableStub(env, parsed.data.roomId);
      const prd = stub ? await stub.getOutcomePrd(userId) : null;
      if (!prd) return fail(NOT_FOUND);
      return ok({
        roomId: parsed.data.roomId,
        outcome: prd.source,
        expiresAt: prd.expiresAt,
        sections: prd.sections.map(({ key, body, revision, author }) => ({
          key,
          guide: SECTION_GUIDE[key],
          body,
          revision,
          author,
        })),
      });
    }
    case "save_prd_draft": {
      const parsed = SavePrdDraftInputSchema.safeParse(input);
      if (!parsed.success) return fail("入力が不正です。");
      const { roomId, ...update } = parsed.data;
      const stub = await readableStub(env, roomId);
      const result = stub
        ? await stub.updateOutcomePrd(userId, update, "ai")
        : null;
      if (!result) return fail(NOT_FOUND);
      const section = (
        result.kind === "saved" ? result.value : result.latest
      ).sections.find((item) => item.key === update.section);
      if (result.kind === "conflict")
        return {
          ...fail(
            `ほかの人が先にこの節を保存しました。最新の本文を読み、本人に確かめてから revision ${section?.revision ?? 0} で保存し直してください。\n\n${section?.body ?? ""}`,
          ),
          structuredContent: { conflict: true, section },
        };
      return ok({ saved: true, section });
    }
    default:
      return null;
  }
}

function reply(id: string | number, body: Record<string, unknown>): Response {
  return Response.json(
    { jsonrpc: "2.0", id, ...body },
    { headers: { "Cache-Control": "no-store" } },
  );
}
function rpcError(
  id: string | number | null,
  code: number,
  message: string,
  status = 200,
): Response {
  return Response.json(
    { jsonrpc: "2.0", id, error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/** トークンを確かめた後の MCP の呼び出し。userId は本人が許可したときのアカウント。 */
export async function handlePrdMcp(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
): Promise<Response> {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return rpcError(null, -32700, "Parse error", 400);
  }
  const parsed = RpcRequestSchema.safeParse(body);
  if (!parsed.success) return rpcError(null, -32600, "Invalid Request", 400);
  const { id, method, params } = parsed.data;
  // 通知（id の無いもの）には応答本文を返さない。
  if (id === undefined) return new Response(null, { status: 202 });
  switch (method) {
    case "initialize": {
      const requested = z
        .object({ protocolVersion: z.string() })
        .safeParse(params);
      const version =
        requested.success &&
        (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(
          requested.data.protocolVersion,
        )
          ? requested.data.protocolVersion
          : MCP_PROTOCOL_VERSIONS[0];
      return reply(id, {
        result: {
          protocolVersion: version,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      });
    }
    case "ping":
      return reply(id, { result: {} });
    case "tools/list":
      return reply(id, {
        result: {
          tools: TOOLS.map(({ schema, ...tool }) => ({
            ...tool,
            inputSchema: z.toJSONSchema(schema),
          })),
        },
      });
    case "tools/call": {
      const call = ToolCallSchema.safeParse(params);
      if (!call.success) return rpcError(id, -32602, "Invalid params");
      const result = await runTool(
        env,
        userId,
        call.data.name,
        call.data.arguments,
      );
      if (!result)
        return rpcError(id, -32602, `Unknown tool: ${call.data.name}`);
      return reply(id, { result });
    }
    default:
      return rpcError(id, -32601, "Method not found");
  }
}
