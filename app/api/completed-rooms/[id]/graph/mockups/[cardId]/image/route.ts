import { apiFetch } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";

type Context = { params: Promise<{ id: string; cardId: string }> };
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
// api-worker が返す縮小画像の形式。ほかの形式は画像として返さない。
const IMAGE_TYPE = /^image\/(png|jpeg|webp)$/;

/** モックアップの画面の縮小画像。閲覧者の確かめは api-worker（RoomDO）が行う。 */
export async function GET(
  request: Request,
  context: Context,
): Promise<Response> {
  if (!(await getCurrentUser()))
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const { id, cardId } = await context.params;
  try {
    const response = await apiFetch(
      `/api/completed-rooms/${encodeURIComponent(id)}/graph/mockups/${encodeURIComponent(cardId)}/image`,
      { cache: "no-store", signal: request.signal },
    );
    const type = response.headers.get("Content-Type") ?? "";
    if (!response.ok || !IMAGE_TYPE.test(type))
      return Response.json(
        { error: "見つかりません。" },
        { status: 404, headers },
      );
    return new Response(await response.arrayBuffer(), {
      headers: {
        ...headers,
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
