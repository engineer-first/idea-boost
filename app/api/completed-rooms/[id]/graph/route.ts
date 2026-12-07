import {
  GRAPH_BODY_MAX,
  GRAPH_MOCKUP_BODY_MAX,
  GraphActionSchema,
} from "@/contracts/outcome-graph";
import { proxyCompletedRooms } from "../../proxy";

type Context = { params: Promise<{ id: string }> };
function path(id: string): string {
  return `/api/completed-rooms/${encodeURIComponent(id)}/graph`;
}
export async function GET(
  request: Request,
  context: Context,
): Promise<Response> {
  const { id } = await context.params;
  return proxyCompletedRooms(path(id), request.signal);
}
export async function POST(
  request: Request,
  context: Context,
): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return Response.json(
      { error: "操作元を確認できません。" },
      { status: 403, headers },
    );
  let input: unknown;
  let length = 0;
  try {
    const body = await request.text();
    length = body.length;
    // 画面を入れる操作だけは縮小画像の分まで受ける（api-worker と同じ上限）。
    if (length > GRAPH_MOCKUP_BODY_MAX) throw new Error();
    input = JSON.parse(body);
  } catch {
    return Response.json(
      { error: "入力が不正です。" },
      { status: 400, headers },
    );
  }
  const result = GraphActionSchema.safeParse(input);
  if (
    !result.success ||
    (result.data.action !== "mockup" && length > GRAPH_BODY_MAX)
  )
    return Response.json(
      { error: "入力が不正です。" },
      { status: 400, headers },
    );
  const { id } = await context.params;
  return proxyCompletedRooms(
    path(id),
    request.signal,
    JSON.stringify(result.data),
  );
}
