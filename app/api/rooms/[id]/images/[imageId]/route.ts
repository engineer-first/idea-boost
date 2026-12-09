import { apiFetch } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
// api-worker が返す画面の形式。ほかの形式（HTML など）は返さない。
const CONTENT_TYPE = /^(image\/(png|jpeg|webp)|text\/plain; charset=utf-8)$/;

/** フリーボードの画面の中身（ADR 0046）。在籍者かの確かめは api-worker（RoomDO）が行う。 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; imageId: string }> },
): Promise<Response> {
  if (!(await getCurrentUser()))
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const { id, imageId } = await context.params;
  try {
    const response = await apiFetch(
      `/api/rooms/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
      { cache: "no-store", signal: request.signal },
    );
    const type = response.headers.get("Content-Type") ?? "";
    if (!response.ok || !CONTENT_TYPE.test(type)) {
      await response.body?.cancel();
      return Response.json(
        { error: "見つかりません。" },
        { status: 404, headers },
      );
    }
    return new Response(await response.arrayBuffer(), {
      headers: {
        ...headers,
        "Content-Type": type,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
