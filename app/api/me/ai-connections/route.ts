import { DisconnectAiInputSchema } from "@/contracts/ai-connections";
import { apiFetch } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";
import { proxyCompletedRooms } from "../../completed-rooms/proxy";

// 「自分の AI をつなぐ」ダイアログ。つなぐ先と、本人がつないだ AI を読む。
// 認証確認とWorkerへの転送は完了ルームの一覧と同じ経路を使う。
export async function GET(request: Request): Promise<Response> {
  return proxyCompletedRooms("/api/me/ai-connections", request.signal);
}

// つないだ AI をすべて外す。同じ画面からの操作だけ受け、Worker へ渡す。
export async function DELETE(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return Response.json(
      { error: "操作元を確認できません。" },
      { status: 403, headers },
    );
  if (!(await getCurrentUser()))
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  let input: unknown;
  try {
    const body = await request.text();
    if (body.length > 512) throw new Error();
    input = JSON.parse(body);
  } catch {
    return Response.json(
      { error: "入力が不正です。" },
      { status: 400, headers },
    );
  }
  const parsed = DisconnectAiInputSchema.safeParse(input);
  if (!parsed.success)
    return Response.json(
      { error: "入力が不正です。" },
      { status: 400, headers },
    );
  try {
    const response = await apiFetch("/api/me/ai-connections", {
      method: "DELETE",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
    return new Response(null, { status: response.status, headers });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
