import { TouchPrdInputSchema } from "@/contracts/card-requests";
import { PRD_BODY_MAX } from "@/contracts/outcome-prd";
import { proxyCompletedRooms } from "../../../../proxy";

type Context = { params: Promise<{ id: string; cardId: string }> };

/** 触れる画面案を企画書に入れる（ADR 0075）。 */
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
  const body = await request.text();
  let input: unknown = null;
  try {
    if (body.length <= PRD_BODY_MAX) input = JSON.parse(body);
  } catch {
    // 読めない本文は、形の合わない入力と同じに断る。
  }
  const result = TouchPrdInputSchema.safeParse(input);
  if (!result.success)
    return Response.json(
      { error: "入力が不正です。" },
      { status: 400, headers },
    );
  const { id, cardId } = await context.params;
  return proxyCompletedRooms(
    `/api/completed-rooms/${encodeURIComponent(id)}/touch-screens/${encodeURIComponent(cardId)}/prd`,
    request.signal,
    JSON.stringify(result.data),
  );
}
