import {
  FOLLOW_THROUGH_BODY_MAX,
  FollowThroughUpdateSchema,
} from "@/contracts/outcome-follow-through";
import { proxyCompletedRooms } from "../../proxy";

type Context = { params: Promise<{ id: string }> };
function path(id: string): string {
  return `/api/completed-rooms/${encodeURIComponent(id)}/follow-through`;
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
  try {
    const body = await request.text();
    if (body.length > FOLLOW_THROUGH_BODY_MAX) throw new Error();
    input = JSON.parse(body);
  } catch {
    return Response.json(
      { error: "入力が不正です。" },
      { status: 400, headers },
    );
  }
  const result = FollowThroughUpdateSchema.safeParse(input);
  if (!result.success)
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
