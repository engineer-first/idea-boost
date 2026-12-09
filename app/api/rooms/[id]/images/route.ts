import { BOARD_IMAGE_MAX_BYTES } from "@/contracts/board-image";
import { apiFetch } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";

const headers = { "Cache-Control": "private, no-store" };
// api-worker へ渡す置き方の欄。ほかの欄は渡さない。
const DRAFT_KEYS = ["id", "kind", "x", "y", "width", "height"] as const;

/** フリーボードに画面を置く（ADR 0046）。在籍・形式・上限の確かめは api-worker（RoomDO）が行う。 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return Response.json(
      { error: "操作元を確認できません。" },
      { status: 403, headers },
    );
  if (!(await getCurrentUser()))
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const { id } = await context.params;
  const source = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const key of DRAFT_KEYS) query.set(key, source.get(key) ?? "");
  try {
    const body = await request.arrayBuffer();
    if (body.byteLength > BOARD_IMAGE_MAX_BYTES)
      return Response.json({ ok: false, reason: "too-large" }, { headers });
    const response = await apiFetch(
      `/api/rooms/${encodeURIComponent(id)}/images?${query}`,
      {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": request.headers.get("Content-Type") ?? "",
        },
        body,
        signal: request.signal,
      },
      30_000,
    );
    const result: unknown = await response
      .json()
      .catch(() => ({ error: "unavailable" }));
    return Response.json(result, { status: response.status, headers });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
